import fs from 'node:fs/promises';
import path from 'node:path';

import {
  buildContentReferences,
  referenceSetsFromIndex,
} from '@sylvie/rpg-content-tools';
import type { DialogueReferenceSets } from '@sylvie/rpg-content-tools';
import {
  readVersionedJson,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import {
  loadEditorContent,
  projectDataFile,
  resolveEditorProject,
} from '@sylvie/rpg-content-tools/editor-project';
import type { EditorProject } from '@sylvie/rpg-content-tools/editor-project';
import type { DialogueDef, RpgContentPack } from '@sylvie/types';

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

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

/** 解析某个项目中的 dialogues.json 路径 */
export function dialoguesPathFor(
  project: EditorProject = resolveEditorProject(),
): string {
  return projectDataFile(project, 'dialogues.json');
}

/** 当前项目（默认或 SYLVIE_GAME 指定）的对话 JSON 路径；请求处理内部会按请求重新解析 */
export const DIALOGUES_PATH = dialoguesPathFor(resolveEditorProject());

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

async function loadMapScan(
  project: EditorProject,
  contentMaps: RpgContentPack['maps'] = {},
): Promise<MapScan> {
  const usages: Record<string, DialogueUsage[]> = {};
  const flags = new Set<string>();
  const mapIds = new Set<string>();
  const mapNames = new Map<string, string>();
  const spawnSets = new Map<string, Set<string>>();

  // 先用内容包（含 data/maps.json 覆盖）中的地图元数据作为回退，再读取 maps.json 与 Tiled 文件
  for (const [id, map] of Object.entries(contentMaps)) {
    if (!id) {
      continue;
    }
    mapIds.add(id);
    if (typeof map?.name === 'string' && map.name) {
      mapNames.set(id, map.name);
    }
  }

  try {
    const metaRaw = JSON.parse(
      await fs.readFile(projectDataFile(project, 'maps.json'), 'utf8'),
    ) as unknown;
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
    // maps.json 缺失时仍可从内容包与地图文件收集
  }

  let files: string[] = [];
  try {
    files = (await fs.readdir(project.mapsDir))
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
      raw = JSON.parse(await fs.readFile(path.join(project.mapsDir, fileName), 'utf8'));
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

interface DialoguesFileSnapshot {
  dialogues: Record<string, DialogueDef>;
  version: string;
}

/** 读取磁盘上的 dialogues.json；文件不存在时返回 null。 */
async function readDialoguesFile(
  project: EditorProject,
): Promise<DialoguesFileSnapshot | null> {
  const filePath = dialoguesPathFor(project);
  try {
    const { data, version } = await readVersionedJson<unknown>(filePath);
    return { dialogues: normalizeDialogues(data), version };
  } catch (error) {
    if (isNotFound(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * 读取当前项目的对话 JSON 版本与内容。
 * 新项目尚未生成 dialogues.json 时，回退到基础内容包中的对话（版本标记为 missing，
 * 首次保存会创建 JSON 文件）。
 */
export async function loadDialoguesVersioned(
  project: EditorProject = resolveEditorProject(),
): Promise<DialoguesFileSnapshot> {
  const snapshot = await readDialoguesFile(project);
  if (snapshot) {
    return snapshot;
  }
  const loaded = await loadEditorContent(project);
  return {
    dialogues: normalizeDialogues(loaded.content.dialogues ?? {}),
    version: 'missing',
  };
}

export async function loadDialogues(
  project: EditorProject = resolveEditorProject(),
): Promise<Record<string, DialogueDef>> {
  return (await loadDialoguesVersioned(project)).dialogues;
}

function buildPreviewDefinitions(content: RpgContentPack): PreviewDefinitions {
  const quests: Record<string, PreviewQuestDef> = {};
  for (const [id, quest] of Object.entries(content.quests ?? {})) {
    quests[id] = {
      title: quest.title,
      stageCount: quest.stages.length,
      ...(quest.rewards ? { rewards: structuredClone(quest.rewards) } : {}),
    };
  }
  const puzzles: Record<string, PreviewPuzzleDef> = {};
  for (const [id, puzzle] of Object.entries(content.puzzles ?? {})) {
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

export async function loadDialogueBootstrap(
  project: EditorProject = resolveEditorProject(),
): Promise<DialogueBootstrap> {
  const [dialoguesSnapshot, loadedContent] = await Promise.all([
    readDialoguesFile(project),
    loadEditorContent(project),
  ]);
  const content = loadedContent.content;
  const dialogues = dialoguesSnapshot
    ? dialoguesSnapshot.dialogues
    : normalizeDialogues(content.dialogues ?? {});
  const version = dialoguesSnapshot ? dialoguesSnapshot.version : 'missing';
  const mapScan = await loadMapScan(project, content.maps);
  const index = buildContentReferences({
    ...content,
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
    version,
    contentReferences,
    contentSets,
    previewDefinitions: buildPreviewDefinitions(content),
    usages: mapScan.usages,
  };
}

export async function saveDialogues(
  raw: unknown,
  options: { expectedVersion?: string } = {},
  project: EditorProject = resolveEditorProject(),
): Promise<{ dialogues: Record<string, DialogueDef>; version: string }> {
  const dialogues = normalizeDialogues(raw);
  if (Object.keys(dialogues).length === 0) {
    throw new Error('至少需要保留一个对话');
  }
  const { version } = await writeJsonAtomic(dialoguesPathFor(project), dialogues, {
    ...(options.expectedVersion !== undefined
      ? { expectedVersion: options.expectedVersion }
      : {}),
  });
  return { dialogues, version };
}
