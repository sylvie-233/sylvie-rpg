import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import { buildContentReferences } from '@sylvie/rpg-content-tools';
import {
  getFileVersion,
  readVersionedJson,
  VersionConflictError,
  writeFileAtomic,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import type { DialogueDef, MapEncounterWeight, MapMeta } from '@sylvie/types';

import {
  buildSpriteCatalog,
  combineVersions,
  normalizeMap,
  objectLayer,
  serializeMap,
  splitVersions,
  validateMapContent,
} from './map-utils';
import type { RuntimeAtlasInput } from './map-utils';
import type {
  EditorBootstrap,
  EditorVersions,
  MapEditorReferences,
  MapFile,
  MapValidationIssue,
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
const ASSETS_DIR = path.join(REPO_ROOT, 'contents/moonlit/game/assets');
const CHARACTERS_DIR = path.join(ASSETS_DIR, 'characters');
const ENEMIES_DIR = path.join(ASSETS_DIR, 'enemies');
const ATLASES_DIR = path.join(ASSETS_DIR, 'atlases');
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

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

export async function loadTilesetMeta(): Promise<TilesetMeta> {
  let raw: TilesetMeta;
  try {
    raw = JSON.parse(await fs.readFile(TILESET_META_PATH, 'utf8')) as TilesetMeta;
  } catch {
    throw new Error('读取图块元数据 main.json 失败或 JSON 无效');
  }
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

function parseMetaList(raw: unknown): MapMeta[] {
  if (!Array.isArray(raw)) {
    throw new Error('maps.json 必须是地图元数据数组');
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
}

export interface VersionedMapMetaList {
  metaList: MapMeta[];
  version: string;
}

/**
 * 读取 maps.json 与内容版本。
 * JSON 解析失败必须抛出可读错误，避免保存时把无法解析的文件覆盖成空数组。
 */
export async function loadMapMetaListWithVersion(): Promise<VersionedMapMetaList> {
  try {
    const loaded = await readVersionedJson<unknown>(CONTENT_MAPS_PATH);
    return {
      metaList: parseMetaList(loaded.data),
      version: loaded.version,
    };
  } catch (error) {
    if (isNotFound(error)) {
      return { metaList: [], version: 'missing' };
    }
    if (error instanceof SyntaxError) {
      throw new Error(`maps.json 不是有效的 JSON：${error.message}`);
    }
    if (error instanceof Error && error.message === 'maps.json 必须是地图元数据数组') {
      throw error;
    }
    throw error instanceof Error
      ? new Error(`读取 maps.json 失败：${error.message}`)
      : new Error('读取 maps.json 失败');
  }
}

export async function loadMapMetaList(): Promise<MapMeta[]> {
  return (await loadMapMetaListWithVersion()).metaList;
}

export interface VersionedMaps {
  maps: MapFile[];
  versions: Record<string, string>;
}

export async function loadMapsWithVersions(): Promise<VersionedMaps> {
  const meta = await loadTilesetMeta();
  const entries = await fs.readdir(MAPS_DIR, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
  const maps: MapFile[] = [];
  const versions: Record<string, string> = {};
  for (const fileName of files) {
    try {
      const loaded = await readVersionedJson<unknown>(path.join(MAPS_DIR, fileName));
      maps.push({ fileName, map: normalizeMap(loaded.data, meta) });
      versions[fileName] = loaded.version;
    } catch (error) {
      console.warn(`[map-editor] 跳过无法解析的地图 ${fileName}`, error);
    }
  }
  return { maps, versions };
}

export async function loadMaps(): Promise<MapFile[]> {
  return (await loadMapsWithVersions()).maps;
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

async function readDirNames(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name);
  } catch (error) {
    if (isNotFound(error)) {
      return [];
    }
    throw error;
  }
}

function stripExtension(fileName: string): string {
  return fileName.replace(/\.[^.]+$/i, '');
}

async function scanRuntimeAtlases(): Promise<RuntimeAtlasInput[]> {
  const names = await readDirNames(ATLASES_DIR);
  const pngKeys = new Set(
    names
      .filter((name) => /\.png$/i.test(name))
      .map(stripExtension),
  );
  const jsonFiles = names
    .filter((name) => /\.json$/i.test(name))
    .sort((left, right) => left.localeCompare(right));
  const atlases: RuntimeAtlasInput[] = [];
  for (const file of jsonFiles) {
    const key = stripExtension(file);
    // 运行时 ATLAS_ASSETS 要求同名 png 与 json 同时存在
    if (!pngKeys.has(key)) {
      continue;
    }
    try {
      const definition = JSON.parse(
        await fs.readFile(path.join(ATLASES_DIR, file), 'utf8'),
      ) as {
        frames?: Record<string, unknown>;
        animations?: Record<string, unknown>;
      };
      atlases.push({
        key,
        frames: Object.keys(definition.frames ?? {}),
        animations: Object.keys(definition.animations ?? {}),
      });
    } catch (error) {
      console.warn(`[map-editor] 跳过无法解析的图集 ${file}`, error);
    }
  }
  return atlases;
}

async function loadRuntimeSpriteCatalog() {
  const [characterFiles, enemyFiles, atlases] = await Promise.all([
    readDirNames(CHARACTERS_DIR),
    readDirNames(ENEMIES_DIR),
    scanRuntimeAtlases(),
  ]);
  const characterTextures = characterFiles
    .filter((name) => /\.png$/i.test(name))
    .map(stripExtension);
  const enemyTextures = enemyFiles
    .filter((name) => /\.png$/i.test(name))
    .map(stripExtension);
  return buildSpriteCatalog({
    characterTextures,
    enemyTextures,
    atlases,
    characterDefs: Object.values(MOONLIT_CONTENT.characters).map((character) => ({
      sprite: character.sprite,
    })),
    enemyDefs: Object.values(MOONLIT_CONTENT.enemies).map((enemy) => ({
      sprite: enemy.sprite,
    })),
  });
}

async function buildMapReferences(
  maps: MapFile[],
  metaList: MapMeta[],
  dialogues: Record<string, DialogueDef>,
): Promise<MapEditorReferences> {
  const content = buildContentReferences({
    ...MOONLIT_CONTENT,
    dialogues,
  });
  const catalog = await loadRuntimeSpriteCatalog();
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
    miniGames: content.miniGames,
    enemies: content.enemies,
    characters: content.characters,
    sprites: catalog.sprites,
    spriteTextures: catalog.spriteTextures,
    characterTextures: catalog.characterTextures,
    enemyTextures: catalog.enemyTextures,
    atlasKeys: catalog.atlasKeys,
    animations: catalog.animations,
    atlasFrames: catalog.atlasFrames,
  };
}

export async function loadEditorBootstrap(): Promise<EditorBootstrap> {
  const [mapsResult, metaResult, tilesetMeta, dialogues] = await Promise.all([
    loadMapsWithVersions(),
    loadMapMetaListWithVersion(),
    loadTilesetMeta(),
    loadCurrentDialogues(),
  ]);
  const references = await buildMapReferences(
    mapsResult.maps,
    metaResult.metaList,
    dialogues,
  );
  const versions: EditorVersions = {
    metaVersion: metaResult.version,
    mapFiles: mapsResult.versions,
  };
  return {
    maps: mapsResult.maps,
    metaList: metaResult.metaList,
    tilesetMeta,
    references,
    versions,
    dialogues,
  };
}

/** 服务端内容校验失败（error 级问题阻止写盘），路由据此返回 issues。 */
export class MapContentValidationError extends Error {
  readonly issues: MapValidationIssue[];

  constructor(issues: MapValidationIssue[]) {
    const first = issues[0]?.message ?? '存在内容错误';
    super(`地图存在 ${issues.length} 个内容错误，未保存：${first}`);
    this.name = 'MapContentValidationError';
    this.issues = issues;
  }
}

export interface SaveMapOptions {
  /** 来自页面加载的版本指纹（地图文件版本:maps.json 版本），缺省时向后兼容 */
  baseVersion?: string;
}

export interface SaveMapResult {
  fileName: string;
  map: TiledMap;
  meta: MapMeta;
  /** 组合版本指纹：地图文件版本:maps.json 版本 */
  version: string;
  mapVersion: string;
  metaVersion: string;
}

let saveQueue: Promise<unknown> = Promise.resolve();

function enqueueSave<T>(task: () => Promise<T>): Promise<T> {
  const run = saveQueue.catch(() => undefined).then(task);
  saveQueue = run.catch(() => undefined);
  return run;
}

async function saveMapInternal(
  fileName: unknown,
  rawMap: unknown,
  rawMeta: unknown,
  options: SaveMapOptions,
): Promise<SaveMapResult> {
  if (typeof fileName !== 'string' || !FILE_NAME_PATTERN.test(fileName)) {
    throw new Error('文件名只能包含字母、数字、下划线或短横线，并以 .json 结尾');
  }
  const meta = await loadTilesetMeta();
  const map = normalizeMap(rawMap, meta);
  const id = fileName.replace(/\.json$/i, '');
  const mapMeta = parseMetaEntry(rawMeta, id, map.width, map.height);

  // maps.json 解析失败会在此抛出可读错误，后续不会覆盖写盘
  const metaLoaded = await loadMapMetaListWithVersion();
  const nextMetaList = [...metaLoaded.metaList];
  const metaIndex = nextMetaList.findIndex((entry) => entry.id === id);
  if (metaIndex >= 0) {
    nextMetaList[metaIndex] = mapMeta;
  } else {
    nextMetaList.push(mapMeta);
  }

  // 写盘前用服务端资源/引用索引执行完整校验，error 级问题拒绝保存
  const existingMaps = await loadMaps();
  const proposedFile: MapFile = { fileName, map };
  const proposedIndex = existingMaps.findIndex((entry) => entry.fileName === fileName);
  if (proposedIndex >= 0) {
    existingMaps[proposedIndex] = proposedFile;
  } else {
    existingMaps.push(proposedFile);
    existingMaps.sort((left, right) => left.fileName.localeCompare(right.fileName));
  }
  const dialogues = await loadCurrentDialogues();
  const references = await buildMapReferences(existingMaps, nextMetaList, dialogues);
  const issues = validateMapContent(map, references, mapMeta);
  const errors = issues.filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    throw new MapContentValidationError(errors);
  }

  const mapPath = path.join(MAPS_DIR, fileName);
  let expectedMapVersion: string | undefined;
  let expectedMetaVersion: string | undefined;
  if (options.baseVersion !== undefined) {
    const parsed = splitVersions(options.baseVersion);
    if (!parsed) {
      throw new Error('baseVersion 格式无效');
    }
    expectedMapVersion = parsed.mapVersion;
    expectedMetaVersion = parsed.metaVersion;
    const [currentMapVersion, currentMetaVersion] = await Promise.all([
      getFileVersion(mapPath),
      getFileVersion(CONTENT_MAPS_PATH),
    ]);
    if (
      currentMapVersion !== expectedMapVersion ||
      currentMetaVersion !== expectedMetaVersion
    ) {
      throw new VersionConflictError(
        mapPath,
        options.baseVersion,
        combineVersions(currentMapVersion, currentMetaVersion),
      );
    }
  }

  await fs.mkdir(MAPS_DIR, { recursive: true });
  let mapWrite;
  try {
    mapWrite = await writeFileAtomic(
      mapPath,
      serializeMap(map),
      expectedMapVersion !== undefined ? { expectedVersion: expectedMapVersion } : {},
    );
  } catch (error) {
    if (error instanceof VersionConflictError) {
      const [currentMapVersion, currentMetaVersion] = await Promise.all([
        getFileVersion(mapPath),
        getFileVersion(CONTENT_MAPS_PATH),
      ]);
      throw new VersionConflictError(
        mapPath,
        options.baseVersion ?? '',
        combineVersions(currentMapVersion, currentMetaVersion),
      );
    }
    throw error;
  }
  let metaWrite;
  try {
    metaWrite = await writeJsonAtomic(
      CONTENT_MAPS_PATH,
      nextMetaList,
      expectedMetaVersion !== undefined ? { expectedVersion: expectedMetaVersion } : {},
    );
  } catch (error) {
    if (error instanceof VersionConflictError) {
      const [currentMapVersion, currentMetaVersion] = await Promise.all([
        getFileVersion(mapPath),
        getFileVersion(CONTENT_MAPS_PATH),
      ]);
      throw new VersionConflictError(
        mapPath,
        options.baseVersion ?? '',
        combineVersions(currentMapVersion, currentMetaVersion),
      );
    }
    throw error;
  }

  const mapVersion = mapWrite.version;
  const metaVersion = metaWrite.version;
  return {
    fileName,
    map,
    meta: mapMeta,
    version: combineVersions(mapVersion, metaVersion),
    mapVersion,
    metaVersion,
  };
}

/**
 * 保存 Tiled JSON，并同步内容包 maps.json 中的尺寸/安全区/遭遇配置。
 * 使用原子写与可选乐观并发校验（baseVersion）。
 */
export function saveMapToContentPack(
  fileName: unknown,
  rawMap: unknown,
  rawMeta: unknown,
  options: SaveMapOptions = {},
): Promise<SaveMapResult> {
  return enqueueSave(() => saveMapInternal(fileName, rawMap, rawMeta, options));
}

export function isValidMapFileName(fileName: string): boolean {
  return FILE_NAME_PATTERN.test(fileName);
}
