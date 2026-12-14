import { existsSync, readdirSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import type { EnemyDef, ItemDef, SkillDef } from '@sylvie/types';

import { normalizeEntries, validateTables } from './table-model';
import type {
  DataReferences,
  DataResources,
  DataTables,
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

function readPngNames(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir)
    .filter((file) => file.toLowerCase().endsWith('.png'))
    .map((file) => file.replace(/\.png$/i, ''))
    .sort();
}

export const DATA_RESOURCES: DataResources = {
  icons: readPngNames(path.join(REPO_ROOT, 'contents/moonlit/ui/assets/icons')),
  enemySprites: readPngNames(path.join(REPO_ROOT, 'contents/moonlit/game/assets/enemies')),
};

export const TABLE_PATHS: Record<TableKind, string> = {
  items: path.join(DATA_DIR, 'items.json'),
  skills: path.join(DATA_DIR, 'skills.json'),
  enemies: path.join(DATA_DIR, 'enemies.json'),
};

export const DATA_REFERENCES: DataReferences = {
  items: Object.values(MOONLIT_CONTENT.items).map((item) => ({ id: item.id, name: item.name })),
  skills: Object.values(MOONLIT_CONTENT.skills).map((skill) => ({
    id: skill.id,
    name: skill.name,
  })),
  enemies: Object.values(MOONLIT_CONTENT.enemies).map((enemy) => ({
    id: enemy.id,
    name: enemy.name,
  })),
  statuses: Object.values(MOONLIT_CONTENT.statusEffects ?? {}).map((status) => ({
    id: status.id,
    name: status.name,
  })),
};

interface TiledObjectLike {
  name?: string;
  type?: string;
  properties?: { name?: string; value?: unknown }[];
}

function readMapChests(): MapChestUsage[] {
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
              mapName: MOONLIT_CONTENT.maps[mapId]?.name ?? mapId,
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

export const DATA_USAGE_INDEX: DataUsageIndex = buildDataUsageIndex(
  MOONLIT_CONTENT,
  readMapChests(),
);

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(file, 'utf8')) as unknown;
}

export async function loadTables(): Promise<DataTables> {
  const [items, skills, enemies] = await Promise.all([
    readJson(TABLE_PATHS.items),
    readJson(TABLE_PATHS.skills),
    readJson(TABLE_PATHS.enemies),
  ]);
  return {
    items: items as Record<string, ItemDef>,
    skills: skills as Record<string, SkillDef>,
    enemies: enemies as Record<string, EnemyDef>,
  };
}

export function normalizeTables(
  tables: DataTables,
): DataTables {
  return {
    items: normalizeEntries('items', tables.items as Record<string, TableEntry>) as Record<
      string,
      ItemDef
    >,
    skills: normalizeEntries('skills', tables.skills as Record<string, TableEntry>) as Record<
      string,
      SkillDef
    >,
    enemies: normalizeEntries('enemies', tables.enemies as Record<string, TableEntry>) as Record<
      string,
      EnemyDef
    >,
  };
}

export async function saveTables(
  input: DataTables,
): Promise<{ ok: true } | { ok: false; issues: string[] }> {
  const tables = normalizeTables(input);
  const issues = validateTables(tables, DATA_REFERENCES, DATA_RESOURCES);
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  for (const kind of Object.keys(TABLE_PATHS) as TableKind[]) {
    await fs.writeFile(
      TABLE_PATHS[kind],
      JSON.stringify(tables[kind], null, 2) + '\n',
      'utf8',
    );
  }
  return { ok: true };
}
