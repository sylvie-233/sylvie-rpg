import { buildContentReferences, validateContentPack } from '@sylvie/rpg-content-tools';
import {
  readVersionedJson,
  VersionConflictError,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import {
  loadEditorContent,
  projectDataFile,
  resolveEditorProject,
} from '@sylvie/rpg-content-tools/editor-project';
import type { EditorProject } from '@sylvie/rpg-content-tools/editor-project';
import { validateDiceConfig } from '@sylvie/rpg-minigame-dice';
import { validateFishingConfig } from '@sylvie/rpg-minigame-fishing';
import type { ItemDef, MiniGameDef, RpgContentPack } from '@sylvie/types';

import {
  dedupeMiniGameIssues,
  formatMiniGameIssue,
  isRecord,
  normalizeMinigameMapForSave,
  safeNormalizeMinigameMap,
  validateMiniGames,
} from './minigame-model';
import type { MiniGameIssue, MinigameItemInfo } from './minigame-model';

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

export interface MinigamesState {
  minigames: Record<string, MiniGameDef>;
  version: string;
  /** 原始数据校验 + 规范化问题 */
  issues: MiniGameIssue[];
  /** 内容包其它 JSON 表读取警告 */
  warnings: string[];
}

export interface MinigameProjectMeta {
  id: string;
  name: string;
  title?: string;
}

export interface MinigameEditorData {
  minigames: Record<string, MiniGameDef>;
  version: string;
  items: MinigameItemInfo[];
  flags: string[];
  issues: MiniGameIssue[];
  project: MinigameProjectMeta;
  warnings: string[];
}

export type SaveMinigamesOptions = {
  baseVersion?: string;
};

export type SaveMinigamesResult =
  | {
      ok: true;
      version: string;
      minigames: Record<string, MiniGameDef>;
      warnings: string[];
    }
  | {
      ok: false;
      conflict: true;
      issues: string[];
      currentVersion: string;
      warnings?: string[];
    }
  | {
      ok: false;
      conflict: false;
      issues: string[];
      warnings?: string[];
    };

/** 将内容包 items 转为编辑器需要的物品摘要数组 */
export function buildMinigameItemList(
  items: Record<string, ItemDef | undefined> | undefined,
): MinigameItemInfo[] {
  const source = isRecord(items) ? items : {};
  const list: MinigameItemInfo[] = [];
  for (const [key, raw] of Object.entries(source)) {
    if (!isRecord(raw)) {
      continue;
    }
    const price =
      typeof raw.price === 'number' && Number.isFinite(raw.price) ? raw.price : 0;
    list.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : key,
      name:
        typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : key,
      kind: typeof raw.kind === 'string' ? raw.kind : '',
      price,
      icon: typeof raw.icon === 'string' ? raw.icon : '',
      ...(typeof raw.sellable === 'boolean' ? { sellable: raw.sellable } : {}),
    });
  }
  return list.sort((left, right) => left.id.localeCompare(right.id));
}

/** 汇总旗帜选项：内容包引用 + 小游戏鱼类 requiresFlag + 二周目旗帜 */
export function collectMinigameFlags(
  content: RpgContentPack,
  minigames: Record<string, MiniGameDef>,
): string[] {
  const index = buildContentReferences({ ...content, miniGames: minigames });
  const flags = new Set(index.flags);
  for (const def of Object.values(minigames)) {
    const config = isRecord(def.config) ? def.config : {};
    const fish = Array.isArray(config.fish) ? config.fish : [];
    for (const entry of fish) {
      if (
        isRecord(entry) &&
        typeof entry.requiresFlag === 'string' &&
        entry.requiresFlag.trim()
      ) {
        flags.add(entry.requiresFlag.trim());
      }
    }
  }
  if (content.rules?.newGamePlus) {
    flags.add('new_game_plus');
  }
  return [...flags].sort((left, right) => left.localeCompare(right));
}

/**
 * 读取当前项目的 minigames.json。
 * 文件缺失时回退到内容包内置 miniGames（版本标记为 missing），
 * 原始数据先校验再规范化，避免非法值被默认值掩盖。
 */
export async function loadMinigamesState(
  project: EditorProject = resolveEditorProject(),
): Promise<MinigamesState> {
  const filePath = projectDataFile(project, 'minigames.json');
  let raw: unknown;
  let version: string;
  let missing = false;

  try {
    const loaded = await readVersionedJson<unknown>(filePath);
    raw = loaded.data;
    version = loaded.version;
  } catch (error) {
    if (isNotFoundError(error)) {
      missing = true;
      raw = undefined;
      version = 'missing';
    } else if (error instanceof SyntaxError) {
      throw new Error(`minigames.json 不是有效的 JSON：${error.message}`);
    } else {
      throw error;
    }
  }

  const loadedContent = await loadEditorContent(project);
  if (missing) {
    raw = loadedContent.content.miniGames ?? {};
  }
  const warnings = [...loadedContent.warnings];

  if (!isRecord(raw)) {
    return {
      minigames: {},
      version,
      issues: [
        {
          severity: 'error',
          message: 'minigames.json 必须是以小游戏 ID 为键的对象',
          path: 'minigames.json',
        },
      ],
      warnings,
    };
  }

  const normalized = safeNormalizeMinigameMap(raw);
  const validationIssues = validateMiniGames(raw, {
    items: loadedContent.content.items,
  });
  const issues = dedupeMiniGameIssues([
    ...normalized.issues,
    ...validationIssues,
  ]);

  return {
    minigames: normalized.minigames,
    version,
    issues,
    warnings,
  };
}

/** 加载编辑器页面所需的全部数据 */
export async function loadEditorData(
  project: EditorProject = resolveEditorProject(),
): Promise<MinigameEditorData> {
  const [state, loadedContent] = await Promise.all([
    loadMinigamesState(project),
    loadEditorContent(project),
  ]);
  const content = loadedContent.content;
  const warnings = [...new Set([...state.warnings, ...loadedContent.warnings])];
  const issues = dedupeMiniGameIssues([
    ...state.issues,
    ...warnings.map((message) => ({
      severity: 'warning' as const,
      message,
    })),
  ]);
  return {
    minigames: state.minigames,
    version: state.version,
    items: buildMinigameItemList(content.items),
    flags: collectMinigameFlags(content, state.minigames),
    issues,
    project: {
      id: project.meta.id,
      name: project.meta.name,
      ...(project.meta.title ? { title: project.meta.title } : {}),
    },
    warnings,
  };
}

function extractMinigameIdFromPath(path: string): string | undefined {
  const prefix = 'miniGames.';
  if (!path.startsWith(prefix)) {
    return undefined;
  }
  const rest = path.slice(prefix.length);
  const id = rest.split('.')[0];
  return id || undefined;
}

function contentIssuesToMiniGameIssues(
  issues: ReturnType<typeof validateContentPack>,
): MiniGameIssue[] {
  const result: MiniGameIssue[] = [];
  for (const issue of issues) {
    if (!issue.path.startsWith('miniGames.') && issue.code !== 'effect.minigame') {
      continue;
    }
    const minigameId = extractMinigameIdFromPath(issue.path);
    result.push({
      severity: issue.severity,
      message: issue.message,
      path: issue.path,
      ...(minigameId ? { minigameId } : {}),
    });
  }
  return result;
}

/**
 * 保存 minigames.json：
 * 1. 校验输入形状与 baseVersion；
 * 2. 校验原始数据（不经过规范化，避免非法值被掩盖）；
 * 3. 规范化后结合内容包运行共享 validateContentPack；
 * 4. 原子写入并执行乐观并发版本校验。
 */
export async function saveMinigames(
  input: unknown,
  options: SaveMinigamesOptions = {},
  project: EditorProject = resolveEditorProject(),
): Promise<SaveMinigamesResult> {
  if (typeof options.baseVersion !== 'string' || !options.baseVersion) {
    return {
      ok: false,
      conflict: false,
      issues: ['缺少版本标识 baseVersion，请刷新页面后重试'],
    };
  }
  if (!isRecord(input)) {
    return {
      ok: false,
      conflict: false,
      issues: ['小游戏数据必须是以小游戏 ID 为键的对象'],
    };
  }
  if (Object.keys(input).length === 0) {
    return {
      ok: false,
      conflict: false,
      issues: ['至少需要保留一个小游戏定义'],
    };
  }

  const loadedContent = await loadEditorContent(project);
  const content = loadedContent.content;
  const loaderWarnings = [...loadedContent.warnings];

  const rawIssues = validateMiniGames(input, { items: content.items });
  const normalized = normalizeMinigameMapForSave(input);
  const mergedContent: RpgContentPack = {
    ...content,
    miniGames: normalized,
  };
  const sharedIssues = validateContentPack(mergedContent, {
    miniGameConfigValidators: {
      fishing: (config, context) => validateFishingConfig(config, context),
      dice: (config) => validateDiceConfig(config),
    },
  });
  const combinedIssues = dedupeMiniGameIssues([
    ...rawIssues,
    ...contentIssuesToMiniGameIssues(sharedIssues),
  ]);

  const errors = combinedIssues.filter((issue) => issue.severity === 'error');
  const errorMessages = errors.map(formatMiniGameIssue);
  const warningSet = new Set<string>(loaderWarnings);
  for (const issue of combinedIssues) {
    if (issue.severity === 'warning') {
      warningSet.add(formatMiniGameIssue(issue));
    }
  }
  for (const message of errorMessages) {
    warningSet.delete(message);
  }
  const warnings = [...warningSet];

  if (errors.length > 0) {
    return {
      ok: false,
      conflict: false,
      issues: errorMessages,
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  }

  try {
    const result = await writeJsonAtomic(
      projectDataFile(project, 'minigames.json'),
      normalized,
      { expectedVersion: options.baseVersion },
    );
    return {
      ok: true,
      version: result.version,
      minigames: normalized,
      warnings,
    };
  } catch (error) {
    if (error instanceof VersionConflictError) {
      return {
        ok: false,
        conflict: true,
        issues: [error.message],
        currentVersion: error.currentVersion,
        ...(warnings.length > 0 ? { warnings } : {}),
      };
    }
    throw error;
  }
}
