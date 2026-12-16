'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { MapMeta } from '@sylvie/types';

import {
  analyzeMapReachability,
  buildMapGraph,
} from './map-analysis';
import type {
  MapGraph,
  MapReachabilityResult,
} from './map-analysis';
import {
  anySolidGid,
  applyTransitionSize,
  clamp,
  clearTileRegion,
  cloneMap,
  copyTileRegion,
  createMap,
  createObject,
  cutTileRegion,
  deleteObject,
  duplicateObject,
  paintBrush,
  findObject,
  findTileLayer,
  floodFill,
  gidFromTileIndex,
  HISTORY_LIMIT,
  hitTestObject,
  isObjectLayer,
  isTileLayer,
  MAX_ZOOM,
  MIN_ZOOM,
  moveMapLayer,
  moveObjectToTile,
  objectLayer,
  objectTypeDef,
  paintCell,
  paintRect,
  parseMapJson,
  pasteTileClipboard,
  pickTileAt,
  resizeMap,
  setObjectProperty,
  tileIndexFromGid,
  tileSize,
  transitionTiles,
  validateMapContent,
  type CreateMapOptions,
} from './map-utils';
import type {
  BrushSize,
  DialogueDef,
  EditorTool,
  MapEditorReferences,
  MapFile,
  MapValidationIssue,
  ObjectTypeDef,
  TiledLayer,
  TiledMap,
  TiledObject,
  TiledPropertyValue,
  TileClipboard,
  TileRect,
  TilesetMeta,
  TilesetMetaTile,
  ViewportSize,
  ViewState,
} from './types';

const DEFAULT_COLLISION_TILE = 'collision';
const EMPTY_DIALOGUES: Record<string, DialogueDef> = {};

function baseId(fileName: string): string {
  return fileName.replace(/\.json$/i, '');
}

function defaultMeta(fileName: string, map: TiledMap): MapMeta {
  const id = baseId(fileName);
  return {
    id,
    name: id,
    width: map.width,
    height: map.height,
    safe: false,
    encounterRate: 0,
    encounters: [],
  };
}

function metaForMap(
  fileName: string,
  map: TiledMap,
  metaList: MapMeta[],
): MapMeta {
  const id = baseId(fileName);
  const found = metaList.find((entry) => entry.id === id);
  const base = found ?? defaultMeta(fileName, map);
  return { ...base, width: map.width, height: map.height };
}

/** 撤销/重做恢复地图后，若当前激活图层已不存在则回退到可绘制图块层。 */
function fallbackActiveLayer(map: TiledMap, current: string): string {
  if (map.layers.some((layer) => layer.name === current)) {
    return current;
  }
  return (
    map.layers.find(
      (layer) => isTileLayer(layer) && layer.name !== DEFAULT_COLLISION_TILE,
    )?.name ??
    map.layers.find(isTileLayer)?.name ??
    'ground'
  );
}

interface InitialState {
  maps: MapFile[];
  metaList: MapMeta[];
  fileName: string;
  map: TiledMap;
  mapMeta: MapMeta;
  dirty: boolean;
}

function buildInitialState(
  initialMaps: MapFile[],
  initialMetaList: MapMeta[],
  tilesetMeta: TilesetMeta,
): InitialState {
  const maps = [...initialMaps].sort((left, right) =>
    left.fileName.localeCompare(right.fileName),
  );
  const preferred =
    maps.find((entry) => entry.fileName === 'village.json') ?? maps[0];
  if (preferred) {
    const map = preferred.map;
    return {
      maps,
      metaList: initialMetaList,
      fileName: preferred.fileName,
      map,
      mapMeta: metaForMap(preferred.fileName, map, initialMetaList),
      dirty: false,
    };
  }
  const map = createMap({
    width: 30,
    height: 20,
    baseTileIndex: 0,
    meta: tilesetMeta,
  });
  const fileName = 'new-map.json';
  return {
    maps,
    metaList: initialMetaList,
    fileName,
    map,
    mapMeta: defaultMeta(fileName, map),
    dirty: true,
  };
}

interface NewMapInput {
  fileName: string;
  width: number;
  height: number;
  baseTileIndex: number;
  name: string;
}

export interface EditorApi {
  maps: MapFile[];
  metaList: MapMeta[];
  map: TiledMap;
  mapMeta: MapMeta;
  fileName: string;
  dirty: boolean;
  tool: EditorTool;
  brushSize: BrushSize;
  activeLayer: string;
  selectedTile: number;
  selectedTileMeta: TilesetMetaTile | null;
  objectType: string;
  objectTypeDef: ObjectTypeDef;
  selectedObjectId: number | null;
  selectedObject: TiledObject | null;
  tileSelection: TileRect | null;
  clipboard: TileClipboard | null;
  pasteMode: boolean;
  view: ViewState;
  viewport: ViewportSize;
  showGrid: boolean;
  showCollision: boolean;
  showObjects: boolean;
  canUndo: boolean;
  canRedo: boolean;
  message: string;
  cursor: { x: number; y: number } | null;
  tilesetMeta: TilesetMeta;
  references: MapEditorReferences;
  issues: MapValidationIssue[];
  /** 当前地图的可达性分析结果（随地图编辑实时更新） */
  reachability: MapReachabilityResult;
  /** 跨地图连接图谱（包含当前地图未保存修改） */
  mapGraph: MapGraph;
  setTool: (tool: EditorTool) => void;
  setBrushSize: (size: BrushSize) => void;
  setActiveLayer: (name: string) => void;
  setSelectedTile: (index: number) => void;
  setObjectType: (type: string) => void;
  setView: (view: ViewState) => void;
  setViewport: (viewport: ViewportSize) => void;
  zoomBy: (factor: number) => void;
  fitView: () => void;
  setShowGrid: (value: boolean) => void;
  setShowCollision: (value: boolean) => void;
  setShowObjects: (value: boolean) => void;
  setCursor: (tile: { x: number; y: number } | null) => void;
  beginStroke: () => boolean;
  paintAt: (tx: number, ty: number) => void;
  toggleCollisionAt: (tx: number, ty: number) => void;
  fillAt: (tx: number, ty: number) => void;
  rectFill: (x1: number, y1: number, x2: number, y2: number) => void;
  pickAt: (tx: number, ty: number) => void;
  setTileSelection: (rect: TileRect | null) => void;
  clearTileSelection: () => void;
  copySelection: () => boolean;
  cutSelection: () => boolean;
  clearSelectedTiles: () => boolean;
  enterPasteMode: () => boolean;
  exitPasteMode: () => void;
  pasteClipboardAt: (tx: number, ty: number, recordHistory?: boolean) => boolean;
  placeObject: (type: string, tx: number, ty: number) => void;
  beginObjectDrag: (id: number) => void;
  moveObject: (id: number, tx: number, ty: number) => void;
  selectObject: (id: number | null) => void;
  setObjectName: (id: number, name: string) => void;
  setObjectField: (id: number, name: string, value: TiledPropertyValue) => void;
  setObjectSize: (id: number, widthTiles: number, heightTiles: number) => void;
  deleteSelectedObject: () => void;
  duplicateSelectedObject: () => void;
  undo: () => void;
  redo: () => void;
  updateMapMeta: (patch: Partial<MapMeta>) => void;
  resizeCurrentMap: (width: number, height: number) => void;
  toggleLayerVisible: (name: string) => void;
  toggleLayerLocked: (name: string) => void;
  addTileLayer: () => void;
  removeLayer: (name: string) => void;
  moveLayer: (name: string, delta: number) => void;
  loadFile: (file: MapFile) => void;
  importMap: (text: string, fileName: string) => void;
  createNewMap: (input: NewMapInput) => void;
  markSaved: (fileName: string, map: TiledMap, meta: MapMeta) => void;
  notify: (text: string) => void;
  hitTest: (worldX: number, worldY: number, zoom: number) => TiledObject | null;
  transitionSize: (object: TiledObject) => { width: number; height: number };
}

export function useEditor(
  initialMaps: MapFile[],
  initialMetaList: MapMeta[],
  tilesetMeta: TilesetMeta,
  references: MapEditorReferences,
  initialDialogues: Record<string, DialogueDef> = EMPTY_DIALOGUES,
): EditorApi {
  const [initial] = useState(() =>
    buildInitialState(initialMaps, initialMetaList, tilesetMeta),
  );
  const [maps, setMaps] = useState<MapFile[]>(initial.maps);
  const [metaList, setMetaList] = useState<MapMeta[]>(initial.metaList);
  const [map, setMap] = useState<TiledMap>(initial.map);
  const [mapMeta, setMapMeta] = useState<MapMeta>(initial.mapMeta);
  const [fileName, setFileName] = useState(initial.fileName);
  const [dirty, setDirty] = useState(initial.dirty);
  const [tool, setToolState] = useState<EditorTool>('brush');
  const [brushSize, setBrushSize] = useState<BrushSize>(1);
  const [activeLayer, setActiveLayerState] = useState('ground');
  const [selectedTile, setSelectedTile] = useState(0);
  const [objectType, setObjectType] = useState('npc');
  const [selectedObjectId, setSelectedObjectId] = useState<number | null>(null);
  const [tileSelection, setTileSelectionState] = useState<TileRect | null>(null);
  const [clipboard, setClipboard] = useState<TileClipboard | null>(null);
  const [pasteMode, setPasteMode] = useState(false);
  const [view, setViewState] = useState<ViewState>({ zoom: 1, panX: 0, panY: 0 });
  const [viewport, setViewportState] = useState<ViewportSize>({ width: 0, height: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [showCollision, setShowCollision] = useState(true);
  const [showObjects, setShowObjects] = useState(true);
  const [undoStack, setUndoStack] = useState<TiledMap[]>([]);
  const [redoStack, setRedoStack] = useState<TiledMap[]>([]);
  const [message, setMessage] = useState('');
  const [fitToken, setFitToken] = useState(0);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  const mapRef = useRef(map);
  const viewportRef = useRef(viewport);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const adoptMap = useCallback((next: TiledMap) => {
    mapRef.current = next;
    setMap(next);
    setDirty(true);
  }, []);

  const notify = useCallback((text: string) => {
    setMessage(text);
    if (messageTimer.current) {
      clearTimeout(messageTimer.current);
    }
    messageTimer.current = setTimeout(() => {
      setMessage('');
    }, 3500);
  }, []);

  useEffect(
    () => () => {
      if (messageTimer.current) {
        clearTimeout(messageTimer.current);
      }
    },
    [],
  );

  const pushHistory = useCallback(() => {
    const snapshot = cloneMap(mapRef.current);
    setUndoStack((stack) => [...stack.slice(-(HISTORY_LIMIT - 1)), snapshot]);
    setRedoStack([]);
  }, []);

  const applyMap = useCallback(
    (mutator: (draft: TiledMap) => boolean, recordHistory = true): boolean => {
      const next = cloneMap(mapRef.current);
      if (!mutator(next)) {
        return false;
      }
      if (recordHistory) {
        pushHistory();
      }
      adoptMap(next);
      return true;
    },
    [adoptMap, pushHistory],
  );

  useEffect(() => {
    mapRef.current = map;
  }, [map]);

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  const viewportWidth = viewport.width;
  const viewportHeight = viewport.height;

  // 打开地图或画布尺寸变化时自动适配视图。
  useEffect(() => {
    if (viewportWidth <= 0 || viewportHeight <= 0) {
      return;
    }
    const current = mapRef.current;
    const mapWidth = current.width * tileSize(current);
    const mapHeight = current.height * tileSize(current);
    const zoom = clamp(
      Math.min((viewportWidth - 64) / mapWidth, (viewportHeight - 64) / mapHeight),
      MIN_ZOOM,
      2,
    );
    setViewState({
      zoom,
      panX: (viewportWidth - mapWidth * zoom) / 2,
      panY: (viewportHeight - mapHeight * zoom) / 2,
    });
  }, [fitToken, viewportHeight, viewportWidth]);

  const fitView = useCallback(() => {
    setFitToken((value) => value + 1);
  }, []);

  const setView = useCallback((next: ViewState) => {
    setViewState({
      zoom: clamp(next.zoom, MIN_ZOOM, MAX_ZOOM),
      panX: next.panX,
      panY: next.panY,
    });
  }, []);

  const zoomBy = useCallback((factor: number) => {
    setViewState((previous) => {
      const zoom = clamp(previous.zoom * factor, MIN_ZOOM, MAX_ZOOM);
      const centerX = viewportRef.current.width / 2;
      const centerY = viewportRef.current.height / 2;
      const ratio = zoom / previous.zoom;
      return {
        zoom,
        panX: centerX - (centerX - previous.panX) * ratio,
        panY: centerY - (centerY - previous.panY) * ratio,
      };
    });
  }, []);

  const setViewport = useCallback((next: ViewportSize) => {
    setViewportState((previous) =>
      previous.width === next.width && previous.height === next.height
        ? previous
        : next,
    );
  }, []);

  const setTool = useCallback(
    (nextTool: EditorTool) => {
      const current = mapRef.current;
      setPasteMode(false);
      if (nextTool === 'object' || nextTool === 'select') {
        const layer = objectLayer(current);
        if (layer) {
          setActiveLayerState(layer.name);
        }
      } else if (nextTool === 'collision') {
        setActiveLayerState(DEFAULT_COLLISION_TILE);
      } else {
        const layer = current.layers.find((entry) => entry.name === activeLayer);
        if (!layer || isObjectLayer(layer)) {
          const fallback =
            current.layers.find(
              (entry) =>
                isTileLayer(entry) && entry.name !== DEFAULT_COLLISION_TILE,
            ) ?? findTileLayer(current, 'ground');
          setActiveLayerState(fallback?.name ?? 'ground');
        }
      }
      if (nextTool === 'tile-select') {
        setSelectedObjectId(null);
      }
      setToolState(nextTool);
    },
    [activeLayer],
  );

  const setActiveLayer = useCallback(
    (name: string) => {
      const layer = mapRef.current.layers.find((entry) => entry.name === name);
      if (!layer) {
        return;
      }
      if (activeLayer !== name) {
        setTileSelectionState(null);
      }
      setActiveLayerState(name);
      if (isObjectLayer(layer)) {
        setPasteMode(false);
        setToolState((previous) => (previous === 'object' ? previous : 'select'));
      } else {
        setToolState((previous) => {
          if (previous === 'select' || previous === 'object') {
            return 'brush';
          }
          // 切到非碰撞图层时同步退出碰撞工具，避免激活图层与绘制目标不一致或绕过锁定
          if (previous === 'collision' && layer.name !== DEFAULT_COLLISION_TILE) {
            return 'brush';
          }
          return previous;
        });
      }
      setSelectedObjectId(null);
    },
    [activeLayer],
  );

  const beginStroke = useCallback(() => {
    const layer = mapRef.current.layers.find((entry) => entry.name === activeLayer);
    if (!layer || !isTileLayer(layer) || layer.locked) {
      return false;
    }
    pushHistory();
    return true;
  }, [activeLayer, pushHistory]);

  const paintAt = useCallback(
    (tx: number, ty: number) => {
      const current = mapRef.current;
      const layer = current.layers.find((entry) => entry.name === activeLayer);
      if (!layer || layer.locked) {
        return;
      }
      let gid = 0;
      if (layer.name === DEFAULT_COLLISION_TILE) {
        gid = tool === 'eraser' ? 0 : anySolidGid(current);
      } else if (tool === 'eraser') {
        gid = 0;
      } else {
        gid = gidFromTileIndex(current, selectedTile);
      }
      const next = cloneMap(current);
      if (paintBrush(next, layer.name, tx, ty, gid, brushSize)) {
        adoptMap(next);
      }
    },
    [activeLayer, adoptMap, brushSize, selectedTile, tool],
  );

  const toggleCollisionAt = useCallback(
    (tx: number, ty: number) => {
      const current = mapRef.current;
      const collision = findTileLayer(current, DEFAULT_COLLISION_TILE);
      if (!collision || collision.locked) {
        return;
      }
      if (tx < 0 || ty < 0 || tx >= current.width || ty >= current.height) {
        return;
      }
      const index = ty * current.width + tx;
      if (index < 0 || index >= collision.data.length) {
        return;
      }
      const gid = (collision.data[index] ?? 0) > 0 ? 0 : anySolidGid(current);
      const next = cloneMap(current);
      if (paintCell(next, DEFAULT_COLLISION_TILE, tx, ty, gid)) {
        adoptMap(next);
      }
    },
    [adoptMap],
  );

  const fillAt = useCallback(
    (tx: number, ty: number) => {
      const layer = mapRef.current.layers.find((entry) => entry.name === activeLayer);
      if (!layer || layer.locked || isObjectLayer(layer)) {
        return;
      }
      const gid =
        layer.name === DEFAULT_COLLISION_TILE
          ? tool === 'eraser'
            ? 0
            : anySolidGid(mapRef.current)
          : tool === 'eraser'
            ? 0
            : gidFromTileIndex(mapRef.current, selectedTile);
      applyMap((draft) => floodFill(draft, layer.name, tx, ty, gid));
    },
    [activeLayer, applyMap, selectedTile, tool],
  );

  const rectFill = useCallback(
    (x1: number, y1: number, x2: number, y2: number) => {
      const layer = mapRef.current.layers.find((entry) => entry.name === activeLayer);
      if (!layer || layer.locked || isObjectLayer(layer)) {
        return;
      }
      const gid =
        layer.name === DEFAULT_COLLISION_TILE
          ? tool === 'eraser'
            ? 0
            : anySolidGid(mapRef.current)
          : tool === 'eraser'
            ? 0
            : gidFromTileIndex(mapRef.current, selectedTile);
      applyMap((draft) => paintRect(draft, layer.name, x1, y1, x2, y2, gid));
    },
    [activeLayer, applyMap, selectedTile, tool],
  );

  const pickAt = useCallback(
    (tx: number, ty: number) => {
      const current = mapRef.current;
      const picked = pickTileAt(current, tx, ty);
      if (!picked) {
        notify(`(${tx}, ${ty}) 没有可吸取的图块`);
        return;
      }
      const index = tileIndexFromGid(current, picked.gid);
      if (index < 0) {
        notify(`(${tx}, ${ty}) 没有可吸取的图块`);
        return;
      }
      setSelectedTile(index);
      setToolState('brush');
      setPasteMode(false);
      const currentLayer = current.layers.find((entry) => entry.name === activeLayer);
      if (
        !currentLayer ||
        !isTileLayer(currentLayer) ||
        currentLayer.name === DEFAULT_COLLISION_TILE ||
        currentLayer.visible === false ||
        currentLayer.locked
      ) {
        // 从碰撞层/对象层/隐藏层吸取后切回可绘制的普通图块层
        setActiveLayerState(picked.layerName);
      }
      const meta = tilesetMeta.tiles[index];
      notify(meta ? `已吸取 ${meta.name}${meta.solid ? '（阻挡）' : ''}` : '已吸取图块');
    },
    [activeLayer, notify, tilesetMeta],
  );

  const clearTileSelection = useCallback(() => {
    setTileSelectionState(null);
  }, []);

  const setTileSelection = useCallback((rect: TileRect | null) => {
    setTileSelectionState(rect);
  }, []);

  const ensureTileSelection = useCallback(():
    | { current: TiledMap; layerName: string; rect: TileRect }
    | null => {
    const current = mapRef.current;
    const layer = current.layers.find((entry) => entry.name === activeLayer);
    if (!layer || !isTileLayer(layer)) {
      notify('请先切换到图块图层');
      return null;
    }
    if (!tileSelection) {
      notify('请先用选区工具（M）选择图块区域');
      return null;
    }
    return { current, layerName: layer.name, rect: tileSelection };
  }, [activeLayer, notify, tileSelection]);

  const copySelection = useCallback((): boolean => {
    const selection = ensureTileSelection();
    if (!selection) {
      return false;
    }
    const copied = copyTileRegion(
      selection.current,
      selection.layerName,
      selection.rect,
    );
    if (!copied) {
      notify('选区超出地图范围');
      return false;
    }
    setClipboard(copied);
    notify(`已复制 ${copied.width} × ${copied.height} 选区`);
    return true;
  }, [ensureTileSelection, notify]);

  const cutSelection = useCallback((): boolean => {
    const selection = ensureTileSelection();
    if (!selection) {
      return false;
    }
    const layer = selection.current.layers.find(
      (entry) => entry.name === selection.layerName,
    );
    if (layer?.locked) {
      notify('图层已锁定，无法剪切');
      return false;
    }
    const holder: { clipboard: TileClipboard | null; changed: boolean } = {
      clipboard: null,
      changed: false,
    };
    applyMap((draft) => {
      const cut = cutTileRegion(draft, selection.layerName, selection.rect);
      if (!cut) {
        return false;
      }
      holder.clipboard = cut.clipboard;
      holder.changed = cut.changed;
      return cut.changed;
    });
    if (!holder.clipboard) {
      notify('选区超出地图范围');
      return false;
    }
    setClipboard(holder.clipboard);
    notify(
      holder.changed
        ? `已剪切 ${holder.clipboard.width} × ${holder.clipboard.height} 选区`
        : `已复制 ${holder.clipboard.width} × ${holder.clipboard.height} 选区`,
    );
    return true;
  }, [applyMap, ensureTileSelection, notify]);

  const clearSelectedTiles = useCallback((): boolean => {
    const selection = ensureTileSelection();
    if (!selection) {
      return false;
    }
    const layer = selection.current.layers.find(
      (entry) => entry.name === selection.layerName,
    );
    if (layer?.locked) {
      notify('图层已锁定，无法清除图块');
      return false;
    }
    const changed = applyMap((draft) =>
      clearTileRegion(draft, selection.layerName, selection.rect),
    );
    if (changed) {
      notify(`已清除 ${selection.rect.width} × ${selection.rect.height} 选区图块`);
    } else {
      notify('选区中没有可清除的图块');
    }
    return changed;
  }, [applyMap, ensureTileSelection, notify]);

  const enterPasteMode = useCallback((): boolean => {
    if (!clipboard) {
      notify('剪贴板为空，请先复制图块选区');
      return false;
    }
    const current = mapRef.current;
    let layer = current.layers.find((entry) => entry.name === activeLayer);
    if (!layer || !isTileLayer(layer)) {
      const fallback =
        current.layers.find(
          (entry) =>
            isTileLayer(entry) &&
            entry.name !== DEFAULT_COLLISION_TILE &&
            entry.visible !== false,
        ) ??
        findTileLayer(current, 'ground') ??
        findTileLayer(current, 'decor');
      if (!fallback) {
        notify('没有可粘贴的图块图层');
        return false;
      }
      setActiveLayerState(fallback.name);
      layer = fallback;
    }
    if (layer.locked) {
      notify('当前图层已锁定，无法粘贴');
      return false;
    }
    setSelectedObjectId(null);
    setToolState('tile-select');
    setPasteMode(true);
    notify(
      `粘贴 ${clipboard.width} × ${clipboard.height}：点击或拖动盖章，Esc 取消`,
    );
    return true;
  }, [activeLayer, clipboard, notify]);

  const exitPasteMode = useCallback(() => {
    setPasteMode(false);
  }, []);

  const pasteClipboardAt = useCallback(
    (tx: number, ty: number, recordHistory = true): boolean => {
      if (!clipboard) {
        return false;
      }
      const current = mapRef.current;
      const layer = current.layers.find((entry) => entry.name === activeLayer);
      if (!layer || !isTileLayer(layer) || layer.locked) {
        return false;
      }
      return applyMap(
        (draft) => pasteTileClipboard(draft, layer.name, clipboard, tx, ty),
        recordHistory,
      );
    },
    [activeLayer, applyMap, clipboard],
  );

  const selectObject = useCallback((id: number | null) => {
    setSelectedObjectId(id);
    if (id !== null) {
      const layer = objectLayer(mapRef.current);
      if (layer) {
        setActiveLayerState(layer.name);
      }
      setPasteMode(false);
      setToolState('select');
    }
  }, []);

  const placeObject = useCallback(
    (type: string, tx: number, ty: number) => {
      const current = mapRef.current;
      const layer = objectLayer(current);
      if (!layer || layer.locked) {
        notify('对象图层已锁定');
        return;
      }
      let createdId = 0;
      const ok = applyMap((draft) => {
        const created = createObject(draft, type, tx, ty);
        if (!created) {
          return false;
        }
        createdId = created.id;
        return true;
      });
      if (ok && createdId > 0) {
        setSelectedObjectId(createdId);
        setActiveLayerState(layer.name);
        notify(`已放置 ${objectTypeDef(type).label}`);
      }
    },
    [applyMap, notify],
  );

  const beginObjectDrag = useCallback(
    (id: number) => {
      const layer = objectLayer(mapRef.current);
      if (!layer || layer.locked || layer.visible === false) {
        return;
      }
      if (findObject(mapRef.current, id)) {
        pushHistory();
      }
    },
    [pushHistory],
  );

  const moveObject = useCallback(
    (id: number, tx: number, ty: number) => {
      const current = mapRef.current;
      const layer = objectLayer(current);
      if (!layer || layer.locked || layer.visible === false) {
        return;
      }
      const size = tileSize(current);
      applyMap((draft) => {
        const object = findObject(draft, id);
        if (!object) {
          return false;
        }
        const beforeX = object.x;
        const beforeY = object.y;
        moveObjectToTile(object, tx, ty, size);
        return object.x !== beforeX || object.y !== beforeY;
      }, false);
    },
    [applyMap],
  );

  const updateObject = useCallback(
    (id: number, mutator: (object: TiledObject) => boolean) => {
      const layer = objectLayer(mapRef.current);
      if (!layer || layer.locked) {
        notify('对象图层已锁定，解锁后才能编辑对象');
        return;
      }
      applyMap((draft) => {
        const object = findObject(draft, id);
        if (!object) {
          return false;
        }
        return mutator(object);
      });
    },
    [applyMap, notify],
  );

  const setObjectName = useCallback(
    (id: number, name: string) => {
      updateObject(id, (object) => {
        if (object.name === name) {
          return false;
        }
        object.name = name;
        return true;
      });
    },
    [updateObject],
  );

  const setObjectField = useCallback(
    (id: number, name: string, value: TiledPropertyValue) => {
      updateObject(id, (object) => {
        const previous = object.properties?.find((entry) => entry.name === name)?.value;
        if (previous === value) {
          return false;
        }
        setObjectProperty(object, name, value);
        return true;
      });
    },
    [updateObject],
  );

  const setObjectSize = useCallback(
    (id: number, widthTiles: number, heightTiles: number) => {
      const size = tileSize(mapRef.current);
      updateObject(id, (object) => {
        if (!objectTypeDef(object.type).point) {
          return applyTransitionSize(object, widthTiles, heightTiles, size);
        }
        const width = Math.max(1, Math.round(widthTiles)) * size;
        const height = Math.max(1, Math.round(heightTiles)) * size;
        if (object.width === width && object.height === height) {
          return false;
        }
        object.width = width;
        object.height = height;
        return true;
      });
    },
    [updateObject],
  );

  const deleteSelectedObject = useCallback(() => {
    if (selectedObjectId === null) {
      return;
    }
    const current = mapRef.current;
    const layer = objectLayer(current);
    if (!layer || layer.locked) {
      notify('对象图层已锁定');
      return;
    }
    if (applyMap((draft) => deleteObject(draft, selectedObjectId))) {
      setSelectedObjectId(null);
      notify('已删除对象');
    }
  }, [applyMap, notify, selectedObjectId]);

  const duplicateSelectedObject = useCallback(() => {
    if (selectedObjectId === null) {
      return;
    }
    const layer = objectLayer(mapRef.current);
    if (!layer || layer.locked) {
      notify('对象图层已锁定');
      return;
    }
    let createdId = 0;
    const ok = applyMap((draft) => {
      const copy = duplicateObject(draft, selectedObjectId);
      if (!copy) {
        return false;
      }
      createdId = copy.id;
      return true;
    });
    if (ok && createdId > 0) {
      setSelectedObjectId(createdId);
      notify('已复制对象');
    }
  }, [applyMap, notify, selectedObjectId]);

  const undo = useCallback(() => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) {
      return;
    }
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack([...redoStack, cloneMap(mapRef.current)]);
    mapRef.current = previous;
    setMap(previous);
    setActiveLayerState((current) => fallbackActiveLayer(previous, current));
    setDirty(true);
    setSelectedObjectId(null);
    setTileSelectionState(null);
    setPasteMode(false);
    notify('已撤销');
  }, [notify, redoStack, undoStack]);

  const redo = useCallback(() => {
    const next = redoStack[redoStack.length - 1];
    if (!next) {
      return;
    }
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack([...undoStack, cloneMap(mapRef.current)]);
    mapRef.current = next;
    setMap(next);
    setActiveLayerState((current) => fallbackActiveLayer(next, current));
    setDirty(true);
    setSelectedObjectId(null);
    setTileSelectionState(null);
    setPasteMode(false);
    notify('已重做');
  }, [notify, redoStack, undoStack]);

  const updateMapMeta = useCallback((patch: Partial<MapMeta>) => {
    setMapMeta((previous) => ({
      ...previous,
      ...patch,
      id: baseId(fileName),
      width: mapRef.current.width,
      height: mapRef.current.height,
    }));
    setDirty(true);
  }, [fileName]);

  const resizeCurrentMap = useCallback(
    (width: number, height: number) => {
      const nextWidth = Math.max(4, Math.round(width));
      const nextHeight = Math.max(4, Math.round(height));
      const current = mapRef.current;
      if (nextWidth === current.width && nextHeight === current.height) {
        return;
      }
      pushHistory();
      const next = resizeMap(current, nextWidth, nextHeight);
      adoptMap(next);
      setTileSelectionState(null);
      setPasteMode(false);
      setMapMeta((previous) => ({
        ...previous,
        width: nextWidth,
        height: nextHeight,
      }));
      fitView();
      notify(`地图尺寸已调整为 ${nextWidth} × ${nextHeight}`);
    },
    [adoptMap, fitView, notify, pushHistory],
  );

  const toggleLayerVisible = useCallback(
    (name: string) => {
      applyMap((draft) => {
        const layer = draft.layers.find((entry) => entry.name === name);
        if (!layer) {
          return false;
        }
        layer.visible = layer.visible === false;
        return true;
      }, false);
    },
    [applyMap],
  );

  const toggleLayerLocked = useCallback(
    (name: string) => {
      applyMap((draft) => {
        const layer = draft.layers.find((entry) => entry.name === name);
        if (!layer) {
          return false;
        }
        layer.locked = !layer.locked;
        return true;
      }, false);
    },
    [applyMap],
  );

  const addTileLayer = useCallback(() => {
    let createdName = '';
    applyMap((draft) => {
      const id = draft.nextlayerid;
      draft.nextlayerid += 1;
      createdName = `layer_${id}`;
      const layer: TiledLayer = {
        id,
        name: createdName,
        type: 'tilelayer',
        width: draft.width,
        height: draft.height,
        data: new Array<number>(draft.width * draft.height).fill(0),
        visible: true,
        opacity: 1,
        x: 0,
        y: 0,
      };
      const collisionIndex = draft.layers.findIndex(
        (entry) => isTileLayer(entry) && entry.name === DEFAULT_COLLISION_TILE,
      );
      draft.layers.splice(
        collisionIndex >= 0 ? collisionIndex : draft.layers.length,
        0,
        layer,
      );
      return true;
    });
    if (createdName) {
      setActiveLayerState(createdName);
      setToolState('brush');
      notify(`已添加图层 ${createdName}`);
    }
  }, [applyMap, notify]);

  const removeLayer = useCallback(
    (name: string) => {
      if (['ground', 'decor', DEFAULT_COLLISION_TILE, 'objects'].includes(name)) {
        notify('基础图层不可删除');
        return;
      }
      const ok = applyMap((draft) => {
        const index = draft.layers.findIndex(
          (entry) => entry.name === name && isTileLayer(entry),
        );
        if (index < 0) {
          return false;
        }
        draft.layers.splice(index, 1);
        return true;
      });
      if (ok) {
        if (activeLayer === name) {
          setActiveLayerState('ground');
          setToolState('brush');
          setTileSelectionState(null);
          setPasteMode(false);
        }
        notify(`已删除图层 ${name}`);
      }
    },
    [activeLayer, applyMap, notify],
  );

  const moveLayer = useCallback(
    (name: string, delta: number) => {
      const ok = applyMap((draft) => moveMapLayer(draft, name, delta));
      if (ok) {
        notify(`已${delta < 0 ? '上移' : '下移'}图层 ${name}`);
      }
    },
    [applyMap, notify],
  );

  const loadFile = useCallback(
    (file: MapFile) => {
      mapRef.current = file.map;
      setMap(file.map);
      setFileName(file.fileName);
      setMapMeta(metaForMap(file.fileName, file.map, metaList));
      setSelectedObjectId(null);
      setCursor(null);
      setUndoStack([]);
      setRedoStack([]);
      setDirty(false);
      setTileSelectionState(null);
      setPasteMode(false);
      setClipboard(null);
      setActiveLayerState('ground');
      setToolState('brush');
      setFitToken((value) => value + 1);
      notify(`已打开 ${file.fileName}`);
    },
    [metaList, notify],
  );

  const importMap = useCallback(
    (text: string, importName: string) => {
      try {
        const parsed = parseMapJson(text, tilesetMeta);
        const safeName = importName.endsWith('.json') ? importName : `${importName}.json`;
        mapRef.current = parsed;
        setMap(parsed);
        setFileName(safeName);
        setMapMeta(metaForMap(safeName, parsed, metaList));
        setSelectedObjectId(null);
        setCursor(null);
        setUndoStack([]);
        setRedoStack([]);
        setDirty(true);
        setTileSelectionState(null);
        setPasteMode(false);
        setClipboard(null);
        setToolState('brush');
        setActiveLayerState('ground');
        setFitToken((value) => value + 1);
        notify(`已导入 ${safeName}，保存后会写入内容包`);
      } catch (error) {
        notify(error instanceof Error ? error.message : '导入地图失败');
      }
    },
    [metaList, notify, tilesetMeta],
  );

  const createNewMap = useCallback(
    (input: NewMapInput) => {
      const safeName = input.fileName.endsWith('.json')
        ? input.fileName
        : `${input.fileName}.json`;
      const options: CreateMapOptions = {
        width: Math.max(4, Math.round(input.width)),
        height: Math.max(4, Math.round(input.height)),
        baseTileIndex: input.baseTileIndex,
        meta: tilesetMeta,
      };
      const next = createMap(options);
      mapRef.current = next;
      setMap(next);
      setFileName(safeName);
      setMapMeta({
        id: baseId(safeName),
        name: input.name.trim() || baseId(safeName),
        width: next.width,
        height: next.height,
        safe: false,
        encounterRate: 0,
        encounters: [],
      });
      setSelectedObjectId(null);
      setCursor(null);
      setUndoStack([]);
      setRedoStack([]);
      setDirty(true);
      setTileSelectionState(null);
      setPasteMode(false);
      setClipboard(null);
      setToolState('brush');
      setActiveLayerState('ground');
      setFitToken((value) => value + 1);
      notify(`已创建 ${safeName}`);
    },
    [notify, tilesetMeta],
  );

  const markSaved = useCallback(
    (savedFileName: string, savedMap: TiledMap, savedMeta: MapMeta) => {
      mapRef.current = savedMap;
      setMap(savedMap);
      setFileName(savedFileName);
      setMapMeta({ ...savedMeta, width: savedMap.width, height: savedMap.height });
      setDirty(false);
      setMaps((previous) => {
        const next = previous.filter((entry) => entry.fileName !== savedFileName);
        next.push({ fileName: savedFileName, map: savedMap });
        return next.sort((left, right) => left.fileName.localeCompare(right.fileName));
      });
      setMetaList((previous) => {
        const next = previous.filter((entry) => entry.id !== savedMeta.id);
        next.push({ ...savedMeta, width: savedMap.width, height: savedMap.height });
        return next.sort((left, right) => left.id.localeCompare(right.id));
      });
      notify(`已保存 ${savedFileName}`);
    },
    [notify],
  );

  const effectiveMaps = useMemo(() => {
    const current: MapFile = { fileName, map };
    const rest = maps.filter((entry) => entry.fileName !== fileName);
    return [...rest, current].sort((left, right) =>
      left.fileName.localeCompare(right.fileName),
    );
  }, [fileName, map, maps]);

  const effectiveMetaList = useMemo(() => {
    const currentId = baseId(fileName);
    const rest = metaList.filter((entry) => entry.id !== currentId);
    return [
      ...rest,
      { ...mapMeta, id: currentId, width: map.width, height: map.height },
    ].sort((left, right) => left.id.localeCompare(right.id));
  }, [fileName, map.height, map.width, mapMeta, metaList]);

  const effectiveReferences = useMemo(() => {
    const spawnsById = new Map<string, string[]>();
    for (const file of effectiveMaps) {
      const id = baseId(file.fileName);
      const spawns = (objectLayer(file.map)?.objects ?? [])
        .filter((object) => object.type === 'spawn' && object.name)
        .map((object) => object.name)
        .sort();
      spawnsById.set(id, spawns);
    }
    const currentId = baseId(fileName);
    const metaNameById = new Map(
      effectiveMetaList.map((entry) => [entry.id, entry.name]),
    );
    const mapsWithSpawns = references.maps.map((entry) => ({
      ...entry,
      name: metaNameById.get(entry.id) ?? entry.name,
      spawns: spawnsById.get(entry.id) ?? entry.spawns,
    }));
    if (!mapsWithSpawns.some((entry) => entry.id === currentId)) {
      mapsWithSpawns.push({
        id: currentId,
        name: mapMeta.name || currentId,
        spawns: spawnsById.get(currentId) ?? [],
      });
    }
    return { ...references, maps: mapsWithSpawns };
  }, [effectiveMaps, effectiveMetaList, fileName, mapMeta.name, references]);

  const reachability = useMemo(() => analyzeMapReachability(map), [map]);

  const issues = useMemo(
    () => validateMapContent(map, effectiveReferences, mapMeta, reachability),
    [map, mapMeta, effectiveReferences, reachability],
  );

  const mapGraph = useMemo(
    () =>
      buildMapGraph(effectiveMaps, effectiveMetaList, {
        dialogues: initialDialogues,
        references: effectiveReferences,
        initialMapId: 'village',
      }),
    [effectiveMaps, effectiveMetaList, initialDialogues, effectiveReferences],
  );

  const selectedObject = useMemo(
    () => (selectedObjectId === null ? null : findObject(map, selectedObjectId)),
    [map, selectedObjectId],
  );
  const selectedTileMeta = useMemo(
    () => tilesetMeta.tiles[selectedTile] ?? null,
    [selectedTile, tilesetMeta.tiles],
  );
  const objectTypeDefValue = useMemo(() => objectTypeDef(objectType), [objectType]);

  const hitTest = useCallback(
    (worldX: number, worldY: number, zoom: number) =>
      hitTestObject(mapRef.current, worldX, worldY, zoom),
    [],
  );

  const transitionSize = useCallback(
    (object: TiledObject) => transitionTiles(object, tileSize(mapRef.current)),
    [],
  );

  const setSelectedTileSafe = useCallback((index: number) => {
    setSelectedTile(Math.max(0, index));
  }, []);

  return {
    maps,
    metaList,
    map,
    mapMeta,
    fileName,
    dirty,
    tool,
    brushSize,
    activeLayer,
    selectedTile,
    selectedTileMeta,
    objectType,
    objectTypeDef: objectTypeDefValue,
    selectedObjectId,
    selectedObject,
    tileSelection,
    clipboard,
    pasteMode,
    view,
    viewport,
    showGrid,
    showCollision,
    showObjects,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    message,
    cursor,
    tilesetMeta,
    references: effectiveReferences,
    issues,
    reachability,
    mapGraph,
    setTool,
    setBrushSize,
    setActiveLayer,
    setSelectedTile: setSelectedTileSafe,
    setObjectType,
    setView,
    setViewport,
    zoomBy,
    fitView,
    setShowGrid,
    setShowCollision,
    setShowObjects,
    setCursor,
    beginStroke,
    paintAt,
    toggleCollisionAt,
    fillAt,
    rectFill,
    pickAt,
    setTileSelection,
    clearTileSelection,
    copySelection,
    cutSelection,
    clearSelectedTiles,
    enterPasteMode,
    exitPasteMode,
    pasteClipboardAt,
    placeObject,
    beginObjectDrag,
    moveObject,
    selectObject,
    setObjectName,
    setObjectField,
    setObjectSize,
    deleteSelectedObject,
    duplicateSelectedObject,
    undo,
    redo,
    updateMapMeta,
    resizeCurrentMap,
    toggleLayerVisible,
    toggleLayerLocked,
    addTileLayer,
    removeLayer,
    moveLayer,
    loadFile,
    importMap,
    createNewMap,
    markSaved,
    notify,
    hitTest,
    transitionSize,
  };
}
