import { existsSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import { buildContentReferences } from '@sylvie/rpg-content-tools';
import type { AchievementDef, EnemyDef } from '@sylvie/types';

import { normalizeAchievements, validateAchievements } from './achievement-model';
import type { AchievementReferences } from './achievement-model';

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'contents/moonlit/content/src/data/achievements.json'))) {
      return candidate;
    }
  }
  throw new Error('无法定位仓库根目录（缺少 achievements.json）');
}

const REPO_ROOT = findRepoRoot();
const ACHIEVEMENTS_PATH = path.join(
  REPO_ROOT,
  'contents/moonlit/content/src/data/achievements.json',
);

const contentReferences = buildContentReferences(MOONLIT_CONTENT);

function readIconNames(): string[] {
  const dir = path.join(REPO_ROOT, 'contents/moonlit/ui/assets/icons');
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir)
    .filter((file) => file.toLowerCase().endsWith('.png'))
    .map((file) => file.replace(/\.png$/i, ''))
    .sort();
}

export const ACHIEVEMENT_REFERENCES: AchievementReferences = {
  quests: contentReferences.quests.map(({ id, name }) => ({ id, name })),
  items: contentReferences.items.map(({ id, name }) => ({ id, name })),
  enemies: contentReferences.enemies.map(({ id, name }) => ({ id, name })),
  skills: contentReferences.skills.map(({ id, name }) => ({ id, name })),
  flags: contentReferences.flags,
  icons: readIconNames(),
};

export const BESTIARY_ENTRIES: EnemyDef[] = Object.values(MOONLIT_CONTENT.enemies).sort(
  (left, right) => left.id.localeCompare(right.id),
);

export async function loadAchievements(): Promise<AchievementDef[]> {
  const data = JSON.parse(await fs.readFile(ACHIEVEMENTS_PATH, 'utf8')) as unknown;
  if (!Array.isArray(data)) {
    throw new Error('achievements.json 必须是数组');
  }
  return data as AchievementDef[];
}

export async function saveAchievements(
  achievements: AchievementDef[],
): Promise<{ ok: true } | { ok: false; issues: string[] }> {
  if (!Array.isArray(achievements)) {
    return { ok: false, issues: ['成就数据必须是数组'] };
  }
  const normalized = normalizeAchievements(achievements);
  const issues = validateAchievements(normalized, ACHIEVEMENT_REFERENCES);
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  await fs.writeFile(
    ACHIEVEMENTS_PATH,
    JSON.stringify(normalized, null, 2) + '\n',
    'utf8',
  );
  return { ok: true };
}
