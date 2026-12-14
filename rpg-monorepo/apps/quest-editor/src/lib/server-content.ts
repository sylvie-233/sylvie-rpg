import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import { buildContentReferences } from '@sylvie/rpg-content-tools';
import type { QuestDef } from '@sylvie/types';

import {
  buildQuestFlowIndex,
  normalizeQuest,
  validateQuestMap,
} from './quest-model';
import type { QuestFlowIndex, QuestReferences } from './quest-model';

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'contents/moonlit/content/src/data/quests.json'))) {
      return candidate;
    }
  }
  throw new Error('无法定位仓库根目录（缺少 quests.json）');
}

const REPO_ROOT = findRepoRoot();
const QUESTS_PATH = path.join(
  REPO_ROOT,
  'contents/moonlit/content/src/data/quests.json',
);

export const QUEST_REFERENCES: QuestReferences = {
  items: Object.values(MOONLIT_CONTENT.items).map((item) => ({
    id: item.id,
    name: item.name,
  })),
  enemies: Object.values(MOONLIT_CONTENT.enemies).map((enemy) => ({
    id: enemy.id,
    name: enemy.name,
  })),
  flags: buildContentReferences(MOONLIT_CONTENT).flags,
};

export function buildQuestFlow(
  quests: Record<string, QuestDef>,
): QuestFlowIndex {
  return buildQuestFlowIndex(
    quests,
    MOONLIT_CONTENT.dialogues,
    MOONLIT_CONTENT.achievements,
  );
}

export async function loadQuests(): Promise<Record<string, QuestDef>> {
  return JSON.parse(await fs.readFile(QUESTS_PATH, 'utf8')) as Record<string, QuestDef>;
}

export function normalizeQuestMap(
  quests: Record<string, QuestDef>,
): Record<string, QuestDef> {
  return Object.fromEntries(
    Object.entries(quests).map(([id, quest]) => [id.trim(), normalizeQuest(id, quest)]),
  );
}

export async function saveQuests(
  quests: Record<string, QuestDef>,
): Promise<{ ok: true } | { ok: false; issues: string[] }> {
  const normalized = normalizeQuestMap(quests);
  const issues = validateQuestMap(normalized, QUEST_REFERENCES);
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  await fs.writeFile(
    QUESTS_PATH,
    JSON.stringify(normalized, null, 2) + '\n',
    'utf8',
  );
  return { ok: true };
}
