import { existsSync, readdirSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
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
import type {
  AchievementDef,
  CutsceneDef,
  DialogueDef,
  MapMeta,
  QuestDef,
  RpgContentPack,
} from '@sylvie/types';

import {
  createEffectiveContent,
  parseAchievementsData,
  parseDialoguesData,
  parseMapsData,
  parseQuestsData,
} from './content-snapshot';
import type { MapChestSource, ParsedContentParts } from './content-snapshot';
import { resolveEditorLinks } from './editor-links';
import type { EditorLinks, EditorLinksEnv } from './editor-links';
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
  buildCutsceneReferenceIndex,
  dedupeCutsceneIssues,
} from './reference-index';
import type {
  AchievementInfoIndex,
  CutsceneUsageIndex,
  FlagSourceIndex,
  TriggerProvenanceIndex,
} from './reference-index';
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
const DIALOGUES_PATH = path.join(DATA_DIR, 'dialogues.json');
const MAPS_META_PATH = path.join(DATA_DIR, 'maps.json');
const ACHIEVEMENTS_PATH = path.join(DATA_DIR, 'achievements.json');
const QUESTS_PATH = path.join(DATA_DIR, 'quests.json');
const MAPS_ASSETS_DIR = path.join(
  REPO_ROOT,
  'contents/moonlit/game/assets/maps',
);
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
  /** 规范化问题 + 引用/步骤/媒体/来源校验问题 */
  issues: CutsceneIssue[];
  /** 跨编辑器跳转地址（由页面 bootstrap 下发） */
  links: EditorLinks;
  /** playCutscene 引用索引：目标演出 ID -> 引用位置 */
  usages: CutsceneUsageIndex;
  /** 旗帜生产来源索引：旗帜名 -> 设置来源列表 */
  flagSources: FlagSourceIndex;
  /** 成就条件摘要与依赖旗帜 */
  achievementInfo: AchievementInfoIndex;
  /** 每个演出的触发器来源分析（初始快照） */
  triggerProvenance: TriggerProvenanceIndex;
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

export interface ContentSnapshot {
  /** 有效内容包：dialogues/maps/achievements/quests 优先使用最新磁盘版本 */
  content: RpgContentPack;
  sources: {
    dialogues: 'disk' | 'fallback';
    maps: 'disk' | 'fallback';
    achievements: 'disk' | 'fallback';
    quests: 'disk' | 'fallback';
  };
  warnings: string[];
  /** 地图 Tiled JSON 中宝箱对象产生的 chest:<objectName> 旗帜来源 */
  mapChests: MapChestSource[];
}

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

function mapChestExtraFlags(snapshot: ContentSnapshot): string[] {
  return snapshot.mapChests.map((chest) => `chest:${chest.objectName}`);
}

/** 对话与演出步骤里的 joinParty 会由会话自动写入 joined_<memberId> 旗帜 */
function collectImplicitJoinedFlags(
  dialogues: Record<string, DialogueDef>,
  cutscenes: Record<string, CutsceneDef>,
): string[] {
  const flags = new Set<string>();
  const visitEffects = (effects: unknown): void => {
    if (!Array.isArray(effects)) {
      return;
    }
    for (const effect of effects) {
      if (!isRecord(effect) || effect.type !== 'joinParty') {
        continue;
      }
      const memberId =
        typeof effect.memberId === 'string' ? effect.memberId.trim() : '';
      if (memberId) {
        flags.add(`joined_${memberId}`);
      }
    }
  };
  for (const dialogue of Object.values(dialogues)) {
    if (!isRecord(dialogue) || !isRecord(dialogue.nodes)) {
      continue;
    }
    for (const node of Object.values(dialogue.nodes)) {
      if (!isRecord(node)) {
        continue;
      }
      visitEffects(node.effects);
      if (Array.isArray(node.choices)) {
        for (const choice of node.choices) {
          if (isRecord(choice)) {
            visitEffects(choice.effects);
          }
        }
      }
    }
  }
  for (const def of Object.values(cutscenes)) {
    for (const step of Array.isArray(def.steps) ? def.steps : []) {
      if (isRecord(step)) {
        visitEffects((step as unknown as Record<string, unknown>).effects);
      }
    }
  }
  return [...flags];
}

/**
 * 直接读取 process.env.NEXT_PUBLIC_*，让 Next.js 在构建期把 Docker 构建参数内联进服务端产物；
 * 同时保留无前缀变量用于运行时覆盖。不要改成把整个 process.env 传进去，否则构建期值不会被内联。
 */
function readServerEditorLinksEnv(): EditorLinksEnv {
  return {
    NEXT_PUBLIC_MAP_EDITOR_URL: process.env.NEXT_PUBLIC_MAP_EDITOR_URL,
    NEXT_PUBLIC_DIALOGUE_EDITOR_URL:
      process.env.NEXT_PUBLIC_DIALOGUE_EDITOR_URL,
    NEXT_PUBLIC_QUEST_EDITOR_URL: process.env.NEXT_PUBLIC_QUEST_EDITOR_URL,
    NEXT_PUBLIC_DATA_EDITOR_URL: process.env.NEXT_PUBLIC_DATA_EDITOR_URL,
    NEXT_PUBLIC_ACHIEVEMENT_EDITOR_URL:
      process.env.NEXT_PUBLIC_ACHIEVEMENT_EDITOR_URL,
    NEXT_PUBLIC_CUTSCENE_EDITOR_URL:
      process.env.NEXT_PUBLIC_CUTSCENE_EDITOR_URL,
    MAP_EDITOR_URL: process.env.MAP_EDITOR_URL,
    DIALOGUE_EDITOR_URL: process.env.DIALOGUE_EDITOR_URL,
    QUEST_EDITOR_URL: process.env.QUEST_EDITOR_URL,
    DATA_EDITOR_URL: process.env.DATA_EDITOR_URL,
    ACHIEVEMENT_EDITOR_URL: process.env.ACHIEVEMENT_EDITOR_URL,
    CUTSCENE_EDITOR_URL: process.env.CUTSCENE_EDITOR_URL,
  };
}

function resolveServerEditorLinks(): EditorLinks {
  return resolveEditorLinks(readServerEditorLinksEnv());
}

/**
 * 构建编辑器引用：内容包基础引用 + 演出步骤效果里写入的新旗帜 + 地图宝箱旗帜。
 * 传入最新磁盘内容包（content）即可反映其他编辑器的修改。
 */
export function buildCutsceneReferences(
  cutscenes: Record<string, CutsceneDef> = {},
  content: RpgContentPack = MOONLIT_CONTENT,
  extraFlags: readonly string[] = [],
): CutsceneReferences {
  const index = buildContentReferences({ ...content, cutscenes });
  const flags = new Set([
    ...index.flags,
    ...collectCutsceneFlags(cutscenes),
    ...collectImplicitJoinedFlags(content.dialogues, cutscenes),
    ...extraFlags,
  ]);
  if (content.rules?.newGamePlus) {
    flags.add('new_game_plus');
  }
  return {
    flags: [...flags].sort((left, right) => left.localeCompare(right)),
    achievements: content.achievements
      .map((achievement) => ({
        id: achievement.id,
        name: achievement.title || achievement.id,
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    maps: index.maps,
    speakers: index.speakers,
    characters: index.characters,
    items: index.items,
    quests: index.quests,
    encounters: index.encounters,
    shops: index.shops,
    puzzles: index.puzzles,
    cutscenes: index.cutscenes,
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

interface RawMapChest {
  mapId: string;
  objectName: string;
  itemId?: string;
  count?: number;
}

function readMapObjectProperty(
  object: Record<string, unknown>,
  name: string,
): unknown {
  const properties = object.properties;
  if (Array.isArray(properties)) {
    const found = properties.find((prop) => isRecord(prop) && prop.name === name);
    return found && isRecord(found) ? found.value : undefined;
  }
  if (isRecord(properties)) {
    return properties[name];
  }
  return undefined;
}

function collectMapChestsFromLayers(
  layers: unknown,
  mapId: string,
  result: RawMapChest[],
): void {
  if (!Array.isArray(layers)) {
    return;
  }
  for (const layer of layers) {
    if (!isRecord(layer)) {
      continue;
    }
    if (Array.isArray(layer.objects)) {
      for (const object of layer.objects) {
        if (!isRecord(object) || object.type !== 'chest') {
          continue;
        }
        const objectName =
          typeof object.name === 'string' ? object.name.trim() : '';
        if (!objectName) {
          continue;
        }
        const rawItemId = readMapObjectProperty(object, 'itemId');
        const itemId = typeof rawItemId === 'string' ? rawItemId.trim() : '';
        const rawCount = readMapObjectProperty(object, 'count');
        const count =
          typeof rawCount === 'number' && Number.isFinite(rawCount)
            ? Math.max(1, Math.round(rawCount))
            : undefined;
        result.push({
          mapId,
          objectName,
          ...(itemId ? { itemId } : {}),
          ...(count !== undefined ? { count } : {}),
        });
      }
    }
    if (Array.isArray(layer.layers)) {
      collectMapChestsFromLayers(layer.layers, mapId, result);
    }
  }
}

/** 扫描地图 Tiled JSON 中的宝箱对象，它们会写入 chest:<objectName> 旗帜 */
async function scanRawMapChests(): Promise<{
  chests: RawMapChest[];
  warnings: string[];
}> {
  let files: string[];
  try {
    files = (await readdir(MAPS_ASSETS_DIR))
      .filter((fileName) => fileName.toLowerCase().endsWith('.json'))
      .sort();
  } catch {
    return { chests: [], warnings: [] };
  }
  const chests: RawMapChest[] = [];
  const warnings: string[] = [];
  for (const fileName of files) {
    const mapId = fileName.replace(/\.json$/i, '');
    let raw: unknown;
    try {
      raw = JSON.parse(
        await readFile(path.join(MAPS_ASSETS_DIR, fileName), 'utf8'),
      ) as unknown;
    } catch (error) {
      warnings.push(
        `地图文件 ${fileName} 解析失败，已跳过宝箱来源扫描：${
          error instanceof Error ? error.message : '未知错误'
        }`,
      );
      continue;
    }
    if (isRecord(raw)) {
      collectMapChestsFromLayers(raw.layers, mapId, chests);
    }
  }
  chests.sort(
    (left, right) =>
      left.mapId.localeCompare(right.mapId) ||
      left.objectName.localeCompare(right.objectName),
  );
  return { chests, warnings };
}

async function readJsonFile(
  filePath: string,
  label: string,
): Promise<{ data?: unknown; warning?: string }> {
  try {
    const text = await readFile(filePath, 'utf8');
    return { data: JSON.parse(text) as unknown };
  } catch (error) {
    return {
      warning: `读取 ${label} 失败：${
        error instanceof Error ? error.message : '未知错误'
      }`,
    };
  }
}

function applyParsedPart<T>(
  label: string,
  result: { data?: unknown; warning?: string },
  parser: (raw: unknown) => { value?: T; warnings: string[] },
): { value?: T; source: 'disk' | 'fallback'; warnings: string[] } {
  if (result.warning) {
    return {
      source: 'fallback',
      warnings: [`${result.warning}（已回退内容包内存版本）`],
    };
  }
  const parsed = parser(result.data);
  const warnings = parsed.warnings.map((message) => `${label}：${message}`);
  if (parsed.value === undefined) {
    warnings.push(`${label} 格式无效，已回退内容包内存版本`);
    return { source: 'fallback', warnings };
  }
  return { value: parsed.value, source: 'disk', warnings };
}

/**
 * 读取最新磁盘内容快照（dialogues / maps / achievements / quests + 地图宝箱），
 * 任意文件缺失或格式无效时回退到内存内容包并附带 warning。
 */
export async function loadContentSnapshot(): Promise<ContentSnapshot> {
  const [dialoguesResult, mapsResult, achievementsResult, questsResult, mapScan] =
    await Promise.all([
      readJsonFile(DIALOGUES_PATH, 'dialogues.json'),
      readJsonFile(MAPS_META_PATH, 'maps.json'),
      readJsonFile(ACHIEVEMENTS_PATH, 'achievements.json'),
      readJsonFile(QUESTS_PATH, 'quests.json'),
      scanRawMapChests(),
    ]);
  const warnings: string[] = [...mapScan.warnings];

  const dialoguesPart = applyParsedPart<Record<string, DialogueDef>>(
    'dialogues.json',
    dialoguesResult,
    parseDialoguesData,
  );
  const mapsPart = applyParsedPart<MapMeta[]>(
    'maps.json',
    mapsResult,
    parseMapsData,
  );
  const achievementsPart = applyParsedPart<AchievementDef[]>(
    'achievements.json',
    achievementsResult,
    parseAchievementsData,
  );
  const questsPart = applyParsedPart<Record<string, QuestDef>>(
    'quests.json',
    questsResult,
    parseQuestsData,
  );
  warnings.push(
    ...dialoguesPart.warnings,
    ...mapsPart.warnings,
    ...achievementsPart.warnings,
    ...questsPart.warnings,
  );

  const parts: ParsedContentParts = {
    ...(dialoguesPart.value !== undefined ? { dialogues: dialoguesPart.value } : {}),
    ...(mapsPart.value !== undefined ? { maps: mapsPart.value } : {}),
    ...(achievementsPart.value !== undefined
      ? { achievements: achievementsPart.value }
      : {}),
    ...(questsPart.value !== undefined ? { quests: questsPart.value } : {}),
  };
  const content = createEffectiveContent(MOONLIT_CONTENT, parts);
  const mapChests: MapChestSource[] = mapScan.chests.map((chest) => ({
    ...chest,
    mapName: content.maps[chest.mapId]?.name ?? chest.mapId,
  }));

  return {
    content,
    sources: {
      dialogues: dialoguesPart.source,
      maps: mapsPart.source,
      achievements: achievementsPart.source,
      quests: questsPart.source,
    },
    warnings: [...new Set(warnings)],
    mapChests,
  };
}

/**
 * 复用共享 validateContentPack 检查步骤 effects 的跨内容引用（物品/任务/角色/地图等）。
 * 演出自身的触发与步骤规则由编辑器模型提供，这里只补充 effect.* 错误，避免重复提示。
 */
function collectSharedEffectIssues(
  cutscenes: Record<string, CutsceneDef>,
  content: RpgContentPack = MOONLIT_CONTENT,
): string[] {
  const merged = { ...content, cutscenes };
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

export async function loadCutsceneReferences(
  cutscenes: Record<string, CutsceneDef>,
): Promise<CutsceneReferences> {
  const snapshot = await loadContentSnapshot();
  return buildCutsceneReferences(
    cutscenes,
    snapshot.content,
    mapChestExtraFlags(snapshot),
  );
}

export async function loadEditorData(): Promise<CutsceneEditorData> {
  const [state, media, snapshot] = await Promise.all([
    loadCutscenesState(),
    Promise.resolve(scanCutsceneMedia()),
    loadContentSnapshot(),
  ]);
  const extraFlags = mapChestExtraFlags(snapshot);
  const references = buildCutsceneReferences(
    state.cutscenes,
    snapshot.content,
    extraFlags,
  );
  const links = resolveServerEditorLinks();
  const referenceIndex = buildCutsceneReferenceIndex({
    content: snapshot.content,
    cutscenes: state.cutscenes,
    links,
    mapChests: snapshot.mapChests,
  });
  const validationIssues = validateCutsceneMap(state.cutscenes, references, {
    media,
  });
  const issues = dedupeCutsceneIssues([
    ...state.issues.map((message) => ({ severity: 'error' as const, message })),
    ...snapshot.warnings.map((message) => ({
      severity: 'warning' as const,
      message,
    })),
    ...validationIssues,
    ...referenceIndex.issues,
  ]);
  return {
    cutscenes: state.cutscenes,
    version: state.version,
    references,
    media,
    issues,
    links,
    usages: referenceIndex.usages,
    flagSources: referenceIndex.flagSources,
    achievementInfo: referenceIndex.achievementInfo,
    triggerProvenance: referenceIndex.triggerProvenance,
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
  const [snapshot, media] = await Promise.all([
    loadContentSnapshot(),
    Promise.resolve(scanCutsceneMedia()),
  ]);
  const extraFlags = mapChestExtraFlags(snapshot);
  const references = buildCutsceneReferences(
    normalizedResult.cutscenes,
    snapshot.content,
    extraFlags,
  );
  const links = resolveServerEditorLinks();
  const validationIssues = validateCutsceneMap(
    normalizedResult.cutscenes,
    references,
    { media },
  );
  const sharedEffectIssues = collectSharedEffectIssues(
    normalizedResult.cutscenes,
    snapshot.content,
  );
  const referenceIndex = buildCutsceneReferenceIndex({
    content: snapshot.content,
    cutscenes: normalizedResult.cutscenes,
    links,
    mapChests: snapshot.mapChests,
  });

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
  for (const message of snapshot.warnings) {
    pushWarning(message);
  }
  for (const issue of referenceIndex.issues) {
    const message = issueToString(issue);
    if (issue.severity === 'error') {
      pushError(message);
    } else {
      pushWarning(message);
    }
  }
  const finalWarnings = warnings.filter((warning) => !errors.includes(warning));

  if (errors.length > 0) {
    return {
      ok: false,
      conflict: false,
      issues: errors,
      ...(finalWarnings.length > 0 ? { warnings: finalWarnings } : {}),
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
      warnings: finalWarnings,
    };
  } catch (error) {
    if (error instanceof VersionConflictError) {
      return {
        ok: false,
        conflict: true,
        issues: [error.message],
        currentVersion: error.currentVersion,
        ...(finalWarnings.length > 0 ? { warnings: finalWarnings } : {}),
      };
    }
    throw error;
  }
}
