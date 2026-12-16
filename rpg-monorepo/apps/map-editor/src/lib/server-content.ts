import fs from 'node:fs/promises';
import path from 'node:path';

import { buildContentReferences } from '@sylvie/rpg-content-tools';
import {
  getFileVersion,
  readVersionedJson,
  VersionConflictError,
  writeFileAtomic,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import {
  loadEditorContent,
  projectDataFile,
  resolveEditorProject,
} from '@sylvie/rpg-content-tools/editor-project';
import type { EditorProject } from '@sylvie/rpg-content-tools/editor-project';
import type {
  DialogueDef,
  MapEncounterWeight,
  MapMeta,
  RpgContentPack,
} from '@sylvie/types';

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

// 内容工具直接读写当前项目的内容包素材，不复制第二份地图数据。
// MAPS_DIR 保留给旧调用方/测试使用；内部读写始终按项目动态解析路径。
const DEFAULT_PROJECT = resolveEditorProject();
export const MAPS_DIR = DEFAULT_PROJECT.mapsDir;

/** 供脚手架项目（尚无 tileset 素材）使用的占位图块元数据 */
function fallbackTilesetMeta(): TilesetMeta {
  return {
    name: 'main',
    image: 'main.png',
    tileWidth: 32,
    tileHeight: 32,
    columns: 1,
    tileCount: 1,
    tiles: [{ index: 0, name: '空地', solid: false }],
  };
}

function charactersDir(project: EditorProject): string {
  return path.join(project.gameAssetsDir, 'characters');
}

function enemiesDir(project: EditorProject): string {
  return path.join(project.gameAssetsDir, 'enemies');
}

function atlasesDir(project: EditorProject): string {
  return path.join(project.gameAssetsDir, 'atlases');
}

function tilesetMetaPath(project: EditorProject): string {
  return path.join(project.gameAssetsDir, 'tilesets', 'main.json');
}

function tilesetImagePath(project: EditorProject): string {
  return path.join(project.gameAssetsDir, 'tilesets', 'main.png');
}

function contentMapsPath(project: EditorProject): string {
  return projectDataFile(project, 'maps.json');
}

const FILE_NAME_PATTERN = /^[A-Za-z0-9_-]+\.json$/;

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

export async function loadTilesetMeta(
  project: EditorProject = resolveEditorProject(),
): Promise<TilesetMeta> {
  let raw: TilesetMeta;
  try {
    raw = JSON.parse(await fs.readFile(tilesetMetaPath(project), 'utf8')) as TilesetMeta;
  } catch (error) {
    // 新脚手架项目还没有生成 tileset 素材时，提供最小可用的占位元数据。
    if (isNotFound(error)) {
      return fallbackTilesetMeta();
    }
    throw new Error('读取图块元数据 main.json 失败或 JSON 无效');
  }
  if (!Array.isArray(raw.tiles) || !raw.tileCount) {
    throw new Error('图块元数据 main.json 格式无效');
  }
  return raw;
}

export async function readTilesetImage(
  project: EditorProject = resolveEditorProject(),
): Promise<Uint8Array> {
  return new Uint8Array(await fs.readFile(tilesetImagePath(project)));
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
  let world: MapMeta['world'];
  if (record.world && typeof record.world === 'object' && !Array.isArray(record.world)) {
    const rawWorld = record.world as Record<string, unknown>;
    const x = Number(rawWorld.x);
    const y = Number(rawWorld.y);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      world = {
        x,
        y,
        ...(typeof rawWorld.region === 'string' && rawWorld.region.trim()
          ? { region: rawWorld.region.trim() }
          : {}),
        ...(typeof rawWorld.icon === 'string' && rawWorld.icon.trim()
          ? { icon: rawWorld.icon.trim() }
          : {}),
        ...(rawWorld.hidden === true ? { hidden: true } : {}),
      };
    }
  }
  let fastTravel: MapMeta['fastTravel'];
  if (
    record.fastTravel &&
    typeof record.fastTravel === 'object' &&
    !Array.isArray(record.fastTravel)
  ) {
    const rawTravel = record.fastTravel as Record<string, unknown>;
    const travelName =
      typeof rawTravel.name === 'string' ? rawTravel.name.trim() : '';
    const spawn = typeof rawTravel.spawn === 'string' ? rawTravel.spawn.trim() : '';
    if (travelName && spawn) {
      fastTravel = {
        name: travelName,
        spawn,
        ...(typeof rawTravel.requiresFlag === 'string' && rawTravel.requiresFlag.trim()
          ? { requiresFlag: rawTravel.requiresFlag.trim() }
          : {}),
      };
    }
  }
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
    ...(world ? { world } : {}),
    ...(fastTravel ? { fastTravel } : {}),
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
export async function loadMapMetaListWithVersion(
  project: EditorProject = resolveEditorProject(),
): Promise<VersionedMapMetaList> {
  try {
    const loaded = await readVersionedJson<unknown>(contentMapsPath(project));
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

export async function loadMapMetaList(
  project: EditorProject = resolveEditorProject(),
): Promise<MapMeta[]> {
  return (await loadMapMetaListWithVersion(project)).metaList;
}

export interface VersionedMaps {
  maps: MapFile[];
  versions: Record<string, string>;
}

export async function loadMapsWithVersions(
  project: EditorProject = resolveEditorProject(),
): Promise<VersionedMaps> {
  const meta = await loadTilesetMeta(project);
  let entries;
  try {
    entries = await fs.readdir(project.mapsDir, { withFileTypes: true });
  } catch (error) {
    if (isNotFound(error)) {
      return { maps: [], versions: {} };
    }
    throw error;
  }
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
  const maps: MapFile[] = [];
  const versions: Record<string, string> = {};
  for (const fileName of files) {
    try {
      const loaded = await readVersionedJson<unknown>(path.join(project.mapsDir, fileName));
      maps.push({ fileName, map: normalizeMap(loaded.data, meta) });
      versions[fileName] = loaded.version;
    } catch (error) {
      console.warn(`[map-editor] 跳过无法解析的地图 ${fileName}`, error);
    }
  }
  return { maps, versions };
}

export async function loadMaps(
  project: EditorProject = resolveEditorProject(),
): Promise<MapFile[]> {
  return (await loadMapsWithVersions(project)).maps;
}

/** 通过统一内容加载器读取当前项目内容（TS 基础包 + data/*.json 覆盖）。 */
async function loadProjectContent(project: EditorProject): Promise<RpgContentPack> {
  const loaded = await loadEditorContent(project);
  for (const warning of loaded.warnings) {
    console.warn(`[map-editor] ${warning}`);
  }
  return loaded.content;
}

export async function loadCurrentDialogues(
  project: EditorProject = resolveEditorProject(),
): Promise<Record<string, DialogueDef>> {
  const content = await loadProjectContent(project);
  return content.dialogues;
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

async function scanRuntimeAtlases(project: EditorProject): Promise<RuntimeAtlasInput[]> {
  const dir = atlasesDir(project);
  const names = await readDirNames(dir);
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
        await fs.readFile(path.join(dir, file), 'utf8'),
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

async function loadRuntimeSpriteCatalog(
  project: EditorProject,
  content: RpgContentPack,
) {
  const [characterFiles, enemyFiles, atlases] = await Promise.all([
    readDirNames(charactersDir(project)),
    readDirNames(enemiesDir(project)),
    scanRuntimeAtlases(project),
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
    characterDefs: Object.values(content.characters ?? {}).map((character) => ({
      sprite: character.sprite,
    })),
    enemyDefs: Object.values(content.enemies ?? {}).map((enemy) => ({
      sprite: enemy.sprite,
    })),
  });
}

async function buildMapReferences(
  project: EditorProject,
  maps: MapFile[],
  metaList: MapMeta[],
  pack: RpgContentPack,
): Promise<MapEditorReferences> {
  const dialogues = pack.dialogues;
  const content = buildContentReferences(pack);
  const catalog = await loadRuntimeSpriteCatalog(project, pack);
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
    weathers: Object.entries(pack.rules.weather?.weathers ?? {}).map(([id, def]) => ({
      id,
      name: def.name ?? id,
    })),
    cutscenes: Object.entries(pack.cutscenes ?? {}).map(([id, def]) => ({
      id,
      name: def.title ?? id,
    })),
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

export async function loadEditorBootstrap(
  project: EditorProject = resolveEditorProject(),
): Promise<EditorBootstrap> {
  const [mapsResult, metaResult, tilesetMeta, pack] = await Promise.all([
    loadMapsWithVersions(project),
    loadMapMetaListWithVersion(project),
    loadTilesetMeta(project),
    loadProjectContent(project),
  ]);
  const references = await buildMapReferences(
    project,
    mapsResult.maps,
    metaResult.metaList,
    pack,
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
    dialogues: pack.dialogues,
    projectGame: project.game,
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
  /** 显式指定目标项目（测试或批处理使用）；缺省按 SYLVIE_GAME / 默认项目解析 */
  project?: EditorProject;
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
  project: EditorProject,
): Promise<SaveMapResult> {
  if (typeof fileName !== 'string' || !FILE_NAME_PATTERN.test(fileName)) {
    throw new Error('文件名只能包含字母、数字、下划线或短横线，并以 .json 结尾');
  }
  const meta = await loadTilesetMeta(project);
  const map = normalizeMap(rawMap, meta);
  const id = fileName.replace(/\.json$/i, '');
  const mapMeta = parseMetaEntry(rawMeta, id, map.width, map.height);

  // maps.json 解析失败会在此抛出可读错误，后续不会覆盖写盘
  const metaLoaded = await loadMapMetaListWithVersion(project);
  const mapsJsonPath = contentMapsPath(project);
  const nextMetaList = [...metaLoaded.metaList];
  const metaIndex = nextMetaList.findIndex((entry) => entry.id === id);
  if (metaIndex >= 0) {
    nextMetaList[metaIndex] = mapMeta;
  } else {
    nextMetaList.push(mapMeta);
  }

  // 写盘前用服务端资源/引用索引执行完整校验，error 级问题拒绝保存
  const existingMaps = await loadMaps(project);
  const proposedFile: MapFile = { fileName, map };
  const proposedIndex = existingMaps.findIndex((entry) => entry.fileName === fileName);
  if (proposedIndex >= 0) {
    existingMaps[proposedIndex] = proposedFile;
  } else {
    existingMaps.push(proposedFile);
    existingMaps.sort((left, right) => left.fileName.localeCompare(right.fileName));
  }
  const pack = await loadProjectContent(project);
  const references = await buildMapReferences(project, existingMaps, nextMetaList, pack);
  const issues = validateMapContent(map, references, mapMeta);
  const errors = issues.filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    throw new MapContentValidationError(errors);
  }

  const mapPath = path.join(project.mapsDir, fileName);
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
      getFileVersion(mapsJsonPath),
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

  await fs.mkdir(project.mapsDir, { recursive: true });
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
        getFileVersion(mapsJsonPath),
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
      mapsJsonPath,
      nextMetaList,
      expectedMetaVersion !== undefined ? { expectedVersion: expectedMetaVersion } : {},
    );
  } catch (error) {
    if (error instanceof VersionConflictError) {
      const [currentMapVersion, currentMetaVersion] = await Promise.all([
        getFileVersion(mapPath),
        getFileVersion(mapsJsonPath),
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
  return enqueueSave(() => {
    const project = options.project ?? resolveEditorProject();
    return saveMapInternal(fileName, rawMap, rawMeta, options, project);
  });
}

export function isValidMapFileName(fileName: string): boolean {
  return FILE_NAME_PATTERN.test(fileName);
}
