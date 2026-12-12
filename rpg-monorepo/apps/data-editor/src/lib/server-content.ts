import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import type { EnemyDef, ItemDef, SkillDef } from '@sylvie/types';

import { normalizeEntries, validateTables } from './table-model';
import type { DataReferences, DataTables, TableEntry, TableKind } from './table-model';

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
  const issues = validateTables(tables, DATA_REFERENCES);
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
