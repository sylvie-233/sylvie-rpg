/** Tiled JSON 与编辑器状态的共享类型。 */

import type { DialogueDef, MapMeta } from '@sylvie/types';

export type { DialogueDef, MapMeta };

export type TiledPropertyValue = string | number | boolean;

export interface TiledProperty {
  name: string;
  type: 'string' | 'int' | 'float' | 'bool';
  value: TiledPropertyValue;
}

export interface TiledTilesetTile {
  id: number;
  properties?: TiledProperty[];
}

export interface TiledTileset {
  firstgid: number;
  name: string;
  image: string;
  imagewidth: number;
  imageheight: number;
  tilewidth: number;
  tileheight: number;
  tilecount: number;
  columns: number;
  margin?: number;
  spacing?: number;
  tiles?: TiledTilesetTile[];
}

export interface TiledObject {
  id: number;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  point?: boolean;
  rotation?: number;
  visible?: boolean;
  properties?: TiledProperty[];
}

interface TiledLayerBase {
  id: number;
  name: string;
  visible?: boolean;
  locked?: boolean;
  opacity?: number;
  x?: number;
  y?: number;
}

export interface TiledTileLayer extends TiledLayerBase {
  type: 'tilelayer';
  width: number;
  height: number;
  data: number[];
}

export interface TiledObjectLayer extends TiledLayerBase {
  type: 'objectgroup';
  objects: TiledObject[];
  draworder?: string;
}

export type TiledLayer = TiledTileLayer | TiledObjectLayer;

export interface TiledMap {
  type: 'map';
  version: string;
  tiledversion?: string;
  orientation: 'orthogonal';
  renderorder?: string;
  compressionlevel?: number;
  infinite?: boolean;
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  nextlayerid: number;
  nextobjectid: number;
  layers: TiledLayer[];
  tilesets: TiledTileset[];
  properties?: TiledProperty[];
}

export interface TilesetMetaTile {
  index: number;
  name: string;
  solid: boolean;
}

export interface TilesetMeta {
  name: string;
  image: string;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  tileCount: number;
  tiles: TilesetMetaTile[];
}

export type BrushSize = 1 | 2 | 3;

export type EditorTool =
  | 'brush'
  | 'eraser'
  | 'rect'
  | 'fill'
  | 'picker'
  | 'collision'
  | 'tile-select'
  | 'select'
  | 'object';

/** 矩形图块选区，坐标为图块格且宽高均为正数。 */
export interface TileRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 图块剪贴板快照；0 表示空图块，粘贴时会按原样覆盖目标区域。 */
export interface TileClipboard {
  width: number;
  height: number;
  data: number[];
  /** 复制来源图层名，仅用于界面提示 */
  sourceLayer?: string;
}

export interface ToolDef {
  id: EditorTool;
  label: string;
  shortcut: string;
  hint: string;
}

export type ObjectFieldKind = 'text' | 'textarea' | 'number' | 'bool' | 'select';

export interface ObjectFieldDef {
  key: string;
  label: string;
  kind: ObjectFieldKind;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  /** 属性未设置时显示的默认值（与运行时默认一致） */
  defaultValue?: number;
  options?: { value: string; label: string }[];
}

export interface ObjectTypeDef {
  type: string;
  label: string;
  color: string;
  point: boolean;
  defaults: Record<string, TiledPropertyValue>;
  fields: ObjectFieldDef[];
}

export interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface CursorTile {
  x: number;
  y: number;
}

export interface MapFile {
  fileName: string;
  map: TiledMap;
}

export interface MapReferenceOption {
  id: string;
  name: string;
  detail?: string;
}

export interface MapReferenceMap {
  id: string;
  name: string;
  spawns: string[];
}

export interface MapEditorReferences {
  dialogues: MapReferenceOption[];
  items: MapReferenceOption[];
  encounters: MapReferenceOption[];
  maps: MapReferenceMap[];
  flags: string[];
  enemies: MapReferenceOption[];
  characters: MapReferenceOption[];
  /** 所有可填写的 NPC sprite 值（纹理名与 enemy:<texture>） */
  sprites: string[];
  /** 普通 PNG 纹理（角色/敌人）与图集 key */
  spriteTextures?: string[];
  characterTextures?: string[];
  enemyTextures?: string[];
  atlasKeys?: string[];
  /** 运行时动画 key：图集 <atlas>-<animation> 与角色 <char>-walk-* */
  animations?: string[];
  /** 图集 key → 有效帧名列表 */
  atlasFrames?: Record<string, string[]>;
  /** 可选小游戏定义 */
  miniGames?: MapReferenceOption[];
  /** 可选天气定义（requiresWeather 校验与补全） */
  weathers?: MapReferenceOption[];
  /** 可选剧情演出定义（区域事件引用） */
  cutscenes?: MapReferenceOption[];
}

export type MapIssueSeverity = 'error' | 'warning';

export interface MapValidationIssue {
  severity: MapIssueSeverity;
  objectId?: number;
  objectName?: string;
  message: string;
}

/** 页面加载时的文件版本指纹，用于保存时的乐观并发校验。 */
export interface EditorVersions {
  /** maps.json 的内容版本，缺失时为 missing */
  metaVersion: string;
  /** 地图文件名（含 .json）→ 地图文件内容版本 */
  mapFiles: Record<string, string>;
}

export interface EditorBootstrap {
  maps: MapFile[];
  metaList: MapMeta[];
  tilesetMeta: TilesetMeta;
  references: MapEditorReferences;
  versions: EditorVersions;
  /** 当前 dialogues.json 内容，供客户端实时构建跨地图连接图谱 */
  dialogues: Record<string, DialogueDef>;
  /** 当前编辑的游戏目录 slug（用于界面展示 contents/<game>/... 路径） */
  projectGame?: string;
}
