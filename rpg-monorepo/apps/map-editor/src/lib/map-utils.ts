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
  TilesetMeta,
  ToolDef,
} from './types';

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
  { id: 'select', label: '选择', shortcut: 'V', hint: '选择并拖动对象' },
  { id: 'object', label: '对象', shortcut: 'O', hint: '点击放置所选对象' },
];

const NPC_FIELDS: ObjectFieldDef[] = [
  { key: 'name', label: '显示名', kind: 'text', placeholder: '村民' },
  { key: 'dialogue', label: '对话 ID', kind: 'text', placeholder: 'guard' },
  {
    key: 'sprite',
    label: '贴图',
    kind: 'text',
    placeholder: 'villager / enemy:slime',
  },
  { key: 'solid', label: '阻挡玩家', kind: 'bool' },
  { key: 'hideFlag', label: '隐藏旗帜', kind: 'text', placeholder: '可选' },
  {
    key: 'schedule',
    label: '出现时段',
    kind: 'select',
    options: [
      { value: 'always', label: '始终出现' },
      { value: 'day', label: '白天出现' },
      { value: 'night', label: '夜间出现' },
      { value: 'dawn,night', label: '黎明与夜晚' },
    ],
  },
  { key: 'animation', label: '动画 key', kind: 'text', placeholder: 'future-visitor-idle' },
  { key: 'displayHeight', label: '显示高度 px', kind: 'number', min: 0, max: 4096, step: 1 },
  { key: 'scale', label: '缩放（优先）', kind: 'number', min: 0, max: 10, step: 0.01 },
  { key: 'originY', label: '原点 Y', kind: 'number', min: 0, max: 1, step: 0.1 },
  { key: 'offsetY', label: 'Y 偏移 px', kind: 'number', min: -512, max: 512, step: 1 },
];

const TRANSITION_FIELDS: ObjectFieldDef[] = [
  { key: 'targetMap', label: '目标地图', kind: 'text', placeholder: 'forest' },
  { key: 'targetSpawn', label: '目标出生点', kind: 'text', placeholder: 'from_village' },
  { key: 'requiresFlag', label: '需要旗帜', kind: 'text', placeholder: '可选' },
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
    type: 'transition',
    label: '传送区域',
    color: '#ffa657',
    point: false,
    defaults: {
      targetMap: '',
      targetSpawn: '',
      requiresFlag: '',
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

/** 依据普通图层的阻挡图块重建单格碰撞。 */
export function syncCollisionAt(map: TiledMap, tx: number, ty: number): void {
  const collision = findTileLayer(map, 'collision');
  if (!collision) {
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

export function pickGidAt(map: TiledMap, tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
    return 0;
  }
  const index = ty * map.width + tx;
  const layers = [...tileLayers(map)].reverse();
  for (const layer of layers) {
    const gid = layer.data[index] ?? 0;
    if (gid > 0) {
      return gid;
    }
  }
  return 0;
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
  if (!layer) {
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
  const baseGid = tileset.firstgid + Math.max(0, baseTileIndex);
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
        data: new Array<number>(width * height).fill(0),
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

/** 校验地图对象对对话、物品、地图、出生点、旗帜与贴图的引用。 */
export function validateMapContent(
  map: TiledMap,
  references: MapEditorReferences,
  mapMeta?: MapMeta,
): MapValidationIssue[] {
  const issues: MapValidationIssue[] = [];
  const layer = objectLayer(map);
  const encounterIds = new Set(references.encounters.map((entry) => entry.id));
  if (mapMeta) {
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
  const dialogueIds = new Set(references.dialogues.map((entry) => entry.id));
  const itemIds = new Set(references.items.map((entry) => entry.id));
  const flags = new Set(references.flags);
  const sprites = new Set(references.sprites);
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
      const sprite = getObjectString(object, 'sprite', 'villager');
      if (sprite && !sprites.has(sprite)) {
        add('warning', `NPC 贴图未在角色/敌人素材中登记：${sprite}`);
      }
      const schedule = getObjectString(object, 'schedule');
      if (schedule) {
        const valid = schedule
          .split(',')
          .every((part) =>
            ['always', 'day', 'night', 'dawn', 'dusk'].includes(part.trim().toLowerCase()),
          );
        if (!valid) {
          add('warning', `NPC 日程无法识别：${schedule}`);
        }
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
      object.type !== 'spring'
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
  return issues;
}
