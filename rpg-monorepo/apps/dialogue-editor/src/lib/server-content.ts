import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import {
  buildContentReferences,
  referenceSetsFromIndex,
} from '@sylvie/rpg-content-tools';
import type { DialogueReferenceSets } from '@sylvie/rpg-content-tools';
import {
  readVersionedJson,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import type { DialogueDef } from '@sylvie/types';

import {
  normalizeDialogues,
} from './dialogue-model';
import type {
  DialogueReferences,
  DialogueUsage,
  PreviewDefinitions,
  PreviewPuzzleDef,
  PreviewQuestDef,
} from './dialogue-model';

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
const CONTENT_DATA = path.join(
  REPO_ROOT,
  'contents/moonlit/content/src/data',
);
const MAPS_DIR = path.join(REPO_ROOT, 'contents/moonlit/game/assets/maps');
export const DIALOGUES_PATH = path.join(CONTENT_DATA, 'dialogues.json');
const MAPS_META_PATH = path.join(CONTENT_DATA, 'maps.json');

export interface DialogueBootstrap {
  dialogues: Record<string, DialogueDef>;
  version: string;
  contentReferences: DialogueReferences;
  contentSets: DialogueReferenceSets;
  previewDefinitions: PreviewDefinitions;
  usages: Record<string, DialogueUsage[]>;
}

interface MapScan {
  usages: Record<string, DialogueUsage[]>;
  flags: Set<string>;
  mapIds: Set<string>;
  mapNames: Map<string, string>;
  mapSpawns: Record<string, string[]>;
}

async function loadMapScan(): Promise<MapScan> {
  const usages: Record<string, DialogueUsage[]> = {};
  const flags = new Set<string>();
  const mapIds = new Set<string>();
  const mapNames = new Map<string, string>();
  const spawnSets = new Map<string, Set<string>>();

  try {
    const metaRaw = JSON.parse(await fs.readFile(MAPS_META_PATH, 'utf8')) as unknown;
    if (Array.isArray(metaRaw)) {
      for (const entry of metaRaw) {
        if (!entry || typeof entry !== 'object') {
          continue;
        }
        const record = entry as Record<string, unknown>;
        const id = typeof record.id === 'string' ? record.id : '';
        if (!id) {
          continue;
        }
        mapIds.add(id);
        if (typeof record.name === 'string') {
          mapNames.set(id, record.name);
        }
      }
    }
  } catch {
    // maps.json 缺失时仍可从地图文件收集
  }

  let files: string[] = [];
  try {
    files = (await fs.readdir(MAPS_DIR))
      .filter((fileName) => fileName.endsWith('.json'))
      .sort();
  } catch {
    return { usages, flags, mapIds, mapNames, mapSpawns: {} };
  }

  for (const fileName of files) {
    const mapId = fileName.replace(/\.json$/i, '');
    mapIds.add(mapId);
    const spawnSet = spawnSets.get(mapId) ?? new Set<string>();
    spawnSets.set(mapId, spawnSet);
    let raw: unknown;
    try {
      raw = JSON.parse(await fs.readFile(path.join(MAPS_DIR, fileName), 'utf8'));
    } catch {
      continue;
    }
    if (!raw || typeof raw !== 'object') {
      continue;
    }
    const layers = (raw as { layers?: unknown }).layers;
    if (!Array.isArray(layers)) {
      continue;
    }
    for (const layer of layers) {
      if (!layer || typeof layer !== 'object') {
        continue;
      }
      const record = layer as Record<string, unknown>;
      if (record.type !== 'objectgroup' || !Array.isArray(record.objects)) {
        continue;
      }
      for (const object of record.objects) {
        if (!object || typeof object !== 'object') {
          continue;
        }
        const item = object as Record<string, unknown>;
        const objectName = typeof item.name === 'string' ? item.name : '';
        if (item.type === 'spawn' && objectName) {
          spawnSet.add(objectName);
        }
        if (item.type === 'npc' && Array.isArray(item.properties)) {
          const dialogueProp = item.properties.find(
            (prop) =>
              prop &&
              typeof prop === 'object' &&
              (prop as { name?: unknown }).name === 'dialogue',
          ) as { value?: unknown } | undefined;
          const dialogueId =
            typeof dialogueProp?.value === 'string' ? dialogueProp.value : '';
          if (dialogueId) {
            const bucket = usages[dialogueId] ?? [];
            bucket.push({
              mapId,
              mapName: mapNames.get(mapId) ?? mapId,
              fileName,
              objectName,
            });
            usages[dialogueId] = bucket;
          }
        }
        if (Array.isArray(item.properties)) {
          for (const flagName of ['hideFlag', 'requiresFlag']) {
            const prop = item.properties.find(
              (entry) =>
                entry &&
                typeof entry === 'object' &&
                (entry as { name?: unknown }).name === flagName,
            ) as { value?: unknown } | undefined;
            if (typeof prop?.value === 'string' && prop.value) {
              flags.add(prop.value);
            }
          }
        }
      }
    }
  }
  for (const list of Object.values(usages)) {
    list.sort((left, right) =>
      `${left.mapId}:${left.objectName}`.localeCompare(
        `${right.mapId}:${right.objectName}`,
      ),
    );
  }
  const mapSpawns: Record<string, string[]> = {};
  for (const [mapId, spawnSet] of spawnSets) {
    mapSpawns[mapId] = [...spawnSet].sort();
  }
  return { usages, flags, mapIds, mapNames, mapSpawns };
}

export async function loadDialoguesVersioned(): Promise<{
  dialogues: Record<string, DialogueDef>;
  version: string;
}> {
  const { data, version } = await readVersionedJson<unknown>(DIALOGUES_PATH);
  return { dialogues: normalizeDialogues(data), version };
}

export async function loadDialogues(): Promise<Record<string, DialogueDef>> {
  return (await loadDialoguesVersioned()).dialogues;
}

function buildPreviewDefinitions(): PreviewDefinitions {
  const quests: Record<string, PreviewQuestDef> = {};
  for (const [id, quest] of Object.entries(MOONLIT_CONTENT.quests)) {
    quests[id] = {
      title: quest.title,
      stageCount: quest.stages.length,
      ...(quest.rewards ? { rewards: structuredClone(quest.rewards) } : {}),
    };
  }
  const puzzles: Record<string, PreviewPuzzleDef> = {};
  for (const [id, puzzle] of Object.entries(MOONLIT_CONTENT.puzzles ?? {})) {
    puzzles[id] = {
      id: puzzle.id,
      ...(puzzle.name ? { name: puzzle.name } : {}),
      switches: puzzle.switches.map((entry) => ({
        id: entry.id,
        ...(entry.label ? { label: entry.label } : {}),
      })),
      solvedFlag: puzzle.solvedFlag,
      ...(puzzle.solvedText ? { solvedText: puzzle.solvedText } : {}),
      ...(puzzle.rewards ? { rewards: structuredClone(puzzle.rewards) } : {}),
    };
  }
  return { quests, puzzles };
}

export async function loadDialogueBootstrap(): Promise<DialogueBootstrap> {
  const [loaded, mapScan] = await Promise.all([
    loadDialoguesVersioned(),
    loadMapScan(),
  ]);
  const dialogues = loaded.dialogues;
  const index = buildContentReferences({
    ...MOONLIT_CONTENT,
    dialogues,
  });
  const contentSets: DialogueReferenceSets = {
    ...referenceSetsFromIndex(index),
    mapSpawns: mapScan.mapSpawns,
  };
  const contentReferences: DialogueReferences = {
    flags: [...new Set([...index.flags, ...mapScan.flags])].sort(),
    items: index.items.map((entry) => entry.id),
    quests: index.quests.map((entry) => entry.id),
    kills: index.enemies.map((entry) => entry.id),
    encounters: index.encounters.map((entry) => entry.id),
    shops: index.shops.map((entry) => entry.id),
    maps: [...new Set([...contentSets.maps, ...mapScan.mapIds])].sort(),
    members: index.characters.map((entry) => entry.id),
    puzzles: index.puzzles.map((entry) => entry.id),
    cutscenes: index.cutscenes.map((entry) => entry.id),
    miniGames: index.miniGames.map((entry) => entry.id),
    puzzleSwitches: Object.entries(index.puzzleSwitches)
      .flatMap(([puzzleId, switches]) =>
        switches.map((switchId) => `${puzzleId}:${switchId}`),
      )
      .sort(),
    speakers: index.speakers,
    portraits: index.portraits,
  };

  return {
    dialogues,
    version: loaded.version,
    contentReferences,
    contentSets,
    previewDefinitions: buildPreviewDefinitions(),
    usages: mapScan.usages,
  };
}

export async function saveDialogues(
  raw: unknown,
  options: { expectedVersion?: string } = {},
): Promise<{ dialogues: Record<string, DialogueDef>; version: string }> {
  const dialogues = normalizeDialogues(raw);
  if (Object.keys(dialogues).length === 0) {
    throw new Error('至少需要保留一个对话');
  }
  const { version } = await writeJsonAtomic(DIALOGUES_PATH, dialogues, {
    ...(options.expectedVersion !== undefined
      ? { expectedVersion: options.expectedVersion }
      : {}),
  });
  return { dialogues, version };
}
