import { existsSync, readdirSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import { buildContentReferences } from '@sylvie/rpg-content-tools';
import {
  VersionConflictError,
  getFileVersion,
  readVersionedJson,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import type {
  AchievementDef,
  CraftingRecipeDef,
  CutsceneDef,
  DialogueDef,
  EnemyDef,
  ItemDef,
  MapMeta,
  QuestDef,
  RpgContentPack,
  SkillDef,
  ShopDef,
} from '@sylvie/types';

import { normalizeEntries, TABLE_KINDS, validateTables } from './table-model';
import type {
  DataReferences,
  DataResources,
  DataTables,
  ReferenceOption,
  TableEntry,
  TableKind,
} from './table-model';
import { buildDataUsageIndex } from './usage-index';
import type { DataUsageIndex, MapChestUsage } from './usage-index';

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'contents/moonlit/content/src/data/items.json'))) {
      return candidate;
    }
  }
  throw new Error('无法定位仓库根目录（缺少 items.json）');
}

const REPO_ROOT = findRepoRoot();
const DATA_DIR = path.join(REPO_ROOT, 'contents/moonlit/content/src/data');

export const TABLE_PATHS: Record<TableKind, string> = {
  items: path.join(DATA_DIR, 'items.json'),
  skills: path.join(DATA_DIR, 'skills.json'),
  enemies: path.join(DATA_DIR, 'enemies.json'),
  shops: path.join(DATA_DIR, 'shops.json'),
  recipes: path.join(DATA_DIR, 'recipes.json'),
};

const EXTRA_TABLE_PATHS = {
  dialogues: path.join(DATA_DIR, 'dialogues.json'),
  quests: path.join(DATA_DIR, 'quests.json'),
  achievements: path.join(DATA_DIR, 'achievements.json'),
  cutscenes: path.join(DATA_DIR, 'cutscenes.json'),
  maps: path.join(DATA_DIR, 'maps.json'),
};

export type TableVersions = Record<TableKind, string>;

export function combineTableVersions(versions: TableVersions): string {
  return TABLE_KINDS.map((kind) => versions[kind]).join(':');
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

async function readPngNames(dir: string): Promise<string[]> {
  try {
    const files = await fs.readdir(dir);
    return files
      .filter((file) => file.toLowerCase().endsWith('.png'))
      .map((file) => file.replace(/\.png$/i, ''))
      .sort();
  } catch (error) {
    if (isNotFound(error)) {
      return [];
    }
    throw error;
  }
}

async function loadDataResources(): Promise<DataResources> {
  const [icons, enemySprites] = await Promise.all([
    readPngNames(path.join(REPO_ROOT, 'contents/moonlit/ui/assets/icons')),
    readPngNames(path.join(REPO_ROOT, 'contents/moonlit/game/assets/enemies')),
  ]);
  return { icons, enemySprites };
}

function referenceOptions<T extends { id: string; name: string }>(
  record: Record<string, T>,
): ReferenceOption[] {
  return Object.entries(record).map(([key, entry]) => ({
    id: entry.id || key,
    name: entry.name || key,
  }));
}

export function buildDataReferences(
  tables: DataTables,
  flags: readonly string[] = [],
): DataReferences {
  return {
    items: referenceOptions(tables.items),
    skills: referenceOptions(tables.skills),
    enemies: referenceOptions(tables.enemies),
    statuses: Object.values(MOONLIT_CONTENT.statusEffects ?? {}).map((status) => ({
      id: status.id,
      name: status.name,
    })),
    flags: flags.map((flag) => ({ id: flag, name: flag })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

async function readJsonOrNull(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

/**
 * 从磁盘读取当前五张表，并合并其它 JSON 表（对话/任务/成就/地图）为内容包快照。
 * 非 JSON 表继续来自 MOONLIT_CONTENT。
 */
export async function loadFreshContent(tables?: DataTables): Promise<RpgContentPack> {
  const currentTables = tables ?? (await loadTables());
  const [dialoguesRaw, questsRaw, achievementsRaw, cutscenesRaw, mapsRaw] = await Promise.all([
    readJsonOrNull(EXTRA_TABLE_PATHS.dialogues),
    readJsonOrNull(EXTRA_TABLE_PATHS.quests),
    readJsonOrNull(EXTRA_TABLE_PATHS.achievements),
    readJsonOrNull(EXTRA_TABLE_PATHS.cutscenes),
    readJsonOrNull(EXTRA_TABLE_PATHS.maps),
  ]);
  const dialogues = isRecord(dialoguesRaw)
    ? (dialoguesRaw as Record<string, DialogueDef>)
    : MOONLIT_CONTENT.dialogues;
  const quests = isRecord(questsRaw)
    ? (questsRaw as Record<string, QuestDef>)
    : MOONLIT_CONTENT.quests;
  const achievements = Array.isArray(achievementsRaw)
    ? (achievementsRaw as AchievementDef[])
    : MOONLIT_CONTENT.achievements;
  const cutscenes = isRecord(cutscenesRaw)
    ? (cutscenesRaw as Record<string, CutsceneDef>)
    : MOONLIT_CONTENT.cutscenes;
  let maps = MOONLIT_CONTENT.maps;
  if (Array.isArray(mapsRaw)) {
    const parsedMaps = mapsRaw.filter(
      (entry): entry is MapMeta =>
        isRecord(entry) && typeof entry.id === 'string' && typeof entry.name === 'string',
    );
    if (parsedMaps.length > 0) {
      maps = Object.fromEntries(parsedMaps.map((map) => [map.id, map]));
    }
  }
  return {
    ...MOONLIT_CONTENT,
    items: currentTables.items ?? MOONLIT_CONTENT.items,
    skills: currentTables.skills ?? MOONLIT_CONTENT.skills,
    enemies: currentTables.enemies ?? MOONLIT_CONTENT.enemies,
    shops: currentTables.shops ?? MOONLIT_CONTENT.shops,
    recipes: currentTables.recipes ?? MOONLIT_CONTENT.recipes,
    dialogues,
    quests,
    achievements,
    ...(cutscenes ? { cutscenes } : {}),
    maps,
  };
}

interface TiledObjectLike {
  name?: string;
  type?: string;
  properties?: { name?: string; value?: unknown }[];
}

function readMapChests(maps: Record<string, MapMeta> = MOONLIT_CONTENT.maps): MapChestUsage[] {
  const mapsDir = path.join(REPO_ROOT, 'contents/moonlit/game/assets/maps');
  if (!existsSync(mapsDir)) {
    return [];
  }
  const usages: MapChestUsage[] = [];
  for (const fileName of readdirSync(mapsDir)) {
    if (!fileName.endsWith('.json')) {
      continue;
    }
    const mapId = fileName.replace(/\.json$/i, '');
    try {
      const map = JSON.parse(readFileSync(path.join(mapsDir, fileName), 'utf8')) as {
        layers?: { type?: string; objects?: TiledObjectLike[] }[];
      };
      for (const layer of map.layers ?? []) {
        if (layer.type !== 'objectgroup') {
          continue;
        }
        for (const object of layer.objects ?? []) {
          if (object.type !== 'chest') {
            continue;
          }
          const itemId = object.properties?.find((entry) => entry.name === 'itemId')?.value;
          if (typeof itemId === 'string' && itemId) {
            usages.push({
              mapId,
              mapName: maps[mapId]?.name ?? mapId,
              objectName: object.name ?? '(未命名宝箱)',
              itemId,
            });
          }
        }
      }
    } catch {
      // 损坏的地图由 validate:content 报告，这里跳过
    }
  }
  return usages;
}

async function readTableSnapshot(): Promise<{ tables: DataTables; versions: TableVersions }> {
  const results = await Promise.all(
    TABLE_KINDS.map(async (kind) => {
      const { data, version } = await readVersionedJson<unknown>(TABLE_PATHS[kind]);
      return { kind, data, version };
    }),
  );
  const tables = {
    items: {},
    skills: {},
    enemies: {},
    shops: {},
    recipes: {},
  } as DataTables;
  const versions = {
    items: '',
    skills: '',
    enemies: '',
    shops: '',
    recipes: '',
  } as TableVersions;
  for (const result of results) {
    versions[result.kind] = result.version;
    if (result.kind === 'items') {
      tables.items = result.data as Record<string, ItemDef>;
    } else if (result.kind === 'skills') {
      tables.skills = result.data as Record<string, SkillDef>;
    } else if (result.kind === 'enemies') {
      tables.enemies = result.data as Record<string, EnemyDef>;
    } else if (result.kind === 'shops') {
      tables.shops = result.data as Record<string, ShopDef>;
    } else {
      tables.recipes = result.data as Record<string, CraftingRecipeDef>;
    }
  }
  return { tables, versions };
}

export async function loadTables(): Promise<DataTables> {
  return (await readTableSnapshot()).tables;
}

export async function loadTableVersions(): Promise<TableVersions> {
  const entries = await Promise.all(
    TABLE_KINDS.map(async (kind) => [kind, await getFileVersion(TABLE_PATHS[kind])] as const),
  );
  return Object.fromEntries(entries) as TableVersions;
}

export async function loadDataReferences(tables?: DataTables): Promise<DataReferences> {
  const currentTables = tables ?? (await loadTables());
  const content = await loadFreshContent(currentTables);
  return buildDataReferences(currentTables, buildContentReferences(content).flags);
}

export { loadDataResources };

export async function loadDataUsageIndex(tables?: DataTables): Promise<DataUsageIndex> {
  const content = await loadFreshContent(tables);
  return buildDataUsageIndex(content, readMapChests(content.maps));
}

export interface EditorContext {
  tables: DataTables;
  versions: TableVersions;
  version: string;
  references: DataReferences;
  resources: DataResources;
  usageIndex: DataUsageIndex;
}

/** 按请求从磁盘重建编辑器上下文，避免模块级常量在启动后冻结 */
export async function loadEditorContext(): Promise<EditorContext> {
  const [snapshot, resources] = await Promise.all([readTableSnapshot(), loadDataResources()]);
  const content = await loadFreshContent(snapshot.tables);
  const references = buildDataReferences(
    snapshot.tables,
    buildContentReferences(content).flags,
  );
  const usageIndex = buildDataUsageIndex(content, readMapChests(content.maps));
  return {
    tables: snapshot.tables,
    versions: snapshot.versions,
    version: combineTableVersions(snapshot.versions),
    references,
    resources,
    usageIndex,
  };
}

export function normalizeTables(tables: DataTables): DataTables {
  return {
    items: normalizeEntries('items', (tables.items ?? {}) as Record<string, TableEntry>) as Record<
      string,
      ItemDef
    >,
    skills: normalizeEntries('skills', (tables.skills ?? {}) as Record<string, TableEntry>) as Record<
      string,
      SkillDef
    >,
    enemies: normalizeEntries(
      'enemies',
      (tables.enemies ?? {}) as Record<string, TableEntry>,
    ) as Record<string, EnemyDef>,
    shops: normalizeEntries('shops', (tables.shops ?? {}) as Record<string, TableEntry>) as Record<
      string,
      ShopDef
    >,
    recipes: normalizeEntries(
      'recipes',
      (tables.recipes ?? {}) as Record<string, TableEntry>,
    ) as Record<string, CraftingRecipeDef>,
  };
}

export interface SaveTablesOptions {
  /** 客户端加载/上次保存时的版本指纹；提供时执行乐观并发校验 */
  baseVersion?: string;
}

export type SaveTablesResult =
  | { ok: true; version: string; versions: TableVersions }
  | { ok: false; conflict: true; currentVersion: string; issues: string[] }
  | { ok: false; issues: string[] };

export async function saveTables(
  input: DataTables,
  options: SaveTablesOptions = {},
): Promise<SaveTablesResult> {
  const normalized = normalizeTables(input);
  const snapshot = await readTableSnapshot();
  const currentVersion = combineTableVersions(snapshot.versions);
  if (options.baseVersion !== undefined && options.baseVersion !== currentVersion) {
    return {
      ok: false,
      conflict: true,
      currentVersion,
      issues: ['内容文件已被其它编辑器或标签页修改，请刷新后重试'],
    };
  }
  const resources = await loadDataResources();
  const references = buildDataReferences(normalized);
  const issues = validateTables(normalized, references, resources);
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  const nextVersions: Partial<TableVersions> = {};
  try {
    for (const kind of TABLE_KINDS) {
      const result = await writeJsonAtomic(TABLE_PATHS[kind], normalized[kind], {
        expectedVersion: snapshot.versions[kind],
      });
      nextVersions[kind] = result.version;
    }
  } catch (error) {
    if (error instanceof VersionConflictError) {
      const latestVersions = await loadTableVersions();
      return {
        ok: false,
        conflict: true,
        currentVersion: combineTableVersions(latestVersions),
        issues: [error.message],
      };
    }
    throw error;
  }
  const versions = nextVersions as TableVersions;
  return { ok: true, version: combineTableVersions(versions), versions };
}
