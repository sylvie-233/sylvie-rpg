/** Tiled JSON 与编辑器状态的共享类型。 */

import type { MapMeta } from '@sylvie/types';

export type { MapMeta };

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
  | 'select'
  | 'object';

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
  sprites: string[];
}

export type MapIssueSeverity = 'error' | 'warning';

export interface MapValidationIssue {
  severity: MapIssueSeverity;
  objectId?: number;
  objectName?: string;
  message: string;
}

export interface EditorBootstrap {
  maps: MapFile[];
  metaList: MapMeta[];
  tilesetMeta: TilesetMeta;
  references: MapEditorReferences;
}
