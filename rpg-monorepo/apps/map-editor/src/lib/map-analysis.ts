/**
 * 地图可达性与跨地图连接图谱分析（纯函数，不依赖 DOM / Node.js）。
 *
 * 可达性按运行时 GridWorldController 的碰撞规则建模：
 * - collision 图层中非 0 格不可通行；
 * - NPC 默认阻挡（solid 缺省为 true），仅占其锚点所在格；
 * - 传送区域本身不阻挡移动，玩家踏入区域内任一格即触发传送；
 * - 带 hideFlag 或分时段日程（schedule）的 NPC 属于动态对象：初始按可见/阻挡处理，
 *   并在结果中标记为 dynamic，避免错误暗示它们永久存在或永久阻挡；
 * - 多出生点采用多源 BFS，因此“不可达的出生点”指位于地图外或不可通行格上的出生点。
 */

import type { DialogueDef, MapMeta } from '@sylvie/types';

import type {
  MapEditorReferences,
  MapFile,
  MapValidationIssue,
  TiledMap,
  TiledObject,
  TiledObjectLayer,
  TiledTileLayer,
} from './types';

const FALLBACK_TILE_SIZE = 32;
const ALL_PHASES = ['dawn', 'day', 'dusk', 'night'] as const;
const INTERACTION_TYPES = new Set([
  'npc',
  'chest',
  'sign',
  'savepoint',
  'spring',
  'gather',
  'breakable',
  'waystone',
  'secret',
]);
const INTERACTION_LABELS: Record<string, string> = {
  npc: 'NPC',
  chest: '宝箱',
  sign: '告示牌',
  savepoint: '存档点',
  spring: '回复之泉',
  gather: '采集点',
  breakable: '可破坏物',
  waystone: '传送石',
  secret: '隐藏之处',
};

function propertyValue(object: TiledObject, name: string): unknown {
  return object.properties?.find((entry) => entry.name === name)?.value;
}

function objectString(object: TiledObject, name: string, fallback = ''): string {
  const value = propertyValue(object, name);
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

function objectBoolean(
  object: TiledObject,
  name: string,
  fallback = false,
): boolean {
  const value = propertyValue(object, name);
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value === 'true';
  }
  return fallback;
}

function mapTileSize(map: TiledMap): number {
  return map.tilewidth || FALLBACK_TILE_SIZE;
}

function findObjectLayer(map: TiledMap): TiledObjectLayer | null {
  const named = map.layers.find(
    (layer): layer is TiledObjectLayer =>
      layer.type === 'objectgroup' && layer.name === 'objects',
  );
  if (named) {
    return named;
  }
  return (
    map.layers.find(
      (layer): layer is TiledObjectLayer => layer.type === 'objectgroup',
    ) ?? null
  );
}

function findCollisionLayer(map: TiledMap): TiledTileLayer | null {
  return (
    map.layers.find(
      (layer): layer is TiledTileLayer =>
        layer.type === 'tilelayer' && layer.name === 'collision',
    ) ?? null
  );
}

/** 与运行时 objectTile / transitionTiles 保持一致的对象占据格。 */
function objectTileSpan(
  object: TiledObject,
  size: number,
): { tileX: number; tileY: number; widthTiles: number; heightTiles: number } {
  return {
    tileX: Math.floor(object.x / size),
    tileY: Math.floor(object.y / size),
    widthTiles: Math.max(1, Math.round((object.width || size) / size)),
    heightTiles: Math.max(1, Math.round((object.height || size) / size)),
  };
}

function parseSchedulePhases(value: string): string[] | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === 'always') {
    return null;
  }
  if (normalized === 'day') {
    return [...ALL_PHASES].filter((phase) => phase !== 'night');
  }
  if (normalized === 'night') {
    return ['night'];
  }
  const phases = normalized
    .split(',')
    .map((part) => part.trim())
    .filter((part): part is (typeof ALL_PHASES)[number] =>
      (ALL_PHASES as readonly string[]).includes(part),
    );
  return phases.length > 0 ? [...new Set(phases)] : null;
}

function isDynamicNpc(object: TiledObject): boolean {
  if (object.type !== 'npc') {
    return false;
  }
  if (objectString(object, 'hideFlag').trim()) {
    return true;
  }
  const phases = parseSchedulePhases(objectString(object, 'schedule'));
  return phases !== null && phases.length < ALL_PHASES.length;
}

export interface MapSpawnReachability {
  objectId: number;
  name: string;
  tileX: number;
  tileY: number;
  reachable: boolean;
  reason?: 'out-of-bounds' | 'blocked';
}

export interface MapObjectReachability {
  objectId: number;
  name: string;
  type: string;
  tileX: number;
  tileY: number;
  widthTiles: number;
  heightTiles: number;
  reachable: boolean;
  /** 带 hideFlag 或分时段日程的 NPC：按初始可见/阻挡计算 */
  dynamic: boolean;
}

export interface MapReachabilityResult {
  width: number;
  height: number;
  tileSize: number;
  /** 行优先布尔网格，index = y * width + x */
  reachableGrid: boolean[];
  /** 行优先阻挡网格（碰撞层非 0 格与初始可见的阻挡 NPC） */
  blockedGrid: boolean[];
  /** 可达格的数字索引集合 */
  reachableCells: Set<number>;
  walkableCount: number;
  reachableCount: number;
  hasCollisionLayer: boolean;
  noSpawn: boolean;
  noWalkableCells: boolean;
  spawns: MapSpawnReachability[];
  unreachableSpawns: MapSpawnReachability[];
  interactions: MapObjectReachability[];
  transitions: MapObjectReachability[];
  unreachableInteractions: MapObjectReachability[];
  unreachableTransitions: MapObjectReachability[];
  unreachableObjects: MapObjectReachability[];
  dynamicObjectIds: number[];
}

export function isReachableCell(
  result: MapReachabilityResult,
  x: number,
  y: number,
): boolean {
  if (x < 0 || y < 0 || x >= result.width || y >= result.height) {
    return false;
  }
  return result.reachableGrid[y * result.width + x] === true;
}

/**
 * 从地图所有 spawn 对象出发做多源 BFS，分析可达格与不可达对象。
 *
 * - 出生点位于地图外或不可通行格时记为不可达出生点，不作为 BFS 起点；
 * - 可交互对象（npc/chest/sign/savepoint/spring）只要目标格本身或上下左右任一
 *   相邻格可达即视为可达；
 * - 传送区域要求区域内至少一格可达（运行时只有踏入区域才会触发传送）。
 */
export function analyzeMapReachability(map: TiledMap): MapReachabilityResult {
  const width = Math.max(0, Math.floor(map.width) || 0);
  const height = Math.max(0, Math.floor(map.height) || 0);
  const tileSize = mapTileSize(map);
  const total = width * height;
  const blocked = new Array<boolean>(total).fill(false);
  const collision = findCollisionLayer(map);
  if (collision) {
    for (let index = 0; index < total; index += 1) {
      if ((collision.data[index] ?? 0) > 0) {
        blocked[index] = true;
      }
    }
  }

  const layer = findObjectLayer(map);
  const objects = layer?.objects ?? [];
  const dynamicObjectIds: number[] = [];
  const dynamicIdSet = new Set<number>();
  const inBounds = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height;

  for (const object of objects) {
    if (object.type !== 'npc') {
      continue;
    }
    const dynamic = isDynamicNpc(object);
    if (dynamic) {
      dynamicObjectIds.push(object.id);
      dynamicIdSet.add(object.id);
    }
    const solid = objectBoolean(object, 'solid', true);
    if (!solid) {
      continue;
    }
    const span = objectTileSpan(object, tileSize);
    if (inBounds(span.tileX, span.tileY)) {
      blocked[span.tileY * width + span.tileX] = true;
    }
  }

  const reachable = new Array<boolean>(total).fill(false);
  const queue: number[] = [];
  const spawns: MapSpawnReachability[] = [];

  for (const object of objects) {
    if (object.type !== 'spawn') {
      continue;
    }
    const span = objectTileSpan(object, tileSize);
    const name = object.name || '(未命名)';
    const base = {
      objectId: object.id,
      name,
      tileX: span.tileX,
      tileY: span.tileY,
    };
    if (!inBounds(span.tileX, span.tileY)) {
      spawns.push({ ...base, reachable: false, reason: 'out-of-bounds' });
      continue;
    }
    const index = span.tileY * width + span.tileX;
    if (blocked[index]) {
      spawns.push({ ...base, reachable: false, reason: 'blocked' });
      continue;
    }
    spawns.push({ ...base, reachable: true });
    if (!reachable[index]) {
      reachable[index] = true;
      queue.push(index);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const index = queue[head];
    head += 1;
    if (index === undefined) {
      break;
    }
    const x = index % width;
    const y = Math.floor(index / width);
    const neighbors: [number, number][] = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (!inBounds(nx, ny)) {
        continue;
      }
      const nextIndex = ny * width + nx;
      if (blocked[nextIndex] || reachable[nextIndex]) {
        continue;
      }
      reachable[nextIndex] = true;
      queue.push(nextIndex);
    }
  }

  const isCellReachable = (x: number, y: number): boolean => {
    if (!inBounds(x, y)) {
      return false;
    }
    return reachable[y * width + x] === true;
  };
  const isNearReachable = (x: number, y: number): boolean =>
    isCellReachable(x, y) ||
    isCellReachable(x + 1, y) ||
    isCellReachable(x - 1, y) ||
    isCellReachable(x, y + 1) ||
    isCellReachable(x, y - 1);

  const interactions: MapObjectReachability[] = [];
  const transitions: MapObjectReachability[] = [];
  for (const object of objects) {
    const span = objectTileSpan(object, tileSize);
    if (INTERACTION_TYPES.has(object.type)) {
      interactions.push({
        objectId: object.id,
        name: object.name || '(未命名)',
        type: object.type,
        tileX: span.tileX,
        tileY: span.tileY,
        widthTiles: span.widthTiles,
        heightTiles: span.heightTiles,
        reachable: isNearReachable(span.tileX, span.tileY),
        dynamic: dynamicIdSet.has(object.id),
      });
      continue;
    }
    if (object.type !== 'transition') {
      continue;
    }
    let regionReachable = false;
    for (
      let ty = span.tileY;
      ty < span.tileY + span.heightTiles && !regionReachable;
      ty += 1
    ) {
      for (let tx = span.tileX; tx < span.tileX + span.widthTiles; tx += 1) {
        if (isCellReachable(tx, ty)) {
          regionReachable = true;
          break;
        }
      }
    }
    transitions.push({
      objectId: object.id,
      name: object.name || '(未命名)',
      type: object.type,
      tileX: span.tileX,
      tileY: span.tileY,
      widthTiles: span.widthTiles,
      heightTiles: span.heightTiles,
      reachable: regionReachable,
      dynamic: false,
    });
  }

  const walkableCount = blocked.reduce(
    (count, isBlocked) => count + (isBlocked ? 0 : 1),
    0,
  );
  const reachableCells = new Set<number>(queue);
  const unreachableSpawns = spawns.filter((spawn) => !spawn.reachable);
  const unreachableInteractions = interactions.filter((entry) => !entry.reachable);
  const unreachableTransitions = transitions.filter((entry) => !entry.reachable);

  return {
    width,
    height,
    tileSize,
    reachableGrid: reachable,
    blockedGrid: blocked,
    reachableCells,
    walkableCount,
    reachableCount: reachableCells.size,
    hasCollisionLayer: collision !== null,
    noSpawn: spawns.length === 0,
    noWalkableCells: walkableCount === 0,
    spawns,
    unreachableSpawns,
    interactions,
    transitions,
    unreachableInteractions,
    unreachableTransitions,
    unreachableObjects: [...unreachableInteractions, ...unreachableTransitions],
    dynamicObjectIds,
  };
}

/**
 * 把可达性分析转换为 warning 级校验问题；不会产生 error，因此不会阻止已有地图保存。
 */
export function validateMapReachability(
  map: TiledMap,
  precomputed?: MapReachabilityResult,
): MapValidationIssue[] {
  const result = precomputed ?? analyzeMapReachability(map);
  const issues: MapValidationIssue[] = [];
  if (!result.hasCollisionLayer) {
    issues.push({
      severity: 'warning',
      message: '缺少 collision 碰撞层，可达性按无图块阻挡计算',
    });
  }
  if (result.noSpawn) {
    issues.push({
      severity: 'warning',
      message: '可达性：地图没有出生点（spawn），无法从出生点分析可达格',
    });
  }
  if (result.noWalkableCells) {
    issues.push({
      severity: 'warning',
      message: '可达性：地图没有可行走格（碰撞层或阻挡 NPC 覆盖了全部区域）',
    });
  }
  for (const spawn of result.unreachableSpawns) {
    issues.push({
      severity: 'warning',
      objectId: spawn.objectId,
      objectName: spawn.name,
      message:
        spawn.reason === 'out-of-bounds'
          ? `可达性：出生点位于地图外 (${spawn.tileX}, ${spawn.tileY})`
          : `可达性：出生点位于不可通行格 (${spawn.tileX}, ${spawn.tileY})`,
    });
  }
  for (const object of result.unreachableInteractions) {
    const label = INTERACTION_LABELS[object.type] ?? object.type;
    issues.push({
      severity: 'warning',
      objectId: object.objectId,
      objectName: object.name,
      message: `可达性：${label}目标格及上下左右均不可达 (${object.tileX}, ${object.tileY})${
        object.dynamic ? '（动态对象，按初始可见/阻挡计算）' : ''
      }`,
    });
  }
  for (const object of result.unreachableTransitions) {
    issues.push({
      severity: 'warning',
      objectId: object.objectId,
      objectName: object.name,
      message: `可达性：传送区域 (${object.tileX}, ${object.tileY}) ${object.widthTiles}×${object.heightTiles} 内没有可达格`,
    });
  }
  return issues;
}

/* ------------------------------------------------------------------ */
/* 跨地图连接图谱                                                      */
/* ------------------------------------------------------------------ */

export type MapGraphEdgeKind = 'transition' | 'dialogue-warp';

export type MapGraphBrokenReason =
  | 'empty-target-map'
  | 'missing-target-map'
  | 'empty-target-spawn'
  | 'missing-target-spawn';

export interface MapGraphEdge {
  id: string;
  kind: MapGraphEdgeKind;
  /** 主要来源地图；外部对话 warp 为 null */
  sourceMapId: string | null;
  /** transition 为 [来源地图]；对话 warp 为绑定该对话 NPC 所在的地图列表 */
  sourceMapIds: string[];
  sourceLabel: string;
  targetMapId: string;
  targetSpawnId: string;
  targetMapName?: string;
  requiresFlag?: string;
  /** 提供 references 时判断条件旗帜是否已在内容包出现 */
  flagKnown?: boolean;
  tileX?: number;
  tileY?: number;
  widthTiles?: number;
  heightTiles?: number;
  objectId?: number;
  objectName?: string;
  dialogueId?: string;
  dialogueSpeaker?: string;
  nodeId?: string;
  choiceIndex?: number;
  effectIndex?: number;
  targetMapExists: boolean;
  targetSpawnExists: boolean;
  valid: boolean;
  brokenReason?: MapGraphBrokenReason;
  /** 对话 warp 未绑定到任何地图 NPC 时为外部入边 */
  external: boolean;
  duplicate: boolean;
  issues: string[];
}

export interface MapGraphNode {
  mapId: string;
  fileName: string;
  name: string;
  initial: boolean;
  spawnNames: string[];
  outgoing: MapGraphEdge[];
  incoming: MapGraphEdge[];
  brokenOutgoing: MapGraphEdge[];
  brokenIncoming: MapGraphEdge[];
  /** 无任何入边与出边（含自环/断链边） */
  orphan: boolean;
}

export interface MapGraphDuplicateGroup {
  key: string;
  kind: MapGraphEdgeKind;
  sourceMapIds: string[];
  targetMapId: string;
  targetSpawnId: string;
  edgeIds: string[];
  label: string;
}

export interface MapGraphIssue {
  severity: 'error' | 'warning';
  code: 'broken-edge' | 'orphan-map' | 'duplicate-connection';
  mapId?: string;
  edgeId?: string;
  edgeIds?: string[];
  message: string;
}

export interface MapGraphStats {
  mapCount: number;
  edgeCount: number;
  transitionEdgeCount: number;
  dialogueWarpCount: number;
  brokenEdgeCount: number;
  orphanMapCount: number;
  orphanMapIds: string[];
  duplicateGroupCount: number;
  externalDialogueWarpCount: number;
}

export interface MapGraph {
  nodes: MapGraphNode[];
  edges: MapGraphEdge[];
  brokenEdges: MapGraphEdge[];
  duplicateGroups: MapGraphDuplicateGroup[];
  issues: MapGraphIssue[];
  stats: MapGraphStats;
  initialMapId: string;
}

export interface BuildMapGraphOptions {
  /** dialogues.json / 内容包对话定义，用于提取 warp 效果 */
  dialogues?: Record<string, DialogueDef>;
  /** 可选引用索引，用于判断 requiresFlag 是否已声明 */
  references?: MapEditorReferences;
  /** 初始地图 ID，默认 village；初始地图不会产生孤儿警告 */
  initialMapId?: string;
}

function stripJsonExtension(fileName: string): string {
  return fileName.replace(/\.json$/i, '');
}

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

interface EdgeTargetInfo {
  targetMapExists: boolean;
  targetSpawnExists: boolean;
  valid: boolean;
  brokenReason?: MapGraphBrokenReason;
  targetMapName?: string;
}

function resolveEdgeTarget(
  targetMapId: string,
  targetSpawnId: string,
  mapIds: Set<string>,
  spawnsByMap: Map<string, string[]>,
  metaById: Map<string, MapMeta>,
): EdgeTargetInfo {
  const targetMapExists = targetMapId !== '' && mapIds.has(targetMapId);
  const targetSpawnExists =
    targetMapExists &&
    targetSpawnId !== '' &&
    (spawnsByMap.get(targetMapId) ?? []).includes(targetSpawnId);
  const targetMapName = targetMapExists
    ? (metaById.get(targetMapId)?.name ?? targetMapId)
    : undefined;
  let brokenReason: MapGraphBrokenReason | undefined;
  if (targetMapId === '') {
    brokenReason = 'empty-target-map';
  } else if (!targetMapExists) {
    brokenReason = 'missing-target-map';
  } else if (targetSpawnId === '') {
    brokenReason = 'empty-target-spawn';
  } else if (!targetSpawnExists) {
    brokenReason = 'missing-target-spawn';
  }
  return {
    targetMapExists,
    targetSpawnExists,
    valid: brokenReason === undefined,
    ...(brokenReason ? { brokenReason } : {}),
    ...(targetMapName ? { targetMapName } : {}),
  };
}

function brokenReasonText(
  edge: Pick<MapGraphEdge, 'targetMapId' | 'targetSpawnId' | 'brokenReason'>,
): string {
  switch (edge.brokenReason) {
    case 'empty-target-map':
      return '未设置目标地图';
    case 'missing-target-map':
      return `目标地图不存在：${edge.targetMapId || '(空)'}`;
    case 'empty-target-spawn':
      return '未设置目标出生点';
    case 'missing-target-spawn':
      return `目标地图 ${edge.targetMapId} 没有出生点：${edge.targetSpawnId || '(空)'}`;
    default:
      return '目标无效';
  }
}

/**
 * 汇总每张地图的 transition 对象与对话中的 warp 效果，构建跨地图连接图谱。
 *
 * - transition 构成来源地图 → 目标地图的有向边；
 * - 对话 warp 作为目标地图的入边；如果该对话被某张地图上的 NPC 引用，则同时
 *   作为这些来源地图的出边；否则标记为 external（外部入边）；
 * - 目标地图或出生点不存在时边为断链（valid=false），并产生 error 级图谱问题；
 * - 无入边且无出边的非初始地图记为孤儿地图（warning）；
 * - 同一来源地图到同一目标地图/出生点存在多个 transition，或同一对话节点/选项
 *   重复 warp 到同一目标时记为重复连接（warning）。
 */
export function buildMapGraph(
  maps: MapFile[],
  metaList: MapMeta[],
  options: BuildMapGraphOptions = {},
): MapGraph {
  const initialMapId = options.initialMapId ?? 'village';
  const metaById = new Map(metaList.map((entry) => [entry.id, entry]));
  const fileById = new Map<string, MapFile>();
  for (const file of maps) {
    fileById.set(stripJsonExtension(file.fileName), file);
  }
  const sortedMapIds = [...fileById.keys()].sort((left, right) =>
    left.localeCompare(right),
  );
  const mapIdSet = new Set(sortedMapIds);
  const spawnsByMap = new Map<string, string[]>();
  const dialogueSources = new Map<string, Set<string>>();
  const nodeById = new Map<string, MapGraphNode>();

  for (const mapId of sortedMapIds) {
    const file = fileById.get(mapId);
    if (!file) {
      continue;
    }
    const objects = findObjectLayer(file.map)?.objects ?? [];
    const spawns = uniqueSorted(
      objects
        .filter((object) => object.type === 'spawn' && object.name.trim())
        .map((object) => object.name),
    );
    spawnsByMap.set(mapId, spawns);
    for (const object of objects) {
      if (object.type !== 'npc') {
        continue;
      }
      const dialogueId = objectString(object, 'dialogue');
      if (!dialogueId) {
        continue;
      }
      const sources = dialogueSources.get(dialogueId) ?? new Set<string>();
      sources.add(mapId);
      dialogueSources.set(dialogueId, sources);
    }
    nodeById.set(mapId, {
      mapId,
      fileName: file.fileName,
      name: metaById.get(mapId)?.name ?? mapId,
      initial: mapId === initialMapId,
      spawnNames: spawns,
      outgoing: [],
      incoming: [],
      brokenOutgoing: [],
      brokenIncoming: [],
      orphan: false,
    });
  }

  const flagSet = options.references ? new Set(options.references.flags) : null;
  const edges: MapGraphEdge[] = [];

  // 1. transition 对象 → 地图间有向边
  for (const mapId of sortedMapIds) {
    const file = fileById.get(mapId);
    if (!file) {
      continue;
    }
    const map = file.map;
    const size = mapTileSize(map);
    const objects = findObjectLayer(map)?.objects ?? [];
    objects.forEach((object, objectIndex) => {
      if (object.type !== 'transition') {
        return;
      }
      const targetMapId = objectString(object, 'targetMap');
      const targetSpawnId = objectString(object, 'targetSpawn');
      const span = objectTileSpan(object, size);
      const target = resolveEdgeTarget(
        targetMapId,
        targetSpawnId,
        mapIdSet,
        spawnsByMap,
        metaById,
      );
      const requiresFlag = objectString(object, 'requiresFlag') || undefined;
      const objectName = object.name;
      const edge: MapGraphEdge = {
        id: `transition:${mapId}:${objectIndex}:${object.id}:${objectName}`,
        kind: 'transition',
        sourceMapId: mapId,
        sourceMapIds: [mapId],
        sourceLabel: objectName.trim() || `(未命名 #${object.id})`,
        targetMapId,
        targetSpawnId,
        ...target,
        ...(requiresFlag
          ? {
              requiresFlag,
              ...(flagSet ? { flagKnown: flagSet.has(requiresFlag) } : {}),
            }
          : {}),
        tileX: span.tileX,
        tileY: span.tileY,
        widthTiles: span.widthTiles,
        heightTiles: span.heightTiles,
        objectId: object.id,
        objectName,
        external: false,
        duplicate: false,
        issues: [],
      };
      if (!edge.valid) {
        edge.issues.push(brokenReasonText(edge));
      }
      edges.push(edge);
    });
  }

  // 2. 对话 warp 效果 → 目标地图入边，并在对话被 NPC 使用时补充来源地图出边
  const dialogues = options.dialogues ?? {};
  for (const dialogueId of Object.keys(dialogues).sort((left, right) =>
    left.localeCompare(right),
  )) {
    const dialogue = dialogues[dialogueId];
    if (!dialogue) {
      continue;
    }
    const sourceMaps = uniqueSorted(dialogueSources.get(dialogueId) ?? []);
    const nodeIds = Object.keys(dialogue.nodes).sort((left, right) =>
      left.localeCompare(right),
    );
    for (const nodeId of nodeIds) {
      const node = dialogue.nodes[nodeId];
      if (!node) {
        continue;
      }
      const addWarp = (
        effect: { type: string; mapId?: string; spawn?: string },
        effectIndex: number,
        choiceIndex?: number,
      ): void => {
        if (effect.type !== 'warp') {
          return;
        }
        const targetMapId = typeof effect.mapId === 'string' ? effect.mapId : '';
        const targetSpawnId = typeof effect.spawn === 'string' ? effect.spawn : '';
        const target = resolveEdgeTarget(
          targetMapId,
          targetSpawnId,
          mapIdSet,
          spawnsByMap,
          metaById,
        );
        const speaker = node.speaker ?? dialogue.speaker;
        const choiceSuffix =
          choiceIndex === undefined ? '' : ` / 选项 ${choiceIndex + 1}`;
        const edge: MapGraphEdge = {
          id: `dialogue:${dialogueId}:${nodeId}:${choiceIndex ?? 'node'}:${effectIndex}:${targetMapId}:${targetSpawnId}`,
          kind: 'dialogue-warp',
          sourceMapId: sourceMaps[0] ?? null,
          sourceMapIds: sourceMaps,
          sourceLabel: `对话 ${dialogueId} / ${nodeId}${choiceSuffix}`,
          targetMapId,
          targetSpawnId,
          ...target,
          dialogueId,
          ...(speaker ? { dialogueSpeaker: speaker } : {}),
          nodeId,
          ...(choiceIndex !== undefined ? { choiceIndex } : {}),
          effectIndex,
          external: sourceMaps.length === 0,
          duplicate: false,
          issues: [],
        };
        if (!edge.valid) {
          edge.issues.push(brokenReasonText(edge));
        }
        edges.push(edge);
      };

      (node.effects ?? []).forEach((effect, effectIndex) => {
        addWarp(effect, effectIndex);
      });
      (node.choices ?? []).forEach((choice, choiceIndex) => {
        (choice.effects ?? []).forEach((effect, effectIndex) => {
          addWarp(effect, effectIndex, choiceIndex);
        });
      });
    }
  }

  // 3. 挂接到节点
  for (const edge of edges) {
    if (edge.kind === 'transition') {
      if (edge.sourceMapId) {
        nodeById.get(edge.sourceMapId)?.outgoing.push(edge);
      }
    } else {
      for (const sourceMapId of edge.sourceMapIds) {
        nodeById.get(sourceMapId)?.outgoing.push(edge);
      }
    }
    if (edge.targetMapExists) {
      nodeById.get(edge.targetMapId)?.incoming.push(edge);
    }
  }

  // 4. 重复连接检测
  const duplicateGroups: MapGraphDuplicateGroup[] = [];
  const groupEdges = (keyOf: (edge: MapGraphEdge) => string | null): void => {
    const groups = new Map<string, MapGraphEdge[]>();
    for (const edge of edges) {
      const key = keyOf(edge);
      if (key === null) {
        continue;
      }
      const list = groups.get(key) ?? [];
      list.push(edge);
      groups.set(key, list);
    }
    for (const [key, list] of groups) {
      if (list.length < 2) {
        continue;
      }
      const first = list[0];
      if (!first) {
        continue;
      }
      for (const edge of list) {
        edge.duplicate = true;
      }
      const sourceMapIds = uniqueSorted(
        list.flatMap((edge) => edge.sourceMapIds),
      );
      const targetMapName =
        metaById.get(first.targetMapId)?.name ?? first.targetMapId;
      const label =
        first.kind === 'transition'
          ? `${nodeById.get(first.sourceMapId ?? '')?.name ?? first.sourceMapId ?? '(未知地图)'} → ${targetMapName || '(未设置)'}/${first.targetSpawnId || '(未设置)'}`
          : `对话 ${first.dialogueId ?? '(未知)'} #${first.nodeId ?? '(未知)'} → ${targetMapName || '(未设置)'}/${first.targetSpawnId || '(未设置)'}`;
      duplicateGroups.push({
        key,
        kind: first.kind,
        sourceMapIds,
        targetMapId: first.targetMapId,
        targetSpawnId: first.targetSpawnId,
        edgeIds: list.map((edge) => edge.id),
        label,
      });
    }
  };
  groupEdges((edge) =>
    edge.kind === 'transition'
      ? `transition:${edge.sourceMapId ?? ''}->${edge.targetMapId}/${edge.targetSpawnId}`
      : null,
  );
  groupEdges((edge) =>
    edge.kind === 'dialogue-warp'
      ? `dialogue:${edge.dialogueId ?? ''}:${edge.nodeId ?? ''}:${edge.choiceIndex ?? 'node'}->${edge.targetMapId}/${edge.targetSpawnId}`
      : null,
  );

  // 5. 节点状态与问题汇总
  const nodes = [...nodeById.values()];
  for (const node of nodes) {
    node.brokenOutgoing = node.outgoing.filter((edge) => !edge.valid);
    node.brokenIncoming = node.incoming.filter((edge) => !edge.valid);
    node.orphan = node.outgoing.length === 0 && node.incoming.length === 0;
  }

  const issues: MapGraphIssue[] = [];
  const brokenEdges = edges.filter((edge) => !edge.valid);
  for (const edge of brokenEdges) {
    const sourceName =
      edge.kind === 'transition'
        ? `地图 ${nodeById.get(edge.sourceMapId ?? '')?.name ?? edge.sourceMapId ?? '(未知)'} 的传送对象 ${edge.sourceLabel}`
        : `对话 ${edge.dialogueId ?? '(未知)'} / ${edge.nodeId ?? '(未知)'}${
            edge.choiceIndex === undefined ? '' : ` / 选项 ${edge.choiceIndex + 1}`
          } 的 warp`;
    issues.push({
      severity: 'error',
      code: 'broken-edge',
      ...(edge.sourceMapId ? { mapId: edge.sourceMapId } : {}),
      edgeId: edge.id,
      message: `断链：${sourceName} → ${edge.targetMapId || '(未设置)'}/${edge.targetSpawnId || '(未设置)'}（${brokenReasonText(edge)}）`,
    });
  }
  for (const group of duplicateGroups) {
    issues.push({
      severity: 'warning',
      code: 'duplicate-connection',
      edgeIds: group.edgeIds,
      message:
        group.kind === 'transition'
          ? `重复连接：${group.label}（${group.edgeIds.length} 个传送对象指向同一目标）`
          : `重复连接：${group.label}（${group.edgeIds.length} 处 warp 指向同一目标）`,
    });
  }
  const orphanMapIds: string[] = [];
  for (const node of nodes) {
    if (!node.orphan || node.initial) {
      continue;
    }
    orphanMapIds.push(node.mapId);
    issues.push({
      severity: 'warning',
      code: 'orphan-map',
      mapId: node.mapId,
      message: `孤儿地图：${node.name}（${node.mapId}）没有入边也没有出边`,
    });
  }

  return {
    nodes,
    edges,
    brokenEdges,
    duplicateGroups,
    issues,
    initialMapId,
    stats: {
      mapCount: nodes.length,
      edgeCount: edges.length,
      transitionEdgeCount: edges.filter((edge) => edge.kind === 'transition')
        .length,
      dialogueWarpCount: edges.filter((edge) => edge.kind === 'dialogue-warp')
        .length,
      brokenEdgeCount: brokenEdges.length,
      orphanMapCount: orphanMapIds.length,
      orphanMapIds,
      duplicateGroupCount: duplicateGroups.length,
      externalDialogueWarpCount: edges.filter(
        (edge) => edge.kind === 'dialogue-warp' && edge.external,
      ).length,
    },
  };
}
