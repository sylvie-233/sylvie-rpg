import { isValidActiveHours, isValidPatrolRoute } from '@sylvie/rpg-world';

import {
  analyzeMapReachability,
  validateMapReachability,
} from './map-analysis';
import type { MapReachabilityResult } from './map-analysis';
import type {
  MapMeta,
  ObjectFieldDef,
  ObjectTypeDef,
  TiledLayer,
  TiledMap,
  TiledObject,
  TiledObjectLayer,
  TiledProperty,
  TiledPropertyValue,
  TiledTileLayer,
  MapEditorReferences,
  MapValidationIssue,
  TiledTileset,
  TileClipboard,
  TileRect,
  TilesetMeta,
  ToolDef,
} from './types';

export {
  analyzeMapReachability,
  buildMapGraph,
  isReachableCell,
  validateMapReachability,
} from './map-analysis';
export type {
  BuildMapGraphOptions,
  MapGraph,
  MapGraphBrokenReason,
  MapGraphDuplicateGroup,
  MapGraphEdge,
  MapGraphEdgeKind,
  MapGraphIssue,
  MapGraphNode,
  MapGraphStats,
  MapObjectReachability,
  MapReachabilityResult,
  MapSpawnReachability,
} from './map-analysis';

export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 6;
export const HISTORY_LIMIT = 60;

export const TOOL_DEFS: ToolDef[] = [
  { id: 'brush', label: '笔刷', shortcut: 'B', hint: '拖动绘制当前图块' },
  { id: 'eraser', label: '橡皮', shortcut: 'E', hint: '清空当前图层的图块' },
  { id: 'rect', label: '矩形', shortcut: 'R', hint: '拖出矩形区域批量填充' },
  { id: 'fill', label: '填充', shortcut: 'G', hint: '洪水填充相同图块区域' },
  { id: 'picker', label: '吸取', shortcut: 'I', hint: '从地图拾取图块' },
  { id: 'collision', label: '碰撞', shortcut: 'C', hint: '直接涂抹碰撞层' },
  {
    id: 'tile-select',
    label: '选区',
    shortcut: 'M',
    hint: '拖动选择当前图块层区域，可复制/剪切/粘贴',
  },
  { id: 'select', label: '选择', shortcut: 'V', hint: '选择并拖动对象' },
  { id: 'object', label: '对象', shortcut: 'O', hint: '点击放置所选对象' },
];

const NPC_SCHEDULE_PHASES = ['dawn', 'day', 'dusk', 'night'] as const;
type NpcSchedulePhase = (typeof NPC_SCHEDULE_PHASES)[number];
const NPC_PHASE_LABELS: Record<NpcSchedulePhase, string> = {
  dawn: '黎明',
  day: '白天',
  dusk: '黄昏',
  night: '夜晚',
};

function scheduleOptionLabel(phases: NpcSchedulePhase[]): string {
  return phases.map((phase) => NPC_PHASE_LABELS[phase]).join('+');
}

function npcScheduleOptions(): { value: string; label: string }[] {
  const combos: NpcSchedulePhase[][] = [
    ['day'],
    ['night'],
    ['dawn'],
    ['dusk'],
    ['dawn', 'day'],
    ['day', 'dusk'],
    ['dawn', 'day', 'dusk'],
    ['dawn', 'night'],
    ['dusk', 'night'],
    ['day', 'night'],
    ['dawn', 'dusk'],
    ['dawn', 'day', 'night'],
    ['dawn', 'dusk', 'night'],
    ['day', 'dusk', 'night'],
    ['dawn', 'day', 'dusk', 'night'],
  ];
  return [
    { value: 'always', label: '始终出现' },
    ...combos.map((phases) => ({
      value: phases.join(','),
      label: `${scheduleOptionLabel(phases)}（${phases.join(',')}）`,
    })),
  ];
}

/**
 * 与 rpg-world 的 parseNpcSchedule 保持一致的可接受值判定：
 * 空值 / always / day / night / dawn / dusk 以及逗号分隔的 dawn|day|dusk|night 组合。
 */
export function isValidNpcSchedule(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === 'always') {
    return true;
  }
  const parts = normalized.split(',').map((part) => part.trim());
  if (parts.some((part) => !part)) {
    return false;
  }
  return parts.every((part) =>
    (NPC_SCHEDULE_PHASES as readonly string[]).includes(part),
  );
}

const NPC_FIELDS: ObjectFieldDef[] = [
  { key: 'name', label: '显示名', kind: 'text', placeholder: '村民' },
  { key: 'dialogue', label: '对话 ID', kind: 'text', placeholder: 'guard' },
  {
    key: 'sprite',
    label: '贴图',
    kind: 'text',
    placeholder: 'villager / enemy:slime / star-seer-atlas',
  },
  { key: 'solid', label: '阻挡玩家', kind: 'bool' },
  { key: 'hideFlag', label: '隐藏旗帜', kind: 'text', placeholder: '可选' },
  {
    key: 'schedule',
    label: '出现时段',
    kind: 'select',
    options: npcScheduleOptions(),
  },
  {
    key: 'activeHours',
    label: '营业/出现时间',
    kind: 'text',
    placeholder: '08:00-20:00（留空全天）',
  },
  {
    key: 'requiresWeather',
    label: '限定天气',
    kind: 'text',
    placeholder: 'rain,fog（留空不限）',
  },
  {
    key: 'revealFlag',
    label: '显现旗帜',
    kind: 'text',
    placeholder: '旗帜为 true 后才出现；可选',
  },
  {
    key: 'patrol',
    label: '巡逻路点',
    kind: 'text',
    placeholder: '10,12;18,12;18,18',
  },
  {
    key: 'wanderRadius',
    label: '游荡半径（格）',
    kind: 'number',
    min: 0,
    max: 20,
    step: 1,
  },
  {
    key: 'stepMs',
    label: '移动耗时 ms',
    kind: 'number',
    min: 60,
    max: 2000,
    step: 10,
  },
  {
    key: 'pauseMs',
    label: '停留耗时 ms',
    kind: 'number',
    min: 0,
    max: 10000,
    step: 100,
  },
  {
    key: 'animation',
    label: '动画 key',
    kind: 'text',
    placeholder: 'future-visitor-idle',
  },
  {
    key: 'frame',
    label: '图集帧',
    kind: 'text',
    placeholder: 'star-seer_000 / frame_0',
  },
  {
    key: 'displayWidth',
    label: '显示宽度 px',
    kind: 'number',
    min: 0,
    max: 4096,
    step: 1,
  },
  {
    key: 'displayHeight',
    label: '显示高度 px',
    kind: 'number',
    min: 0,
    max: 4096,
    step: 1,
  },
  { key: 'scale', label: '缩放（优先）', kind: 'number', min: 0, max: 10, step: 0.01 },
  {
    key: 'originX',
    label: '原点 X',
    kind: 'number',
    min: 0,
    max: 1,
    step: 0.1,
    defaultValue: 0.5,
  },
  {
    key: 'originY',
    label: '原点 Y',
    kind: 'number',
    min: 0,
    max: 1,
    step: 0.1,
    defaultValue: 0.5,
  },
  { key: 'offsetX', label: 'X 偏移 px', kind: 'number', min: -512, max: 512, step: 1 },
  { key: 'offsetY', label: 'Y 偏移 px', kind: 'number', min: -512, max: 512, step: 1 },
  { key: 'depth', label: '深度（depth）', kind: 'number', min: -10000, max: 10000, step: 1 },
];

const MINIGAME_FIELDS: ObjectFieldDef[] = [
  { key: 'name', label: '显示名', kind: 'text', placeholder: '星落湖钓点' },
  { key: 'minigameId', label: '小游戏 ID', kind: 'text', placeholder: 'lake_fishing' },
  { key: 'sprite', label: '贴图', kind: 'text', placeholder: 'fishing_spot（可选）' },
  { key: 'solid', label: '阻挡玩家', kind: 'bool' },
  { key: 'hideFlag', label: '隐藏旗帜', kind: 'text', placeholder: '可选' },
  { key: 'revealFlag', label: '显现旗帜', kind: 'text', placeholder: '可选' },
  { key: 'requiresWeather', label: '限定天气', kind: 'text', placeholder: 'rain,fog（留空不限）' },
];

const RESOURCE_FIELDS: ObjectFieldDef[] = [
  { key: 'name', label: '显示名', kind: 'text', placeholder: '采集点' },
  { key: 'itemId', label: '物品 ID', kind: 'text', placeholder: 'herb' },
  { key: 'count', label: '数量', kind: 'number', min: 1, max: 99, step: 1 },
  {
    key: 'respawnMinutes',
    label: '刷新分钟',
    kind: 'number',
    min: 0,
    max: 43200,
    step: 30,
    defaultValue: 360,
  },
  { key: 'sprite', label: '贴图', kind: 'text', placeholder: '可选' },
  { key: 'frame', label: '图集帧', kind: 'text', placeholder: '可选（world-objects 的帧名）' },
  { key: 'solid', label: '阻挡玩家', kind: 'bool' },
  { key: 'requiresFlag', label: '需要旗帜', kind: 'text', placeholder: '可选' },
  { key: 'requiresWeather', label: '限定天气', kind: 'text', placeholder: 'rain,fog（留空不限）' },
  { key: 'revealFlag', label: '显现旗帜', kind: 'text', placeholder: '可选' },
  { key: 'hideFlag', label: '隐藏旗帜', kind: 'text', placeholder: '可选' },
];

const FIELD_ENEMY_FIELDS: ObjectFieldDef[] = [
  { key: 'name', label: '显示名', kind: 'text', placeholder: '平原史莱姆' },
  { key: 'encounterId', label: '遭遇 ID', kind: 'text', placeholder: 'plains_slimes' },
  {
    key: 'sprite',
    label: '贴图',
    kind: 'text',
    placeholder: 'enemy:slime / world-objects',
  },
  { key: 'frame', label: '图集帧', kind: 'text', placeholder: '可选' },
  {
    key: 'sightRadius',
    label: '视野半径（格）',
    kind: 'number',
    min: 1,
    max: 20,
    step: 1,
    defaultValue: 4,
  },
  {
    key: 'chaseRadius',
    label: '追击半径（格）',
    kind: 'number',
    min: 1,
    max: 30,
    step: 1,
    defaultValue: 6,
  },
  {
    key: 'stepMs',
    label: '移动耗时 ms',
    kind: 'number',
    min: 60,
    max: 2000,
    step: 10,
    defaultValue: 240,
  },
  {
    key: 'respawnMinutes',
    label: '击败后刷新分钟',
    kind: 'number',
    min: 0,
    max: 43200,
    step: 1,
    defaultValue: 60,
  },
  { key: 'patrol', label: '巡逻路点', kind: 'text', placeholder: '10,12;18,12' },
  {
    key: 'wanderRadius',
    label: '游荡半径（格）',
    kind: 'number',
    min: 0,
    max: 20,
    step: 1,
  },
  {
    key: 'pauseMs',
    label: '停留耗时 ms',
    kind: 'number',
    min: 0,
    max: 10000,
    step: 100,
    defaultValue: 700,
  },
  { key: 'requiresWeather', label: '限定天气', kind: 'text', placeholder: 'rain,fog（留空不限）' },
  { key: 'revealFlag', label: '显现旗帜', kind: 'text', placeholder: '可选' },
  { key: 'hideFlag', label: '隐藏旗帜', kind: 'text', placeholder: '可选' },
];

const AREA_TRIGGER_FIELDS: ObjectFieldDef[] = [
  {
    key: 'once',
    label: '仅触发一次',
    kind: 'bool',
  },
  { key: 'requiresFlag', label: '需要旗帜', kind: 'text', placeholder: '可选' },
  { key: 'requiresWeather', label: '限定天气', kind: 'text', placeholder: 'rain,fog（留空不限）' },
  { key: 'flag', label: '触发后设置旗帜', kind: 'text', placeholder: '可选' },
  { key: 'cutsceneId', label: '触发剧情演出', kind: 'text', placeholder: 'cutscene id（可选）' },
  { key: 'encounterId', label: '触发战斗遭遇', kind: 'text', placeholder: 'encounterId（可选）' },
  { key: 'text', label: '触发文本', kind: 'textarea', placeholder: '区域事件提示文本（可选）' },
  { key: 'revealFlag', label: '显现旗帜', kind: 'text', placeholder: '可选' },
  { key: 'hideFlag', label: '隐藏旗帜', kind: 'text', placeholder: '可选' },
];

const TRANSITION_FIELDS: ObjectFieldDef[] = [
  { key: 'targetMap', label: '目标地图', kind: 'text', placeholder: 'forest' },
  { key: 'targetSpawn', label: '目标出生点', kind: 'text', placeholder: 'from_village' },
  { key: 'requiresFlag', label: '需要旗帜', kind: 'text', placeholder: '可选' },
  { key: 'revealFlag', label: '显现旗帜', kind: 'text', placeholder: '满足后才出现（可选）' },
  { key: 'blockedText', label: '阻挡提示', kind: 'textarea', placeholder: '道路尚未开放' },
];

export const OBJECT_TYPES: ObjectTypeDef[] = [
  {
    type: 'spawn',
    label: '出生点',
    color: '#7ee787',
    point: true,
    defaults: {},
    fields: [],
  },
  {
    type: 'npc',
    label: 'NPC',
    color: '#79c0ff',
    point: true,
    defaults: { name: '村民', dialogue: '', sprite: 'villager', solid: true, hideFlag: '', schedule: 'always' },
    fields: NPC_FIELDS,
  },
  {
    type: 'chest',
    label: '宝箱',
    color: '#ffd166',
    point: true,
    defaults: { itemId: 'herb', count: 1 },
    fields: [
      { key: 'itemId', label: '物品 ID', kind: 'text', placeholder: 'herb' },
      { key: 'count', label: '数量', kind: 'number', min: 1, step: 1 },
    ],
  },
  {
    type: 'sign',
    label: '告示牌',
    color: '#d2a8ff',
    point: true,
    defaults: { text: '' },
    fields: [{ key: 'text', label: '文本', kind: 'textarea', placeholder: '旅行者，欢迎来到村庄。' }],
  },
  {
    type: 'savepoint',
    label: '存档点',
    color: '#56d4dd',
    point: true,
    defaults: {},
    fields: [],
  },
  {
    type: 'spring',
    label: '回复之泉',
    color: '#3fb950',
    point: true,
    defaults: {},
    fields: [],
  },
  {
    type: 'minigame',
    label: '小游戏',
    color: '#f778ba',
    point: true,
    defaults: {
      name: '小游戏',
      minigameId: '',
      sprite: '',
      solid: true,
      hideFlag: '',
    },
    fields: MINIGAME_FIELDS,
  },
  {
    type: 'gather',
    label: '采集点',
    color: '#a3be8c',
    point: true,
    defaults: {
      name: '采集点',
      itemId: 'herb',
      count: 1,
      respawnMinutes: 360,
      sprite: '',
      solid: false,
      requiresFlag: '',
      requiresWeather: '',
      revealFlag: '',
      hideFlag: '',
    },
    fields: RESOURCE_FIELDS,
  },
  {
    type: 'breakable',
    label: '可破坏物',
    color: '#d08770',
    point: true,
    defaults: {
      name: '可破坏物',
      itemId: 'herb',
      count: 1,
      respawnMinutes: 360,
      sprite: '',
      solid: true,
      requiresFlag: '',
      requiresWeather: '',
      revealFlag: '',
      hideFlag: '',
    },
    fields: RESOURCE_FIELDS,
  },
  {
    type: 'waystone',
    label: '传送石',
    color: '#88c0d0',
    point: true,
    defaults: {
      name: '传送石',
      sprite: '',
      solid: true,
      requiresFlag: '',
      requiresWeather: '',
      revealFlag: '',
      hideFlag: '',
    },
    fields: [
      { key: 'name', label: '显示名', kind: 'text', placeholder: '传送石' },
      { key: 'sprite', label: '贴图', kind: 'text', placeholder: '可选' },
      { key: 'frame', label: '图集帧', kind: 'text', placeholder: '可选' },
      { key: 'solid', label: '阻挡玩家', kind: 'bool' },
      { key: 'requiresFlag', label: '激活所需旗帜', kind: 'text', placeholder: '可选' },
      { key: 'requiresWeather', label: '限定天气', kind: 'text', placeholder: 'rain,fog（留空不限）' },
      { key: 'revealFlag', label: '显现旗帜', kind: 'text', placeholder: '可选' },
      { key: 'hideFlag', label: '隐藏旗帜', kind: 'text', placeholder: '可选' },
    ],
  },
  {
    type: 'secret',
    label: '隐藏之处',
    color: '#b48ead',
    point: true,
    defaults: {
      name: '隐藏之处',
      text: '',
      flag: '',
      itemId: '',
      count: 1,
      sprite: '',
      solid: false,
      requiresFlag: '',
      requiresWeather: '',
      revealFlag: '',
      hideFlag: '',
    },
    fields: [
      { key: 'name', label: '显示名', kind: 'text', placeholder: '隐藏之处' },
      { key: 'text', label: '发现文本', kind: 'textarea', placeholder: '发现隐藏之物……' },
      { key: 'flag', label: '设置旗帜', kind: 'text', placeholder: '留空则 secret:<对象名>' },
      { key: 'itemId', label: '奖励物品 ID', kind: 'text', placeholder: '可选' },
      { key: 'count', label: '物品数量', kind: 'number', min: 1, max: 99, step: 1 },
      { key: 'sprite', label: '贴图', kind: 'text', placeholder: '可选' },
      { key: 'frame', label: '图集帧', kind: 'text', placeholder: '可选' },
      { key: 'solid', label: '阻挡玩家', kind: 'bool' },
      { key: 'requiresFlag', label: '需要旗帜', kind: 'text', placeholder: '可选' },
      { key: 'requiresWeather', label: '限定天气', kind: 'text', placeholder: 'rain,fog（留空不限）' },
      { key: 'revealFlag', label: '显现旗帜', kind: 'text', placeholder: '可选' },
      { key: 'hideFlag', label: '隐藏旗帜', kind: 'text', placeholder: '可选' },
    ],
  },
  {
    type: 'field_enemy',
    label: '明雷敌人',
    color: '#ff7b72',
    point: true,
    defaults: {
      name: '明雷敌人',
      encounterId: '',
      sprite: '',
      frame: '',
      sightRadius: 4,
      chaseRadius: 6,
      stepMs: 240,
      respawnMinutes: 60,
      patrol: '',
      wanderRadius: 0,
      pauseMs: 700,
      requiresWeather: '',
      revealFlag: '',
      hideFlag: '',
    },
    fields: FIELD_ENEMY_FIELDS,
  },
  {
    type: 'area_trigger',
    label: '区域事件',
    color: '#ebcb8b',
    point: false,
    defaults: {
      once: true,
      requiresFlag: '',
      requiresWeather: '',
      flag: '',
      cutsceneId: '',
      encounterId: '',
      text: '',
      revealFlag: '',
      hideFlag: '',
    },
    fields: AREA_TRIGGER_FIELDS,
  },
  {
    type: 'transition',
    label: '传送区域',
    color: '#ffa657',
    point: false,
    defaults: {
      targetMap: '',
      targetSpawn: '',
      requiresFlag: '',
      revealFlag: '',
      blockedText: '',
    },
    fields: TRANSITION_FIELDS,
  },
];

const OBJECT_TYPE_INDEX = new Map(OBJECT_TYPES.map((def) => [def.type, def]));

export function objectTypeDef(type: string): ObjectTypeDef {
  return (
    OBJECT_TYPE_INDEX.get(type) ?? {
      type,
      label: type || '未知对象',
      color: '#8b949e',
      point: true,
      defaults: {},
      fields: [],
    }
  );
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function cloneMap(map: TiledMap): TiledMap {
  return structuredClone(map);
}

export function isTileLayer(layer: TiledLayer): layer is TiledTileLayer {
  return layer.type === 'tilelayer';
}

export function isObjectLayer(layer: TiledLayer): layer is TiledObjectLayer {
  return layer.type === 'objectgroup';
}

export function tileLayers(map: TiledMap): TiledTileLayer[] {
  return map.layers.filter(isTileLayer);
}

export function objectLayer(map: TiledMap): TiledObjectLayer | null {
  const named = map.layers.find(
    (layer): layer is TiledObjectLayer => isObjectLayer(layer) && layer.name === 'objects',
  );
  if (named) {
    return named;
  }
  return map.layers.find(isObjectLayer) ?? null;
}

export function findTileLayer(map: TiledMap, name: string): TiledTileLayer | null {
  return (
    map.layers.find(
      (layer): layer is TiledTileLayer => isTileLayer(layer) && layer.name === name,
    ) ?? null
  );
}

export function activeTileLayer(map: TiledMap, name: string): TiledTileLayer | null {
  return findTileLayer(map, name);
}

export function firstTileset(map: TiledMap): TiledTileset | null {
  return map.tilesets[0] ?? null;
}

export function tileSize(map: TiledMap): number {
  return map.tilewidth || 32;
}

export function tileIndexFromGid(map: TiledMap, gid: number): number {
  const firstgid = firstTileset(map)?.firstgid ?? 1;
  return gid > 0 ? gid - firstgid : -1;
}

export function gidFromTileIndex(map: TiledMap, index: number): number {
  const firstgid = firstTileset(map)?.firstgid ?? 1;
  return index >= 0 ? firstgid + index : 0;
}

export function isSolidTileIndex(map: TiledMap, index: number): boolean {
  if (index < 0) {
    return false;
  }
  const tileset = firstTileset(map);
  const tile = tileset?.tiles?.find((entry) => entry.id === index);
  return getPropertyValue(tile?.properties, 'collides') === true;
}

function findSolidGid(map: TiledMap, tx: number, ty: number, tileWidth: number): number {
  const index = ty * tileWidth + tx;
  for (const layer of tileLayers(map)) {
    if (layer.name === 'collision') {
      continue;
    }
    const gid = layer.data[index] ?? 0;
    if (gid > 0 && isSolidTileIndex(map, tileIndexFromGid(map, gid))) {
      return gid;
    }
  }
  return 0;
}

/** 依据普通图层的阻挡图块重建单格碰撞；碰撞层锁定时不改写。 */
export function syncCollisionAt(map: TiledMap, tx: number, ty: number): void {
  const collision = findTileLayer(map, 'collision');
  if (!collision || collision.locked) {
    return;
  }
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
    return;
  }
  const index = ty * map.width + tx;
  collision.data[index] = findSolidGid(map, tx, ty, map.width);
}

/** 找到任意一个阻挡图块，供碰撞笔刷使用。 */
export function anySolidGid(map: TiledMap): number {
  const tileset = firstTileset(map);
  const solid = tileset?.tiles?.find(
    (entry) => getPropertyValue(entry.properties, 'collides') === true,
  );
  if (!solid) {
    return 0;
  }
  return (tileset?.firstgid ?? 1) + solid.id;
}

export function paintCell(
  map: TiledMap,
  layerName: string,
  tx: number,
  ty: number,
  gid: number,
): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
    return false;
  }
  const layer = findTileLayer(map, layerName);
  if (!layer || layer.locked) {
    return false;
  }
  const index = ty * map.width + tx;
  if ((layer.data[index] ?? 0) === gid) {
    return false;
  }
  layer.data[index] = gid;
  if (layerName !== 'collision') {
    syncCollisionAt(map, tx, ty);
  }
  return true;
}

/** 以光标为中心按方形笔刷绘制；大小为 1/2/3 格 */
export function paintBrush(
  map: TiledMap,
  layerName: string,
  tx: number,
  ty: number,
  gid: number,
  size = 1,
): boolean {
  const span = clamp(Math.round(size), 1, 5);
  const start = Math.floor((span - 1) / 2);
  let changed = false;
  for (let offsetY = 0; offsetY < span; offsetY += 1) {
    for (let offsetX = 0; offsetX < span; offsetX += 1) {
      if (paintCell(map, layerName, tx - start + offsetX, ty - start + offsetY, gid)) {
        changed = true;
      }
    }
  }
  return changed;
}

/** 复制对象并生成唯一名称，新对象相对原对象偏移一格，避免完全重叠 */
export function duplicateObject(
  map: TiledMap,
  id: number,
): TiledObject | null {
  const layer = objectLayer(map);
  if (!layer) {
    return null;
  }
  const source = layer.objects.find((object) => object.id === id);
  if (!source) {
    return null;
  }
  const names = new Set(layer.objects.map((object) => object.name));
  const base = source.name.trim() ? `${source.name}_copy` : 'object_copy';
  let name = base;
  let suffix = 2;
  while (names.has(name)) {
    name = `${base}_${suffix}`;
    suffix += 1;
  }
  const size = tileSize(map);
  const copy = structuredClone(source);
  copy.id = map.nextobjectid;
  copy.name = name;
  copy.x = source.x + size;
  copy.y = source.point ? source.y : source.y + size;
  map.nextobjectid += 1;
  layer.objects.push(copy);
  return copy;
}

export function floodFill(
  map: TiledMap,
  layerName: string,
  tx: number,
  ty: number,
  gid: number,
): boolean {
  const layer = findTileLayer(map, layerName);
  if (!layer || layer.locked) {
    return false;
  }
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
    return false;
  }
  const start = layer.data[ty * map.width + tx] ?? 0;
  if (start === gid) {
    return false;
  }
  const stack: [number, number][] = [[tx, ty]];
  const visited = new Set<number>();
  while (stack.length > 0) {
    const cell = stack.pop();
    if (!cell) {
      break;
    }
    const [x, y] = cell;
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) {
      continue;
    }
    const index = y * map.width + x;
    if (visited.has(index)) {
      continue;
    }
    visited.add(index);
    if ((layer.data[index] ?? 0) !== start) {
      continue;
    }
    layer.data[index] = gid;
    if (layerName !== 'collision') {
      syncCollisionAt(map, x, y);
    }
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return true;
}

export function paintRect(
  map: TiledMap,
  layerName: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  gid: number,
): boolean {
  const layer = findTileLayer(map, layerName);
  if (!layer || layer.locked) {
    return false;
  }
  const left = clamp(Math.min(x1, x2), 0, map.width - 1);
  const right = clamp(Math.max(x1, x2), 0, map.width - 1);
  const top = clamp(Math.min(y1, y2), 0, map.height - 1);
  const bottom = clamp(Math.max(y1, y2), 0, map.height - 1);
  let changed = false;
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const index = y * map.width + x;
      if ((layer.data[index] ?? 0) === gid) {
        continue;
      }
      layer.data[index] = gid;
      changed = true;
      if (layerName !== 'collision') {
        syncCollisionAt(map, x, y);
      }
    }
  }
  return changed;
}

export interface PickedTile {
  gid: number;
  layerName: string;
}

/**
 * 从可见的普通图块层（不含碰撞层）吸取图块。
 * 返回命中的图层名，便于从碰撞层吸取后切回可绘制图层。
 */
export function pickTileAt(map: TiledMap, tx: number, ty: number): PickedTile | null {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
    return null;
  }
  const index = ty * map.width + tx;
  const layers = [...tileLayers(map)].reverse();
  for (const layer of layers) {
    if (layer.name === 'collision' || layer.visible === false) {
      continue;
    }
    const gid = layer.data[index] ?? 0;
    if (gid > 0) {
      return { gid, layerName: layer.name };
    }
  }
  return null;
}

export function pickGidAt(map: TiledMap, tx: number, ty: number): number {
  return pickTileAt(map, tx, ty)?.gid ?? 0;
}

/** 规范化拖拽得到的矩形选区，并裁剪到地图边界；完全在图外时返回 null。 */
export function normalizeTileSelection(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  mapWidth: number,
  mapHeight: number,
): TileRect | null {
  if (mapWidth <= 0 || mapHeight <= 0) {
    return null;
  }
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  if (maxX < 0 || maxY < 0 || minX >= mapWidth || minY >= mapHeight) {
    return null;
  }
  const left = clamp(Math.floor(minX), 0, mapWidth - 1);
  const right = clamp(Math.floor(maxX), 0, mapWidth - 1);
  const top = clamp(Math.floor(minY), 0, mapHeight - 1);
  const bottom = clamp(Math.floor(maxY), 0, mapHeight - 1);
  return {
    x: left,
    y: top,
    width: right - left + 1,
    height: bottom - top + 1,
  };
}

/** 把矩形选区裁剪到地图边界内，坐标与尺寸保持整数格。 */
export function clipTileRect(
  rect: TileRect,
  mapWidth: number,
  mapHeight: number,
): TileRect | null {
  if (
    !rect ||
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    mapWidth <= 0 ||
    mapHeight <= 0
  ) {
    return null;
  }
  const x = Math.floor(rect.x);
  const y = Math.floor(rect.y);
  const width = Math.floor(rect.width);
  const height = Math.floor(rect.height);
  if (width <= 0 || height <= 0) {
    return null;
  }
  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const right = Math.min(mapWidth, x + width);
  const bottom = Math.min(mapHeight, y + height);
  if (right <= left || bottom <= top) {
    return null;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** 复制当前图块层选区（保留 0 空图块），超出地图的部分会被裁掉。 */
export function copyTileRegion(
  map: TiledMap,
  layerName: string,
  rect: TileRect,
): TileClipboard | null {
  const layer = findTileLayer(map, layerName);
  if (!layer) {
    return null;
  }
  const clipped = clipTileRect(rect, map.width, map.height);
  if (!clipped) {
    return null;
  }
  const data = new Array<number>(clipped.width * clipped.height);
  for (let y = 0; y < clipped.height; y += 1) {
    for (let x = 0; x < clipped.width; x += 1) {
      const sourceIndex = (clipped.y + y) * map.width + (clipped.x + x);
      data[y * clipped.width + x] = layer.data[sourceIndex] ?? 0;
    }
  }
  return {
    width: clipped.width,
    height: clipped.height,
    data,
    sourceLayer: layerName,
  };
}

/** 清空当前图块层选区；普通图层会同步碰撞（碰撞层锁定时不改写）。 */
export function clearTileRegion(
  map: TiledMap,
  layerName: string,
  rect: TileRect,
): boolean {
  const layer = findTileLayer(map, layerName);
  if (!layer || layer.locked) {
    return false;
  }
  const clipped = clipTileRect(rect, map.width, map.height);
  if (!clipped) {
    return false;
  }
  let changed = false;
  for (let y = clipped.y; y < clipped.y + clipped.height; y += 1) {
    for (let x = clipped.x; x < clipped.x + clipped.width; x += 1) {
      const index = y * map.width + x;
      if ((layer.data[index] ?? 0) === 0) {
        continue;
      }
      layer.data[index] = 0;
      changed = true;
      if (layerName !== 'collision') {
        syncCollisionAt(map, x, y);
      }
    }
  }
  return changed;
}

export interface TileCutResult {
  clipboard: TileClipboard;
  changed: boolean;
}

/** 剪切当前图块层选区：返回剪贴板并清空源区域；锁定图层不可剪切。 */
export function cutTileRegion(
  map: TiledMap,
  layerName: string,
  rect: TileRect,
): TileCutResult | null {
  const layer = findTileLayer(map, layerName);
  if (!layer || layer.locked) {
    return null;
  }
  const clipboard = copyTileRegion(map, layerName, rect);
  if (!clipboard) {
    return null;
  }
  const changed = clearTileRegion(map, layerName, rect);
  return { clipboard, changed };
}

/** 将剪贴板内容按左上角目标格盖章到当前图块层，超出地图部分裁剪。 */
export function pasteTileClipboard(
  map: TiledMap,
  layerName: string,
  clipboard: TileClipboard,
  targetX: number,
  targetY: number,
): boolean {
  const layer = findTileLayer(map, layerName);
  if (!layer || layer.locked) {
    return false;
  }
  if (
    clipboard.width <= 0 ||
    clipboard.height <= 0 ||
    clipboard.data.length < clipboard.width * clipboard.height
  ) {
    return false;
  }
  let changed = false;
  for (let cy = 0; cy < clipboard.height; cy += 1) {
    for (let cx = 0; cx < clipboard.width; cx += 1) {
      const tx = Math.floor(targetX) + cx;
      const ty = Math.floor(targetY) + cy;
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
        continue;
      }
      const gid = clipboard.data[cy * clipboard.width + cx] ?? 0;
      const index = ty * map.width + tx;
      if ((layer.data[index] ?? 0) === gid) {
        continue;
      }
      layer.data[index] = gid;
      changed = true;
      if (layerName !== 'collision') {
        syncCollisionAt(map, tx, ty);
      }
    }
  }
  return changed;
}

/** 统计剪贴板中的非空图块数量，供界面摘要使用。 */
export function clipboardTileCount(clipboard: TileClipboard | null): number {
  if (!clipboard) {
    return 0;
  }
  return clipboard.data.reduce((count, gid) => count + (gid > 0 ? 1 : 0), 0);
}

/** 返回两点连线经过的所有图块格（含两端），避免快速拖动漏格。 */
export function cellsBetween(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = [];
  let x = Math.floor(x0);
  let y = Math.floor(y0);
  const endX = Math.floor(x1);
  const endY = Math.floor(y1);
  const dx = Math.abs(endX - x);
  const dy = Math.abs(endY - y);
  const stepX = x < endX ? 1 : -1;
  const stepY = y < endY ? 1 : -1;
  let error = dx - dy;
  while (true) {
    cells.push({ x, y });
    if (x === endX && y === endY) {
      break;
    }
    const doubled = error * 2;
    if (doubled > -dy) {
      error -= dy;
      x += stepX;
    }
    if (doubled < dx) {
      error += dx;
      y += stepY;
    }
  }
  return cells;
}

export function getPropertyValue(
  properties: TiledProperty[] | undefined,
  name: string,
): TiledPropertyValue | undefined {
  return properties?.find((entry) => entry.name === name)?.value;
}

export function getObjectString(
  object: TiledObject,
  name: string,
  fallback = '',
): string {
  const value = getPropertyValue(object.properties, name);
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

export function getObjectNumber(
  object: TiledObject,
  name: string,
  fallback = 0,
): number {
  const value = getPropertyValue(object.properties, name);
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

export function getObjectBoolean(
  object: TiledObject,
  name: string,
  fallback = false,
): boolean {
  const value = getPropertyValue(object.properties, name);
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value === 'true';
  }
  return fallback;
}

export function setObjectProperty(
  object: TiledObject,
  name: string,
  value: TiledPropertyValue,
): void {
  const properties = object.properties ?? [];
  object.properties = properties;
  const type: TiledProperty['type'] =
    typeof value === 'boolean'
      ? 'bool'
      : typeof value === 'number'
        ? Number.isInteger(value)
          ? 'int'
          : 'float'
        : 'string';
  const existing = properties.find((entry) => entry.name === name);
  if (existing) {
    existing.type = type;
    existing.value = value;
    return;
  }
  properties.push({ name, type, value });
}

export function objectBounds(
  object: TiledObject,
): { x: number; y: number; width: number; height: number } {
  if (object.point) {
    return { x: object.x, y: object.y, width: 0, height: 0 };
  }
  return {
    x: object.x,
    y: object.y,
    width: Math.max(0, object.width),
    height: Math.max(0, object.height),
  };
}

export function hitTestObject(
  map: TiledMap,
  worldX: number,
  worldY: number,
  zoom: number,
): TiledObject | null {
  const layer = objectLayer(map);
  if (!layer || layer.visible === false) {
    return null;
  }
  const pointRadius = 10 / zoom;
  const rectPad = 4 / zoom;
  for (let i = layer.objects.length - 1; i >= 0; i -= 1) {
    const object = layer.objects[i];
    if (!object) {
      continue;
    }
    if (object.point) {
      if (Math.hypot(worldX - object.x, worldY - object.y) <= pointRadius) {
        return object;
      }
      continue;
    }
    if (
      worldX >= object.x - rectPad &&
      worldX <= object.x + object.width + rectPad &&
      worldY >= object.y - rectPad &&
      worldY <= object.y + object.height + rectPad
    ) {
      return object;
    }
  }
  return null;
}

export function moveObjectToTile(
  object: TiledObject,
  tx: number,
  ty: number,
  size: number,
): void {
  if (object.point) {
    object.x = tx * size + size / 2;
    object.y = ty * size + size / 2;
    return;
  }
  object.x = tx * size;
  object.y = ty * size;
}

export function createObject(
  map: TiledMap,
  type: string,
  tx: number,
  ty: number,
): TiledObject | null {
  const layer = objectLayer(map);
  if (!layer) {
    return null;
  }
  const def = objectTypeDef(type);
  const size = tileSize(map);
  const id = map.nextobjectid;
  const object: TiledObject = {
    id,
    name: `${type}_${id}`,
    type,
    x: def.point ? tx * size + size / 2 : tx * size,
    y: def.point ? ty * size + size / 2 : ty * size,
    width: def.point ? 0 : size,
    height: def.point ? 0 : size,
    rotation: 0,
    visible: true,
    properties: [],
  };
  if (def.point) {
    object.point = true;
  }
  for (const [name, value] of Object.entries(def.defaults)) {
    setObjectProperty(object, name, value);
  }
  layer.objects.push(object);
  map.nextobjectid = id + 1;
  return object;
}

export function findObject(map: TiledMap, id: number): TiledObject | null {
  const layer = objectLayer(map);
  return layer?.objects.find((object) => object.id === id) ?? null;
}

export function deleteObject(map: TiledMap, id: number): boolean {
  const layer = objectLayer(map);
  if (!layer) {
    return false;
  }
  const index = layer.objects.findIndex((object) => object.id === id);
  if (index < 0) {
    return false;
  }
  layer.objects.splice(index, 1);
  return true;
}

/** 在当前地图的图层列表中上移/下移指定图层 */
export function moveMapLayer(
  map: TiledMap,
  name: string,
  delta: number,
): boolean {
  const index = map.layers.findIndex((layer) => layer.name === name);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= map.layers.length || delta === 0) {
    return false;
  }
  const [layer] = map.layers.splice(index, 1);
  if (!layer) {
    return false;
  }
  map.layers.splice(target, 0, layer);
  return true;
}

export function updateObjectProperty(
  object: TiledObject,
  name: string,
  value: TiledPropertyValue,
): void {
  setObjectProperty(object, name, value);
}

export function transitionTiles(object: TiledObject, size: number): {
  width: number;
  height: number;
} {
  return {
    width: Math.max(1, Math.round((object.width || size) / size)),
    height: Math.max(1, Math.round((object.height || size) / size)),
  };
}

/**
 * 设置传送区域尺寸；历史点传送（point + 0 宽高）在修改尺寸时转换为
 * 对齐当前格左上角的矩形区域，使画布绘制、命中测试与运行时一致。
 */
export function applyTransitionSize(
  object: TiledObject,
  widthTiles: number,
  heightTiles: number,
  size: number,
): boolean {
  const width = Math.max(1, Math.round(widthTiles)) * size;
  const height = Math.max(1, Math.round(heightTiles)) * size;
  if (object.point) {
    const tileX = Math.floor(object.x / size);
    const tileY = Math.floor(object.y / size);
    const x = tileX * size;
    const y = tileY * size;
    delete object.point;
    object.x = x;
    object.y = y;
    object.width = width;
    object.height = height;
    return true;
  }
  if (object.width === width && object.height === height) {
    return false;
  }
  object.width = width;
  object.height = height;
  return true;
}

export interface SpritePreviewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 估算 NPC 在画布上的显示范围（与 world-sprite / world-adapter 的定位规则一致），
 * 用于按 displayWidth/displayHeight/scale/origin/offset 绘制预览框。
 */
export function npcPreviewBounds(
  object: TiledObject,
  tileSizeValue: number,
): SpritePreviewBounds | null {
  if (object.type !== 'npc') {
    return null;
  }
  const sprite = getObjectString(object, 'sprite', 'villager');
  let width = tileSizeValue;
  let height = tileSizeValue;
  if (sprite.startsWith('enemy:')) {
    // createGameEntitySprite 对 enemy:<texture> 固定 52×52
    width = 52;
    height = 52;
  } else {
    const scale = getObjectNumber(object, 'scale', 0);
    const displayWidth = getObjectNumber(object, 'displayWidth', 0);
    const displayHeight = getObjectNumber(object, 'displayHeight', 0);
    if (scale > 0) {
      width = tileSizeValue * scale;
      height = tileSizeValue * scale;
    } else if (displayWidth > 0 && displayHeight > 0) {
      width = displayWidth;
      height = displayHeight;
    } else if (displayHeight > 0) {
      width = Math.max(tileSizeValue * 0.5, displayHeight);
      height = displayHeight;
    } else if (displayWidth > 0) {
      width = displayWidth;
      height = tileSizeValue;
    }
  }
  const originX = getObjectNumber(object, 'originX', 0.5);
  const originY = getObjectNumber(object, 'originY', 0.5);
  const offsetX = getObjectNumber(object, 'offsetX', 0);
  const offsetY = getObjectNumber(object, 'offsetY', 0);
  return {
    x: object.x + offsetX - width * originX,
    y: object.y + offsetY - height * originY,
    width,
    height,
  };
}

function defaultTileset(meta: TilesetMeta): TiledTileset {
  const rows = Math.max(1, Math.ceil(meta.tileCount / meta.columns));
  return {
    firstgid: 1,
    name: meta.name,
    image: meta.image,
    imagewidth: meta.columns * meta.tileWidth,
    imageheight: rows * meta.tileHeight,
    tilewidth: meta.tileWidth,
    tileheight: meta.tileHeight,
    tilecount: meta.tileCount,
    columns: meta.columns,
    margin: 0,
    spacing: 0,
    tiles: meta.tiles
      .filter((tile) => tile.solid)
      .map((tile) => ({
        id: tile.index,
        properties: [{ name: 'collides', type: 'bool', value: true }],
      })),
  };
}

function ensureTileLayer(
  map: TiledMap,
  name: string,
  position: 'beforeObjects' | 'beforeCollision' | 'end',
): TiledTileLayer {
  const existing = findTileLayer(map, name);
  if (existing) {
    return existing;
  }
  const layer: TiledTileLayer = {
    id: map.nextlayerid,
    name,
    type: 'tilelayer',
    width: map.width,
    height: map.height,
    data: new Array<number>(map.width * map.height).fill(0),
    visible: name !== 'collision',
    opacity: 1,
    x: 0,
    y: 0,
  };
  map.nextlayerid += 1;

  let index = map.layers.length;
  if (position === 'beforeObjects') {
    const objectIndex = map.layers.findIndex(isObjectLayer);
    index = objectIndex >= 0 ? objectIndex : map.layers.length;
  } else if (position === 'beforeCollision') {
    const collisionIndex = map.layers.findIndex(
      (entry) => isTileLayer(entry) && entry.name === 'collision',
    );
    index = collisionIndex >= 0 ? collisionIndex : map.layers.length;
  }
  map.layers.splice(index, 0, layer);
  return layer;
}

/** 接受任意 Tiled JSON，补齐本作编辑器依赖的图层与字段。 */
export function normalizeMap(
  raw: unknown,
  meta: TilesetMeta,
  fallbackWidth = 30,
  fallbackHeight = 20,
): TiledMap {
  if (!raw || typeof raw !== 'object') {
    throw new Error('地图 JSON 必须是对象');
  }
  const source = raw as Partial<TiledMap> & Record<string, unknown>;
  const width = Number(source.width);
  const height = Number(source.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('地图缺少有效的 width / height');
  }
  const map: TiledMap = {
    type: 'map',
    version: typeof source.version === 'string' ? source.version : '1.10',
    tiledversion:
      typeof source.tiledversion === 'string' ? source.tiledversion : '1.10.2',
    orientation: 'orthogonal',
    renderorder:
      typeof source.renderorder === 'string' ? source.renderorder : 'right-down',
    compressionlevel:
      typeof source.compressionlevel === 'number' ? source.compressionlevel : -1,
    infinite: false,
    width,
    height,
    tilewidth: Number(source.tilewidth) || meta.tileWidth,
    tileheight: Number(source.tileheight) || meta.tileHeight,
    nextlayerid: Number(source.nextlayerid) || 1,
    nextobjectid: Number(source.nextobjectid) || 1,
    layers: [],
    tilesets: [],
  };

  if (Array.isArray(source.tilesets) && source.tilesets.length > 0) {
    map.tilesets = source.tilesets
      .filter((tileset): tileset is TiledTileset => Boolean(tileset && typeof tileset === 'object'))
      .map((tileset) => ({ ...tileset }));
  }
  if (map.tilesets.length === 0) {
    map.tilesets = [defaultTileset(meta)];
  }

  const rawLayers = Array.isArray(source.layers) ? source.layers : [];
  for (const candidate of rawLayers) {
    if (!candidate || typeof candidate !== 'object') {
      continue;
    }
    const layer = candidate as TiledLayer & Record<string, unknown>;
    if (layer.type === 'tilelayer') {
      const data = Array.isArray(layer.data) ? layer.data.map((value) => Number(value) || 0) : [];
      const expected = width * height;
      if (data.length < expected) {
        data.push(...new Array<number>(expected - data.length).fill(0));
      } else if (data.length > expected) {
        data.length = expected;
      }
      map.layers.push({
        ...layer,
        id: Number(layer.id) || map.nextlayerid,
        name: typeof layer.name === 'string' ? layer.name : `layer_${map.layers.length}`,
        type: 'tilelayer',
        width,
        height,
        data,
      });
    } else if (layer.type === 'objectgroup') {
      const objects = Array.isArray(layer.objects)
        ? layer.objects
            .filter((object): object is TiledObject => Boolean(object && typeof object === 'object'))
            .map((object) => ({
              ...object,
              id: Number(object.id) || map.nextobjectid,
              name: typeof object.name === 'string' ? object.name : '',
              type: typeof object.type === 'string' ? object.type : '',
              x: Number(object.x) || 0,
              y: Number(object.y) || 0,
              width: Number(object.width) || 0,
              height: Number(object.height) || 0,
              properties: Array.isArray(object.properties)
                ? object.properties.map((entry) => ({ ...entry }))
                : [],
            }))
        : [];
      map.layers.push({
        ...layer,
        id: Number(layer.id) || map.nextlayerid,
        name: typeof layer.name === 'string' ? layer.name : 'objects',
        type: 'objectgroup',
        objects,
      });
    }
  }

  if (map.tilesets.length === 0) {
    map.tilesets.push(defaultTileset(meta));
  }
  ensureTileLayer(map, 'ground', 'end');
  ensureTileLayer(map, 'decor', 'beforeCollision');
  ensureTileLayer(map, 'collision', 'beforeObjects');
  if (!objectLayer(map)) {
    map.layers.push({
      id: map.nextlayerid,
      name: 'objects',
      type: 'objectgroup',
      objects: [],
      draworder: 'topdown',
      visible: true,
      opacity: 1,
      x: 0,
      y: 0,
    });
    map.nextlayerid += 1;
  }

  // 补齐 ID，避免后续新建对象/图层与旧数据冲突
  const maxLayerId = Math.max(0, ...map.layers.map((layer) => layer.id));
  map.nextlayerid = Math.max(map.nextlayerid, maxLayerId + 1);
  const objectIds = map.layers
    .filter(isObjectLayer)
    .flatMap((layer) => layer.objects.map((object) => object.id));
  const maxObjectId = Math.max(0, ...objectIds);
  map.nextobjectid = Math.max(map.nextobjectid, maxObjectId + 1);

  if (fallbackWidth > 0 && fallbackHeight > 0 && map.layers.length === 0) {
    throw new Error('地图没有任何图层');
  }
  return map;
}

export interface CreateMapOptions {
  width: number;
  height: number;
  baseTileIndex: number;
  meta: TilesetMeta;
}

export function createMap(options: CreateMapOptions): TiledMap {
  const { width, height, baseTileIndex, meta } = options;
  const tileset = defaultTileset(meta);
  const safeTileIndex = Math.max(0, baseTileIndex);
  const baseGid = tileset.firstgid + safeTileIndex;
  const baseTileSolid = (tileset.tiles ?? []).some((tile) => tile.id === safeTileIndex);
  const collisionGid = baseTileSolid ? baseGid : 0;
  const ground: TiledTileLayer = {
    id: 1,
    name: 'ground',
    type: 'tilelayer',
    width,
    height,
    data: new Array<number>(width * height).fill(baseGid),
    visible: true,
    opacity: 1,
    x: 0,
    y: 0,
  };
  return {
    type: 'map',
    version: '1.10',
    tiledversion: '1.10.2',
    orientation: 'orthogonal',
    renderorder: 'right-down',
    compressionlevel: -1,
    infinite: false,
    width,
    height,
    tilewidth: meta.tileWidth,
    tileheight: meta.tileHeight,
    nextlayerid: 5,
    nextobjectid: 1,
    layers: [
      ground,
      {
        id: 2,
        name: 'decor',
        type: 'tilelayer',
        width,
        height,
        data: new Array<number>(width * height).fill(0),
        visible: true,
        opacity: 1,
        x: 0,
        y: 0,
      },
      {
        id: 3,
        name: 'collision',
        type: 'tilelayer',
        width,
        height,
        data: new Array<number>(width * height).fill(collisionGid),
        visible: false,
        opacity: 1,
        x: 0,
        y: 0,
      },
      {
        id: 4,
        name: 'objects',
        type: 'objectgroup',
        objects: [],
        draworder: 'topdown',
        visible: true,
        opacity: 1,
        x: 0,
        y: 0,
      },
    ],
    tilesets: [tileset],
  };
}

export function resizeMap(map: TiledMap, width: number, height: number): TiledMap {
  const next = cloneMap(map);
  const oldWidth = next.width;
  const oldHeight = next.height;
  for (const layer of tileLayers(next)) {
    const data = new Array<number>(width * height).fill(0);
    for (let y = 0; y < Math.min(oldHeight, height); y += 1) {
      for (let x = 0; x < Math.min(oldWidth, width); x += 1) {
        data[y * width + x] = layer.data[y * oldWidth + x] ?? 0;
      }
    }
    layer.data = data;
    layer.width = width;
    layer.height = height;
  }
  next.width = width;
  next.height = height;
  return next;
}

export function serializeMap(map: TiledMap): string {
  return `${JSON.stringify(map, null, 2)}\n`;
}

export function parseMapJson(text: string, meta: TilesetMeta): TiledMap {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的 JSON');
  }
  return normalizeMap(raw, meta);
}

export function layerLocked(map: TiledMap, name: string): boolean {
  const layer = map.layers.find((entry) => entry.name === name);
  return Boolean(layer?.locked);
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort((left, right) =>
    left.localeCompare(right),
  );
}

export interface RuntimeAtlasInput {
  key: string;
  frames: string[];
  animations: string[];
}

export interface RuntimeSpriteCatalogInput {
  /** 扫描 characters/*.png 得到的纹理名 */
  characterTextures: string[];
  /** 扫描 enemies/*.png 得到的纹理名 */
  enemyTextures: string[];
  /** 同时存在 png 与 json 的 atlas 定义 */
  atlases: RuntimeAtlasInput[];
  /** 内容包角色定义（取其 sprite 字段） */
  characterDefs?: { sprite?: string }[];
  /** 内容包敌人定义（取其 sprite 字段，而非 enemy id） */
  enemyDefs?: { sprite?: string }[];
}

export interface RuntimeSpriteCatalog {
  characterTextures: string[];
  enemyTextures: string[];
  atlasKeys: string[];
  atlasFrames: Record<string, string[]>;
  animations: string[];
  spriteTextures: string[];
  sprites: string[];
}

const WALK_DIRECTIONS = ['down', 'right', 'up', 'left'] as const;

/**
 * 汇总运行时真实可用的 NPC 贴图/动画/图集帧资源。
 * 不读取现有地图里的 NPC sprite，避免把内容错误自证为合法。
 */
export function buildSpriteCatalog(
  input: RuntimeSpriteCatalogInput,
): RuntimeSpriteCatalog {
  const characterTextures = uniqueSorted([
    ...input.characterTextures,
    ...(input.characterDefs ?? [])
      .map((def) => def.sprite ?? '')
      .filter(Boolean),
  ]);
  const enemyTextures = uniqueSorted([
    ...input.enemyTextures,
    ...(input.enemyDefs ?? [])
      .map((def) => def.sprite ?? '')
      .filter(Boolean),
  ]);
  const sortedAtlases = [...input.atlases].sort((left, right) =>
    left.key.localeCompare(right.key),
  );
  const atlasKeys = uniqueSorted(sortedAtlases.map((atlas) => atlas.key));
  const atlasFrames: Record<string, string[]> = {};
  for (const atlas of sortedAtlases) {
    atlasFrames[atlas.key] = uniqueSorted(atlas.frames);
  }
  const animations = uniqueSorted([
    ...characterTextures.flatMap((texture) =>
      WALK_DIRECTIONS.map((direction) => `${texture}-walk-${direction}`),
    ),
    ...sortedAtlases.flatMap((atlas) =>
      atlas.animations
        .map((animation) => animation.trim())
        .filter(Boolean)
        .map((animation) => `${atlas.key}-${animation}`),
    ),
  ]);
  const spriteTextures = uniqueSorted([
    ...characterTextures,
    ...enemyTextures,
    ...atlasKeys,
  ]);
  const sprites = uniqueSorted([
    ...spriteTextures,
    ...enemyTextures.map((texture) => `enemy:${texture}`),
    ...atlasKeys.map((key) => `enemy:${key}`),
  ]);
  return {
    characterTextures,
    enemyTextures,
    atlasKeys,
    atlasFrames,
    animations,
    spriteTextures,
    sprites,
  };
}

/** 组合地图文件与 maps.json 的版本指纹，作为保存请求的 baseVersion。 */
export function combineVersions(mapVersion: string, metaVersion: string): string {
  return `${mapVersion}:${metaVersion}`;
}

/** 解析 baseVersion；格式非法时返回 null。 */
export function splitVersions(
  token: string,
): { mapVersion: string; metaVersion: string } | null {
  const separator = token.indexOf(':');
  if (separator <= 0 || separator === token.length - 1) {
    return null;
  }
  const mapVersion = token.slice(0, separator);
  const metaVersion = token.slice(separator + 1);
  if (!mapVersion || !metaVersion || metaVersion.includes(':')) {
    return null;
  }
  return { mapVersion, metaVersion };
}

/** 校验地图对象对对话、物品、地图、出生点、旗帜与贴图的引用。 */
export function validateMapContent(
  map: TiledMap,
  references: MapEditorReferences,
  mapMeta?: MapMeta,
  precomputedReachability?: MapReachabilityResult,
): MapValidationIssue[] {
  const issues: MapValidationIssue[] = [];
  const layer = objectLayer(map);
  const encounterIds = new Set(references.encounters.map((entry) => entry.id));
  const weatherIds = new Set((references.weathers ?? []).map((entry) => entry.id));
  const cutsceneIds = new Set((references.cutscenes ?? []).map((entry) => entry.id));
  if (mapMeta) {
    if (mapMeta.world) {
      if (!Number.isFinite(mapMeta.world.x) || !Number.isFinite(mapMeta.world.y)) {
        issues.push({
          severity: 'error',
          message: '世界地图坐标必须为有限数字',
        });
      }
    }
    if (mapMeta.fastTravel) {
      const spawnNames = new Set(
        (layer?.objects ?? [])
          .filter((object) => object.type === 'spawn' && object.name)
          .map((object) => object.name),
      );
      if (!mapMeta.fastTravel.name.trim()) {
        issues.push({ severity: 'error', message: '快速旅行名称不能为空' });
      }
      if (!mapMeta.fastTravel.spawn.trim()) {
        issues.push({ severity: 'error', message: '快速旅行必须设置出生点' });
      } else if (!spawnNames.has(mapMeta.fastTravel.spawn.trim())) {
        issues.push({
          severity: 'error',
          message: `快速旅行出生点不存在：${mapMeta.fastTravel.spawn}`,
        });
      }
      if (
        mapMeta.fastTravel.requiresFlag &&
        !new Set(references.flags).has(mapMeta.fastTravel.requiresFlag)
      ) {
        issues.push({
          severity: 'warning',
          message: `快速旅行 requiresFlag 未在内容包中出现：${mapMeta.fastTravel.requiresFlag}`,
        });
      }
      const hasWaystone = (layer?.objects ?? []).some(
        (object) => object.type === 'waystone',
      );
      if (!hasWaystone) {
        issues.push({
          severity: 'warning',
          message: '配置了快速旅行但地图上没有 waystone（传送石）对象',
        });
      }
    }
    for (const encounter of mapMeta.encounters) {
      if (!encounterIds.has(encounter.encounterId)) {
        issues.push({
          severity: 'error',
          message: `遭遇表引用了不存在的遭遇：${encounter.encounterId}`,
        });
      }
      if (encounter.weight <= 0) {
        issues.push({
          severity: 'warning',
          message: `遭遇表权重必须大于 0：${encounter.encounterId}`,
        });
      }
    }
  }
  if (!layer) {
    issues.push({ severity: 'error', message: '缺少对象图层 objects' });
    return issues;
  }
  if (layer.name !== 'objects') {
    issues.push({
      severity: 'warning',
      message: `对象图层名称为 “${layer.name || '(空)'}”，运行时仅读取名为 objects 的对象层，当前对象不会在游戏中生效`,
    });
  }
  for (const other of map.layers) {
    if (
      other === layer ||
      other.type !== 'objectgroup' ||
      other.objects.length === 0
    ) {
      continue;
    }
    issues.push({
      severity: 'warning',
      message: `对象图层 “${other.name || '(空)'}” 包含 ${other.objects.length} 个对象，运行时仅读取 “${layer.name}” 对象层，这些对象不会生效`,
    });
  }
  const dialogueIds = new Set(references.dialogues.map((entry) => entry.id));
  const itemIds = new Set(references.items.map((entry) => entry.id));
  const miniGameIds = references.miniGames
    ? new Set(references.miniGames.map((entry) => entry.id))
    : null;
  const flags = new Set(references.flags);
  const sprites = new Set(references.sprites);
  const spriteTextures = references.spriteTextures
    ? new Set(references.spriteTextures)
    : null;
  const enemyTextures = references.enemyTextures
    ? new Set(references.enemyTextures)
    : null;
  const atlasKeys = references.atlasKeys ? new Set(references.atlasKeys) : null;
  const animations = references.animations
    ? new Set(references.animations)
    : null;
  const atlasFrames = references.atlasFrames ?? null;
  const hasCatalog =
    spriteTextures !== null || enemyTextures !== null || atlasKeys !== null;
  const maps = new Map(references.maps.map((entry) => [entry.id, entry]));
  const names = new Map<string, number>();

  for (const object of layer.objects) {
    const objectName = object.name || '(未命名)';
    names.set(object.name, (names.get(object.name) ?? 0) + 1);
    if (!object.name.trim()) {
      issues.push({
        severity: 'error',
        objectId: object.id,
        objectName,
        message: '对象名不能为空（游戏内以对象名作为 ID）',
      });
    }
    const add = (severity: MapValidationIssue['severity'], message: string): void => {
      issues.push({
        severity,
        objectId: object.id,
        objectName,
        message,
      });
    };

    if (object.type === 'npc') {
      const dialogue = getObjectString(object, 'dialogue');
      if (!dialogue) {
        add('warning', 'NPC 未设置 dialogue 对话 ID');
      } else if (!dialogueIds.has(dialogue)) {
        add('error', `对话不存在：${dialogue}`);
      }
      const hideFlag = getObjectString(object, 'hideFlag');
      if (hideFlag && !flags.has(hideFlag)) {
        add('warning', `hideFlag 未在内容包中出现：${hideFlag}`);
      }
      const spriteRaw = getObjectString(object, 'sprite', '');
      const hasSpriteProperty = Boolean(
        object.properties?.some((entry) => entry.name === 'sprite'),
      );
      const sprite = hasSpriteProperty ? spriteRaw : 'villager';
      if (hasSpriteProperty && !spriteRaw.trim()) {
        add('warning', 'NPC 贴图 sprite 为空');
      } else if (sprite) {
        if (sprite.startsWith('enemy:')) {
          const texture = sprite.slice('enemy:'.length);
          if (!texture) {
            add('warning', 'NPC 敌人贴图缺少纹理名：enemy:');
          } else if (hasCatalog) {
            const validEnemyTexture =
              (enemyTextures?.has(texture) ?? false) ||
              (atlasKeys?.has(texture) ?? false);
            if (!validEnemyTexture) {
              add('warning', `NPC 敌人贴图纹理不存在：${texture}`);
            }
          } else if (!sprites.has(sprite)) {
            add('warning', `NPC 贴图未在角色/敌人素材中登记：${sprite}`);
          }
        } else if (hasCatalog) {
          const validTexture = spriteTextures
            ? spriteTextures.has(sprite)
            : sprites.has(sprite);
          if (!validTexture) {
            add('warning', `NPC 贴图资源不存在：${sprite}`);
          }
        } else if (!sprites.has(sprite)) {
          add('warning', `NPC 贴图未在角色/敌人素材中登记：${sprite}`);
        }
      }
      const animation = getObjectString(object, 'animation');
      if (animation && animations && !animations.has(animation)) {
        add('warning', `NPC 动画不存在：${animation}`);
      }
      const frame = getObjectString(object, 'frame').trim();
      if (frame && atlasFrames) {
        const texture = sprite.startsWith('enemy:')
          ? sprite.slice('enemy:'.length)
          : sprite;
        const isAtlas =
          (atlasKeys?.has(texture) ?? false) ||
          Object.prototype.hasOwnProperty.call(atlasFrames, texture);
        if (isAtlas) {
          const frames = atlasFrames[texture] ?? [];
          if (!frames.includes(frame)) {
            add('warning', `NPC 图集帧不存在：${frame}（贴图 ${texture}）`);
          }
        } else {
          add('warning', `NPC frame 仅适用于图集贴图：${sprite || '(空)'}`);
        }
      }
      const schedule = getObjectString(object, 'schedule');
      if (schedule && !isValidNpcSchedule(schedule)) {
        add('warning', `NPC 日程无法识别：${schedule}`);
      }
      const activeHours = getObjectString(object, 'activeHours');
      if (activeHours && !isValidActiveHours(activeHours)) {
        add('error', `NPC 营业/出现时间格式无效：${activeHours}（示例 08:00-20:00）`);
      }
      const patrol = getObjectString(object, 'patrol');
      if (patrol && !isValidPatrolRoute(patrol)) {
        add('error', `NPC 巡逻路线格式无效：${patrol}（示例 10,12;18,12;18,18）`);
      } else if (patrol) {
        for (const token of patrol.split(/[;|]/)) {
          const parts = token.trim().split(',');
          const rawX = Number(parts[0]?.trim());
          const rawY = Number(parts[1]?.trim());
          if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) continue;
          if (rawX < 0 || rawY < 0 || rawX >= map.width || rawY >= map.height) {
            add('warning', `NPC 巡逻路点越界：${token.trim()}`);
          }
        }
      }
      const wanderRadius = getObjectNumber(object, 'wanderRadius', 0);
      if (wanderRadius < 0 || wanderRadius > 20) {
        add('warning', 'NPC 游荡半径应在 0–20 格之间');
      }
    } else if (object.type === 'chest') {
      const itemId = getObjectString(object, 'itemId');
      if (!itemId) {
        add('error', '宝箱未设置 itemId');
      } else if (!itemIds.has(itemId)) {
        add('error', `物品不存在：${itemId}`);
      }
      if (getObjectNumber(object, 'count', 1) < 1) {
        add('warning', '宝箱数量应至少为 1');
      }
    } else if (object.type === 'sign') {
      if (!getObjectString(object, 'text').trim()) {
        add('warning', '告示牌文本为空');
      }
    } else if (object.type === 'minigame') {
      const minigameId = getObjectString(object, 'minigameId').trim();
      if (!minigameId) {
        add('error', '小游戏对象未设置 minigameId');
      } else if (miniGameIds && !miniGameIds.has(minigameId)) {
        add('error', `小游戏不存在：${minigameId}`);
      }
      const hideFlag = getObjectString(object, 'hideFlag');
      if (hideFlag && !flags.has(hideFlag)) {
        add('warning', `hideFlag 未在内容包中出现：${hideFlag}`);
      }
      const sprite = getObjectString(object, 'sprite').trim();
      if (sprite && spriteTextures && !spriteTextures.has(sprite)) {
        add('warning', `小游戏贴图资源不存在：${sprite}`);
      }
    } else if (object.type === 'gather' || object.type === 'breakable') {
      const itemId = getObjectString(object, 'itemId');
      const label = object.type === 'gather' ? '采集点' : '可破坏物';
      if (!itemId) {
        add('error', `${label}未设置 itemId`);
      } else if (!itemIds.has(itemId)) {
        add('error', `${label}物品不存在：${itemId}`);
      }
      if (getObjectNumber(object, 'count', 1) < 1) {
        add('warning', `${label}数量应至少为 1`);
      }
      if (getObjectNumber(object, 'respawnMinutes', 360) < 0) {
        add('warning', `${label}刷新时间不能为负数`);
      }
      const weather = getObjectString(object, 'requiresWeather').trim();
      if (weather) {
        for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
          if (weatherIds.size > 0 && !weatherIds.has(weatherId)) {
            add('warning', `${label}限定天气不存在：${weatherId}`);
          }
        }
      }
      for (const flagField of ['requiresFlag', 'revealFlag', 'hideFlag'] as const) {
        const flag = getObjectString(object, flagField);
        if (flag && !flags.has(flag)) {
          add('warning', `${label} ${flagField} 未在内容包中出现：${flag}`);
        }
      }
      const sprite = getObjectString(object, 'sprite').trim();
      if (sprite && spriteTextures && !spriteTextures.has(sprite)) {
        add('warning', `${label}贴图资源不存在：${sprite}`);
      }
    } else if (object.type === 'waystone') {
      for (const flagField of ['requiresFlag', 'revealFlag', 'hideFlag'] as const) {
        const flag = getObjectString(object, flagField);
        if (flag && !flags.has(flag)) {
          add('warning', `传送石 ${flagField} 未在内容包中出现：${flag}`);
        }
      }
      const weather = getObjectString(object, 'requiresWeather').trim();
      if (weather) {
        for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
          if (weatherIds.size > 0 && !weatherIds.has(weatherId)) {
            add('warning', `传送石限定天气不存在：${weatherId}`);
          }
        }
      }
      const sprite = getObjectString(object, 'sprite').trim();
      if (sprite && spriteTextures && !spriteTextures.has(sprite)) {
        add('warning', `传送石贴图资源不存在：${sprite}`);
      }
    } else if (object.type === 'secret') {
      const itemId = getObjectString(object, 'itemId').trim();
      if (itemId && !itemIds.has(itemId)) {
        add('error', `隐藏之处奖励物品不存在：${itemId}`);
      }
      if (getObjectNumber(object, 'count', 1) < 1) {
        add('warning', '隐藏之处物品数量应至少为 1');
      }
      const weather = getObjectString(object, 'requiresWeather').trim();
      if (weather) {
        for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
          if (weatherIds.size > 0 && !weatherIds.has(weatherId)) {
            add('warning', `隐藏之处限定天气不存在：${weatherId}`);
          }
        }
      }
      for (const flagField of ['requiresFlag', 'revealFlag', 'hideFlag', 'flag'] as const) {
        const flag = getObjectString(object, flagField);
        if (flag && !flags.has(flag)) {
          add('warning', `隐藏之处 ${flagField} 未在内容包中出现：${flag}`);
        }
      }
      const sprite = getObjectString(object, 'sprite').trim();
      if (sprite && spriteTextures && !spriteTextures.has(sprite)) {
        add('warning', `隐藏之处贴图资源不存在：${sprite}`);
      }
    } else if (object.type === 'field_enemy') {
      const encounterId = getObjectString(object, 'encounterId').trim();
      if (!encounterId) {
        add('error', '明雷敌人未设置 encounterId');
      } else if (!encounterIds.has(encounterId)) {
        add('error', `明雷敌人遭遇不存在：${encounterId}`);
      }
      const spriteRaw = getObjectString(object, 'sprite').trim();
      if (!spriteRaw) {
        add('warning', '明雷敌人未设置贴图 sprite');
      } else if (spriteRaw.startsWith('enemy:')) {
        const texture = spriteRaw.slice('enemy:'.length);
        if (!texture) {
          add('warning', '明雷敌人贴图缺少纹理名：enemy:');
        } else if (hasCatalog) {
          const valid =
            (enemyTextures?.has(texture) ?? false) ||
            (atlasKeys?.has(texture) ?? false);
          if (!valid) add('warning', `明雷敌人贴图纹理不存在：${texture}`);
        } else if (!sprites.has(spriteRaw)) {
          add('warning', `明雷敌人贴图未登记：${spriteRaw}`);
        }
      } else if (hasCatalog) {
        const valid = spriteTextures ? spriteTextures.has(spriteRaw) : sprites.has(spriteRaw);
        if (!valid) add('warning', `明雷敌人贴图资源不存在：${spriteRaw}`);
      } else if (!sprites.has(spriteRaw)) {
        add('warning', `明雷敌人贴图未登记：${spriteRaw}`);
      }
      if (getObjectNumber(object, 'sightRadius', 4) < 1) {
        add('warning', '明雷敌人视野半径必须大于 0');
      }
      if (getObjectNumber(object, 'chaseRadius', 6) < 1) {
        add('warning', '明雷敌人追击半径必须大于 0');
      }
      if (getObjectNumber(object, 'respawnMinutes', 60) < 0) {
        add('warning', '明雷敌人刷新时间不能为负数');
      }
      const patrol = getObjectString(object, 'patrol');
      if (patrol && !isValidPatrolRoute(patrol)) {
        add('error', `明雷敌人巡逻路线格式无效：${patrol}`);
      }
      const weather = getObjectString(object, 'requiresWeather').trim();
      if (weather) {
        for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
          if (weatherIds.size > 0 && !weatherIds.has(weatherId)) {
            add('warning', `明雷敌人限定天气不存在：${weatherId}`);
          }
        }
      }
      for (const flagField of ['revealFlag', 'hideFlag'] as const) {
        const flag = getObjectString(object, flagField);
        if (flag && !flags.has(flag)) {
          add('warning', `明雷敌人 ${flagField} 未在内容包中出现：${flag}`);
        }
      }
    } else if (object.type === 'area_trigger') {
      const cutsceneId = getObjectString(object, 'cutsceneId').trim();
      const encounterId = getObjectString(object, 'encounterId').trim();
      const flag = getObjectString(object, 'flag').trim();
      const text = getObjectString(object, 'text').trim();
      if (!cutsceneId && !encounterId && !flag && !text) {
        add('warning', '区域事件没有配置演出、战斗、旗帜或文本效果');
      }
      if (cutsceneId && cutsceneIds.size > 0 && !cutsceneIds.has(cutsceneId)) {
        add('error', `区域事件演出不存在：${cutsceneId}`);
      }
      if (encounterId && !encounterIds.has(encounterId)) {
        add('error', `区域事件遭遇不存在：${encounterId}`);
      }
      const weather = getObjectString(object, 'requiresWeather').trim();
      if (weather) {
        for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
          if (weatherIds.size > 0 && !weatherIds.has(weatherId)) {
            add('warning', `区域事件限定天气不存在：${weatherId}`);
          }
        }
      }
      for (const flagField of ['requiresFlag', 'revealFlag', 'hideFlag', 'flag'] as const) {
        const current = getObjectString(object, flagField);
        if (current && !flags.has(current)) {
          add('warning', `区域事件 ${flagField} 未在内容包中出现：${current}`);
        }
      }
    } else if (object.type === 'transition') {
      const targetMap = getObjectString(object, 'targetMap');
      const targetSpawn = getObjectString(object, 'targetSpawn');
      if (!targetMap) {
        add('error', '传送区域未设置 targetMap');
      } else {
        const target = maps.get(targetMap);
        if (!target) {
          add('error', `目标地图不存在：${targetMap}`);
        } else if (!targetSpawn) {
          add('error', `未设置 ${targetMap} 的 targetSpawn`);
        } else if (!target.spawns.includes(targetSpawn)) {
          add('error', `目标地图 ${targetMap} 没有出生点：${targetSpawn}`);
        }
      }
      const requiresFlag = getObjectString(object, 'requiresFlag');
      if (requiresFlag && !flags.has(requiresFlag)) {
        add('warning', `requiresFlag 未在内容包中出现：${requiresFlag}`);
      }
    } else if (object.type === 'spawn') {
      if (!object.name.trim()) {
        add('error', '出生点必须有名称');
      }
    } else if (
      object.type !== 'savepoint' &&
      object.type !== 'spring' &&
      object.type !== 'gather' &&
      object.type !== 'breakable' &&
      object.type !== 'waystone' &&
      object.type !== 'secret' &&
      object.type !== 'area_trigger' &&
      object.type !== 'field_enemy'
    ) {
      add('warning', `未知对象类型：${object.type || '(空)'}`);
    }
  }

  for (const [name, count] of names) {
    if (name && count > 1) {
      issues.push({
        severity: 'error',
        objectName: name,
        message: `对象名重复 ${count} 次：${name}`,
      });
    }
  }
  // 可达性仅为 warning：不阻塞已有合法地图保存。
  const reachability =
    precomputedReachability ?? analyzeMapReachability(map);
  issues.push(...validateMapReachability(map, reachability));
  return issues;
}
