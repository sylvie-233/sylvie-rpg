import { existsSync, readdirSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { buildContentReferences } from '@sylvie/rpg-content-tools';
import {
  VersionConflictError,
  getFileVersion,
  readVersionedJson,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import {
  loadEditorContent,
  projectDataFile,
  resolveEditorProject,
} from '@sylvie/rpg-content-tools/editor-project';
import type { EditorProject } from '@sylvie/rpg-content-tools/editor-project';
import type {
  CraftingRecipeDef,
  EnemyDef,
  ItemDef,
  MapMeta,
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

function tablePathsFor(project: EditorProject): Record<TableKind, string> {
  return {
    items: projectDataFile(project, 'items.json'),
    skills: projectDataFile(project, 'skills.json'),
    enemies: projectDataFile(project, 'enemies.json'),
    shops: projectDataFile(project, 'shops.json'),
    recipes: projectDataFile(project, 'recipes.json'),
  };
}

/** 当前项目（默认或 SYLVIE_GAME 指定）的五张表路径；请求处理内部会按请求重新解析 */
export const TABLE_PATHS: Record<TableKind, string> = tablePathsFor(resolveEditorProject());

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

async function loadDataResources(
  project: EditorProject = resolveEditorProject(),
): Promise<DataResources> {
  const [icons, enemySprites] = await Promise.all([
    readPngNames(path.join(project.uiAssetsDir, 'icons')),
    readPngNames(path.join(project.gameAssetsDir, 'enemies')),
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
  statusEffects: RpgContentPack['statusEffects'] = {},
): DataReferences {
  return {
    items: referenceOptions(tables.items),
    skills: referenceOptions(tables.skills),
    enemies: referenceOptions(tables.enemies),
    statuses: Object.values(statusEffects ?? {}).map((status) => ({
      id: status.id,
      name: status.name,
    })),
    flags: flags.map((flag) => ({ id: flag, name: flag })),
  };
}

/**
 * 从磁盘加载当前项目内容包（TS 基础内容 + data/ 下 JSON 表覆盖），
 * 再用当前编辑中的五张表覆盖 items/skills/enemies/shops/recipes。
 */
export async function loadFreshContent(
  tables?: DataTables,
  project: EditorProject = resolveEditorProject(),
): Promise<RpgContentPack> {
  const currentTables = tables ?? (await loadTables(project));
  const { content } = await loadEditorContent(project);
  return {
    ...content,
    items: currentTables.items ?? content.items,
    skills: currentTables.skills ?? content.skills,
    enemies: currentTables.enemies ?? content.enemies,
    shops: currentTables.shops ?? content.shops,
    recipes: currentTables.recipes ?? content.recipes,
  };
}

interface TiledObjectLike {
  name?: string;
  type?: string;
  properties?: { name?: string; value?: unknown }[];
}

function readMapChests(
  maps: Record<string, MapMeta>,
  project: EditorProject = resolveEditorProject(),
): MapChestUsage[] {
  const mapsDir = project.mapsDir;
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

function tableDataFromContent(content: RpgContentPack, kind: TableKind): unknown {
  if (kind === 'items') return content.items;
  if (kind === 'skills') return content.skills;
  if (kind === 'enemies') return content.enemies;
  if (kind === 'shops') return content.shops;
  return content.recipes ?? {};
}

async function readTableSnapshot(
  project: EditorProject = resolveEditorProject(),
): Promise<{ tables: DataTables; versions: TableVersions }> {
  const tablePaths = tablePathsFor(project);
  let fallbackContent: Promise<RpgContentPack> | null = null;
  const loadFallbackContent = (): Promise<RpgContentPack> => {
    fallbackContent ??= loadEditorContent(project).then((loaded) => loaded.content);
    return fallbackContent;
  };
  const results = await Promise.all(
    TABLE_KINDS.map(async (kind) => {
      const file = tablePaths[kind];
      try {
        const { data, version } = await readVersionedJson<unknown>(file);
        return { kind, data, version };
      } catch (error) {
        if (!isNotFound(error)) {
          throw error;
        }
        // 新脚手架项目可能尚未落盘 JSON 表，回退到内容包基础数据
        const content = await loadFallbackContent();
        return { kind, data: tableDataFromContent(content, kind), version: 'missing' };
      }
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

export async function loadTables(
  project: EditorProject = resolveEditorProject(),
): Promise<DataTables> {
  return (await readTableSnapshot(project)).tables;
}

export async function loadTableVersions(
  project: EditorProject = resolveEditorProject(),
): Promise<TableVersions> {
  const tablePaths = tablePathsFor(project);
  const entries = await Promise.all(
    TABLE_KINDS.map(
      async (kind) => [kind, await getFileVersion(tablePaths[kind])] as const,
    ),
  );
  return Object.fromEntries(entries) as TableVersions;
}

export async function loadDataReferences(
  tables?: DataTables,
  project: EditorProject = resolveEditorProject(),
): Promise<DataReferences> {
  const currentTables = tables ?? (await loadTables(project));
  const content = await loadFreshContent(currentTables, project);
  return buildDataReferences(
    currentTables,
    buildContentReferences(content).flags,
    content.statusEffects,
  );
}

export { loadDataResources };

export async function loadDataUsageIndex(
  tables?: DataTables,
  project: EditorProject = resolveEditorProject(),
): Promise<DataUsageIndex> {
  const content = await loadFreshContent(tables, project);
  return buildDataUsageIndex(content, readMapChests(content.maps, project));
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
export async function loadEditorContext(
  project: EditorProject = resolveEditorProject(),
): Promise<EditorContext> {
  const [snapshot, resources] = await Promise.all([
    readTableSnapshot(project),
    loadDataResources(project),
  ]);
  const content = await loadFreshContent(snapshot.tables, project);
  const references = buildDataReferences(
    snapshot.tables,
    buildContentReferences(content).flags,
    content.statusEffects,
  );
  const usageIndex = buildDataUsageIndex(content, readMapChests(content.maps, project));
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
  project: EditorProject = resolveEditorProject(),
): Promise<SaveTablesResult> {
  const normalized = normalizeTables(input);
  const snapshot = await readTableSnapshot(project);
  const currentVersion = combineTableVersions(snapshot.versions);
  if (options.baseVersion !== undefined && options.baseVersion !== currentVersion) {
    return {
      ok: false,
      conflict: true,
      currentVersion,
      issues: ['内容文件已被其它编辑器或标签页修改，请刷新后重试'],
    };
  }
  const [resources, loaded] = await Promise.all([
    loadDataResources(project),
    loadEditorContent(project),
  ]);
  const references = buildDataReferences(normalized, undefined, loaded.content.statusEffects);
  const issues = validateTables(normalized, references, resources);
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  const tablePaths = tablePathsFor(project);
  const nextVersions: Partial<TableVersions> = {};
  try {
    for (const kind of TABLE_KINDS) {
      const result = await writeJsonAtomic(tablePaths[kind], normalized[kind], {
        expectedVersion: snapshot.versions[kind],
      });
      nextVersions[kind] = result.version;
    }
  } catch (error) {
    if (error instanceof VersionConflictError) {
      const latestVersions = await loadTableVersions(project);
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
