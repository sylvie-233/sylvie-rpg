import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import type { DialogueDef } from '@sylvie/types';

import { collectReferences, normalizeDialogues } from './dialogue-model';
import type { DialogueReferences } from './dialogue-model';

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
        path.join(
          candidate,
          'contents/moonlit/content/src/data/dialogues.json',
        ),
      )
    ) {
      return candidate;
    }
  }
  throw new Error(
    '无法定位仓库根目录（缺少 contents/moonlit/content/src/data/dialogues.json）',
  );
}

const REPO_ROOT = findRepoRoot();
export const DIALOGUES_PATH = path.join(
  REPO_ROOT,
  'contents/moonlit/content/src/data/dialogues.json',
);
const MAPS_META_PATH = path.join(
  REPO_ROOT,
  'contents/moonlit/content/src/data/maps.json',
);

export interface DialogueBootstrap {
  dialogues: Record<string, DialogueDef>;
  references: DialogueReferences;
}

async function loadMapIds(): Promise<string[]> {
  try {
    const raw = JSON.parse(await fs.readFile(MAPS_META_PATH, 'utf8')) as unknown;
    if (!Array.isArray(raw)) {
      return [];
    }
    return raw.flatMap((entry) =>
      entry && typeof entry === 'object' && typeof (entry as { id?: unknown }).id === 'string'
        ? [(entry as { id: string }).id]
        : [],
    );
  } catch {
    return [];
  }
}

export async function loadDialogues(): Promise<Record<string, DialogueDef>> {
  const raw = JSON.parse(await fs.readFile(DIALOGUES_PATH, 'utf8')) as unknown;
  return normalizeDialogues(raw);
}

export async function loadDialogueBootstrap(): Promise<DialogueBootstrap> {
  const [dialogues, mapIds] = await Promise.all([loadDialogues(), loadMapIds()]);
  return {
    dialogues,
    references: collectReferences(dialogues, mapIds),
  };
}

export async function saveDialogues(
  raw: unknown,
): Promise<Record<string, DialogueDef>> {
  const dialogues = normalizeDialogues(raw);
  if (Object.keys(dialogues).length === 0) {
    throw new Error('至少需要保留一个对话');
  }
  await fs.writeFile(
    DIALOGUES_PATH,
    `${JSON.stringify(dialogues, null, 2)}\n`,
    'utf8',
  );
  return dialogues;
}
