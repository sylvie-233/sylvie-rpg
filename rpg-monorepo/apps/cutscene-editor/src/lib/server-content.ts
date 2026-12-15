import { existsSync, readdirSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import {
  buildContentReferences,
  validateContentPack,
} from '@sylvie/rpg-content-tools';
import {
  readVersionedJson,
  VersionConflictError,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import type { CutsceneDef } from '@sylvie/types';

import {
  isRecord,
  issueToString,
  safeNormalizeCutsceneMap,
  validateCutsceneMap,
} from './cutscene-model';
import type {
  CutsceneIssue,
  CutsceneMediaItem,
  CutsceneReferences,
} from './cutscene-model';
import {
  IMAGE_EXTENSIONS,
  isAllowedMediaFileName,
  VIDEO_EXTENSIONS,
} from './media-http';

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..'),
  ];
  for (const candidate of candidates) {
    if (
      existsSync(
        path.join(candidate, 'contents/moonlit/content/src/data/cutscenes.json'),
      )
    ) {
      return candidate;
    }
  }
  throw new Error('无法定位仓库根目录（缺少 cutscenes.json）');
}

const REPO_ROOT = findRepoRoot();
const DATA_DIR = path.join(REPO_ROOT, 'contents/moonlit/content/src/data');
const CUTSCENES_PATH = path.join(DATA_DIR, 'cutscenes.json');
export const CUTSCENE_MEDIA_DIR = path.join(
  REPO_ROOT,
  'contents/moonlit/ui/assets/cutscenes',
);

export interface CutscenesState {
  cutscenes: Record<string, CutsceneDef>;
  version: string;
  /** 读取与容错规范化时产生的问题 */
  issues: string[];
}

export interface CutsceneEditorData {
  cutscenes: Record<string, CutsceneDef>;
  version: string;
  references: CutsceneReferences;
  media: CutsceneMediaItem[];
  /** 规范化问题 + 引用/步骤/媒体校验问题 */
  issues: CutsceneIssue[];
}

export type SaveCutscenesResult =
  | {
      ok: true;
      version: string;
      cutscenes: Record<string, CutsceneDef>;
      warnings: string[];
    }
  | {
      ok: false;
      conflict: false;
      issues: string[];
      warnings?: string[];
    }
  | {
      ok: false;
      conflict: true;
      issues: string[];
      currentVersion: string;
      warnings?: string[];
    };

function collectCutsceneFlags(cutscenes: Record<string, CutsceneDef>): string[] {
  const flags = new Set<string>();
  for (const def of Object.values(cutscenes)) {
    for (const step of Array.isArray(def.steps) ? def.steps : []) {
      for (const effect of Array.isArray(step.effects) ? step.effects : []) {
        if (
          effect.type === 'setFlag' &&
          typeof effect.flag === 'string' &&
          effect.flag.trim()
        ) {
          flags.add(effect.flag.trim());
        }
      }
    }
  }
  return [...flags];
}

/** 构建编辑器引用：内容包基础引用 + 演出步骤效果里写入的新旗帜 */
export function buildCutsceneReferences(
  cutscenes: Record<string, CutsceneDef> = {},
): CutsceneReferences {
  const index = buildContentReferences(MOONLIT_CONTENT);
  const flags = new Set([...index.flags, ...collectCutsceneFlags(cutscenes)]);
  return {
    flags: [...flags].sort(),
    achievements: MOONLIT_CONTENT.achievements
      .map((achievement) => ({
        id: achievement.id,
        name: achievement.title || achievement.id,
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    maps: index.maps,
    speakers: index.speakers,
    characters: index.characters,
  };
}

/** 扫描 contents/moonlit/ui/assets/cutscenes 下的视频与图片媒体 */
export function scanCutsceneMedia(): CutsceneMediaItem[] {
  if (!existsSync(CUTSCENE_MEDIA_DIR)) {
    return [];
  }
  let entries: Dirent[];
  try {
    entries = readdirSync(CUTSCENE_MEDIA_DIR, { withFileTypes: true });
  } catch {
    return [];
  }
  const items: CutsceneMediaItem[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const fileName = entry.name;
    const extension = path.extname(fileName).toLowerCase();
    let kind: CutsceneMediaItem['kind'] | undefined;
    if ((VIDEO_EXTENSIONS as readonly string[]).includes(extension)) {
      kind = 'video';
    } else if ((IMAGE_EXTENSIONS as readonly string[]).includes(extension)) {
      kind = 'image';
    }
    if (!kind) {
      continue;
    }
    if (!isAllowedMediaFileName(fileName)) {
      continue;
    }
    items.push({
      key: fileName.slice(0, fileName.length - extension.length),
      fileName,
      kind,
      url: `/api/media?file=${encodeURIComponent(fileName)}`,
    });
  }
  return items.sort(
    (left, right) =>
      left.key.localeCompare(right.key) ||
      left.fileName.localeCompare(right.fileName),
  );
}

/** 将媒体请求文件名解析为磁盘路径；不合法时返回 null */
export function resolveCutsceneMediaPath(fileName: string): string | null {
  if (!isAllowedMediaFileName(fileName)) {
    return null;
  }
  const dir = path.resolve(CUTSCENE_MEDIA_DIR);
  const resolved = path.resolve(dir, fileName);
  if (path.dirname(resolved) !== dir) {
    return null;
  }
  return resolved;
}

/**
 * 复用共享 validateContentPack 检查步骤 effects 的跨内容引用（物品/任务/角色/地图等）。
 * 演出自身的触发与步骤规则由编辑器模型提供，这里只补充 effect.* 错误，避免重复提示。
 */
function collectSharedEffectIssues(
  cutscenes: Record<string, CutsceneDef>,
): string[] {
  const merged = { ...MOONLIT_CONTENT, cutscenes };
  const issues = validateContentPack(merged);
  const messages: string[] = [];
  for (const issue of issues) {
    if (issue.severity !== 'error') {
      continue;
    }
    if (!issue.path.startsWith('cutscenes.') || !issue.code.startsWith('effect.')) {
      continue;
    }
    messages.push(`${issue.path}：${issue.message}`);
  }
  return messages;
}

export async function loadCutscenesState(): Promise<CutscenesState> {
  let loaded: { data: unknown; version: string };
  try {
    loaded = await readVersionedJson<unknown>(CUTSCENES_PATH);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`cutscenes.json 不是有效的 JSON：${error.message}`);
    }
    throw error;
  }
  const result = safeNormalizeCutsceneMap(loaded.data);
  return {
    cutscenes: result.cutscenes,
    version: loaded.version,
    issues: result.issues,
  };
}

export function loadCutsceneReferences(
  cutscenes: Record<string, CutsceneDef>,
): CutsceneReferences {
  return buildCutsceneReferences(cutscenes);
}

export async function loadEditorData(): Promise<CutsceneEditorData> {
  const [state, media] = await Promise.all([
    loadCutscenesState(),
    Promise.resolve(scanCutsceneMedia()),
  ]);
  const references = buildCutsceneReferences(state.cutscenes);
  const validationIssues = validateCutsceneMap(state.cutscenes, references, {
    media,
  });
  const issues: CutsceneIssue[] = [
    ...state.issues.map((message) => ({ severity: 'error' as const, message })),
    ...validationIssues,
  ];
  return {
    cutscenes: state.cutscenes,
    version: state.version,
    references,
    media,
    issues,
  };
}

export async function saveCutscenes(
  input: unknown,
  baseVersion: unknown,
): Promise<SaveCutscenesResult> {
  if (!isRecord(input)) {
    return {
      ok: false,
      conflict: false,
      issues: ['剧情演出数据必须是对象（以演出 ID 为键）'],
    };
  }
  if (typeof baseVersion !== 'string' || !baseVersion) {
    return {
      ok: false,
      conflict: false,
      issues: ['缺少版本标识 baseVersion，请刷新页面后重试'],
    };
  }

  const normalizedResult = safeNormalizeCutsceneMap(input);
  const media = scanCutsceneMedia();
  const references = buildCutsceneReferences(normalizedResult.cutscenes);
  const validationIssues = validateCutsceneMap(
    normalizedResult.cutscenes,
    references,
    { media },
  );
  const sharedEffectIssues = collectSharedEffectIssues(
    normalizedResult.cutscenes,
  );

  const errors: string[] = [];
  const warnings: string[] = [];
  const pushError = (message: string): void => {
    if (!errors.includes(message)) {
      errors.push(message);
    }
  };
  const pushWarning = (message: string): void => {
    if (!warnings.includes(message) && !errors.includes(message)) {
      warnings.push(message);
    }
  };
  for (const message of normalizedResult.issues) {
    pushError(message);
  }
  for (const issue of validationIssues) {
    if (issue.severity === 'error') {
      pushError(issueToString(issue));
    } else {
      pushWarning(issueToString(issue));
    }
  }
  for (const message of sharedEffectIssues) {
    pushError(message);
  }

  if (errors.length > 0) {
    return {
      ok: false,
      conflict: false,
      issues: errors,
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  }

  try {
    const result = await writeJsonAtomic(
      CUTSCENES_PATH,
      normalizedResult.cutscenes,
      { expectedVersion: baseVersion },
    );
    return {
      ok: true,
      version: result.version,
      cutscenes: normalizedResult.cutscenes,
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
