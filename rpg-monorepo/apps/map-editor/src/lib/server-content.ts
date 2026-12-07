import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import { buildContentReferences } from '@sylvie/rpg-content-tools';
import type { DialogueDef, MapEncounterWeight, MapMeta } from '@sylvie/types';

import { normalizeMap, objectLayer, serializeMap } from './map-utils';
import type {
  EditorBootstrap,
  MapEditorReferences,
  MapFile,
  TiledMap,
  TilesetMeta,
} from './types';

// 内容工具直接读写仓库内的内容包素材，不复制第二份地图数据。
function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'contents/moonlit/game/assets/maps'))) {
      return candidate;
    }
  }
  throw new Error('无法定位仓库根目录（缺少 contents/moonlit/game/assets/maps）');
}

const REPO_ROOT = findRepoRoot();
export const MAPS_DIR = path.join(REPO_ROOT, 'contents/moonlit/game/assets/maps');
const CONTENT_DATA_DIR = path.join(
  REPO_ROOT,
  'contents/moonlit/content/src/data',
);
const CONTENT_MAPS_PATH = path.join(CONTENT_DATA_DIR, 'maps.json');
const DIALOGUES_PATH = path.join(CONTENT_DATA_DIR, 'dialogues.json');
const TILESET_META_PATH = path.join(
  REPO_ROOT,
  'contents/moonlit/game/assets/tilesets/main.json',
);
const TILESET_IMAGE_PATH = path.join(
  REPO_ROOT,
  'contents/moonlit/game/assets/tilesets/main.png',
);

const FILE_NAME_PATTERN = /^[A-Za-z0-9_-]+\.json$/;

export async function loadTilesetMeta(): Promise<TilesetMeta> {
  const raw = JSON.parse(await fs.readFile(TILESET_META_PATH, 'utf8')) as TilesetMeta;
  if (!Array.isArray(raw.tiles) || !raw.tileCount) {
    throw new Error('图块元数据 main.json 格式无效');
  }
  return raw;
}

export async function readTilesetImage(): Promise<Uint8Array> {
  return new Uint8Array(await fs.readFile(TILESET_IMAGE_PATH));
}

function parseEncounters(value: unknown): MapEncounterWeight[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const encounters: MapEncounterWeight[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const encounterId =
      typeof record.encounterId === 'string' ? record.encounterId.trim() : '';
    const weight = Number(record.weight);
    if (!encounterId || !Number.isFinite(weight) || weight <= 0) {
      continue;
    }
    encounters.push({ encounterId, weight });
  }
  return encounters;
}

function parseMetaEntry(
  value: unknown,
  id: string,
  width: number,
  height: number,
): MapMeta {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const name = typeof record.name === 'string' && record.name.trim()
    ? record.name.trim()
    : id;
  const encounterRate = Number(record.encounterRate);
  return {
    id,
    name,
    width,
    height,
    safe: record.safe === true,
    encounterRate: Number.isFinite(encounterRate)
      ? Math.min(1, Math.max(0, encounterRate))
      : 0,
    encounters: parseEncounters(record.encounters),
  };
}

export async function loadMapMetaList(): Promise<MapMeta[]> {
  try {
    const raw = JSON.parse(await fs.readFile(CONTENT_MAPS_PATH, 'utf8')) as unknown;
    if (!Array.isArray(raw)) {
      return [];
    }
    return raw.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') {
        return [];
      }
      const record = entry as Record<string, unknown>;
      const id = typeof record.id === 'string' ? record.id.trim() : '';
      if (!id) {
        return [];
      }
      return [
        parseMetaEntry(
          record,
          id,
          Number(record.width) || 0,
          Number(record.height) || 0,
        ),
      ];
    });
  } catch (error) {
    console.warn('[map-editor] 读取 maps.json 失败', error);
    return [];
  }
}

export async function loadMaps(): Promise<MapFile[]> {
  const meta = await loadTilesetMeta();
  const entries = await fs.readdir(MAPS_DIR, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
  const maps: MapFile[] = [];
  for (const fileName of files) {
    try {
      const raw = JSON.parse(await fs.readFile(path.join(MAPS_DIR, fileName), 'utf8')) as unknown;
      maps.push({ fileName, map: normalizeMap(raw, meta) });
    } catch (error) {
      console.warn(`[map-editor] 跳过无法解析的地图 ${fileName}`, error);
    }
  }
  return maps;
}

async function loadCurrentDialogues(): Promise<Record<string, DialogueDef>> {
  try {
    const raw = JSON.parse(await fs.readFile(DIALOGUES_PATH, 'utf8')) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return MOONLIT_CONTENT.dialogues;
    }
    return raw as Record<string, DialogueDef>;
  } catch {
    return MOONLIT_CONTENT.dialogues;
  }
}

function buildMapReferences(
  maps: MapFile[],
  metaList: MapMeta[],
  dialogues: Record<string, DialogueDef>,
): MapEditorReferences {
  const content = buildContentReferences({
    ...MOONLIT_CONTENT,
    dialogues,
  });
  const metaById = new Map(metaList.map((meta) => [meta.id, meta]));
  const fileMaps = new Map<string, MapFile>();
  for (const file of maps) {
    fileMaps.set(file.fileName.replace(/\.json$/i, ''), file);
  }
  const mapById = new Map(
    content.maps.map((entry) => [
      entry.id,
      {
        id: entry.id,
        name: metaById.get(entry.id)?.name ?? entry.name,
        spawns: [] as string[],
      },
    ]),
  );
  const flags = new Set(content.flags);
  const sprites = new Set<string>([
    ...content.characters.map((entry) => entry.id),
    ...content.enemies.map((entry) => `enemy:${entry.id}`),
  ]);

  for (const [mapId, file] of fileMaps) {
    const existing = mapById.get(mapId);
    const mapRef = existing ?? {
      id: mapId,
      name: metaById.get(mapId)?.name ?? mapId,
      spawns: [],
    };
    const objects = objectLayer(file.map)?.objects ?? [];
    mapRef.spawns = objects
      .filter((object) => object.type === 'spawn' && object.name)
      .map((object) => object.name)
      .sort();
    mapById.set(mapId, mapRef);
    for (const object of objects) {
      if (object.type === 'npc') {
        const sprite = object.properties?.find((entry) => entry.name === 'sprite')?.value;
        if (typeof sprite === 'string' && sprite) {
          sprites.add(sprite);
        }
      }
    }
  }

  return {
    dialogues: Object.entries(dialogues)
      .map(([id, dialogue]) => ({
        id,
        name: id,
        detail: dialogue.speaker,
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    items: content.items,
    encounters: content.encounters,
    maps: [...mapById.values()].sort((left, right) => left.id.localeCompare(right.id)),
    flags: [...flags].sort(),
    enemies: content.enemies,
    characters: content.characters,
    sprites: [...sprites].sort(),
  };
}

export async function loadEditorBootstrap(): Promise<EditorBootstrap> {
  const [maps, metaList, tilesetMeta, dialogues] = await Promise.all([
    loadMaps(),
    loadMapMetaList(),
    loadTilesetMeta(),
    loadCurrentDialogues(),
  ]);
  return {
    maps,
    metaList,
    tilesetMeta,
    references: buildMapReferences(maps, metaList, dialogues),
  };
}

export interface SaveMapResult {
  fileName: string;
  map: TiledMap;
  meta: MapMeta;
}

/** 保存 Tiled JSON，并同步内容包 maps.json 中的尺寸/安全区/遭遇配置。 */
export async function saveMapToContentPack(
  fileName: unknown,
  rawMap: unknown,
  rawMeta: unknown,
): Promise<SaveMapResult> {
  if (typeof fileName !== 'string' || !FILE_NAME_PATTERN.test(fileName)) {
    throw new Error('文件名只能包含字母、数字、下划线或短横线，并以 .json 结尾');
  }
  const meta = await loadTilesetMeta();
  const map = normalizeMap(rawMap, meta);
  const id = fileName.replace(/\.json$/i, '');
  const mapMeta = parseMetaEntry(rawMeta, id, map.width, map.height);

  await fs.mkdir(MAPS_DIR, { recursive: true });
  await fs.writeFile(path.join(MAPS_DIR, fileName), serializeMap(map), 'utf8');

  const metaList = await loadMapMetaList();
  const index = metaList.findIndex((entry) => entry.id === id);
  if (index >= 0) {
    metaList[index] = mapMeta;
  } else {
    metaList.push(mapMeta);
  }
  await fs.writeFile(
    CONTENT_MAPS_PATH,
    `${JSON.stringify(metaList, null, 2)}\n`,
    'utf8',
  );

  return { fileName, map, meta: mapMeta };
}

export function isValidMapFileName(fileName: string): boolean {
  return FILE_NAME_PATTERN.test(fileName);
}
