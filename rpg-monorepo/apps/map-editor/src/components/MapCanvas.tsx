'use client';

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import {
  cellsBetween,
  clamp,
  isTileLayer,
  normalizeTileSelection,
  npcPreviewBounds,
  objectLayer,
  objectTypeDef,
  tileSize,
} from '@/lib/map-utils';
import type { EditorApi } from '@/lib/use-editor';

interface MapCanvasProps {
  editor: EditorApi;
  tilesetImageUrl: string;
}

type DragState =
  | {
      mode: 'pan';
      startClientX: number;
      startClientY: number;
      panX: number;
      panY: number;
      zoom: number;
    }
  | { mode: 'paint'; lastX: number; lastY: number }
  | { mode: 'collision'; lastX: number; lastY: number }
  | { mode: 'paste'; lastX: number; lastY: number }
  | { mode: 'tile-select'; startX: number; startY: number; endX: number; endY: number }
  | {
      mode: 'rect';
      startX: number;
      startY: number;
      endX: number;
      endY: number;
    }
  | { mode: 'object'; id: number; offsetX: number; offsetY: number };

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

export function MapCanvas({ editor, tilesetImageUrl }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const spaceRef = useRef(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [imageReady, setImageReady] = useState(false);
  const [rectPreview, setRectPreview] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);

  const {
    map,
    view,
    setView,
    setViewport,
    setCursor,
    cursor,
    tool,
    activeLayer,
    showGrid,
    showCollision,
    showObjects,
    selectedObjectId,
    tileSelection,
    clipboard,
    pasteMode,
    setShowCollision,
    ...actions
  } = editor;

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      setImageReady(true);
    };
    image.onerror = () => {
      imageRef.current = null;
      setImageReady(false);
    };
    image.src = tilesetImageUrl;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [tilesetImageUrl]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return undefined;
    }
    const update = (width: number, height: number): void => {
      const nextWidth = Math.max(1, Math.floor(width));
      const nextHeight = Math.max(1, Math.floor(height));
      setCanvasSize({ width: nextWidth, height: nextHeight });
      setViewport({ width: nextWidth, height: nextHeight });
    };
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        update(rect.width, rect.height);
      }
    });
    observer.observe(element);
    const rect = element.getBoundingClientRect();
    update(rect.width, rect.height);
    return () => {
      observer.disconnect();
    };
  }, [setViewport]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.code !== 'Space' || isEditableTarget(event.target)) {
        return;
      }
      if (!spaceRef.current) {
        spaceRef.current = true;
        setSpaceDown(true);
      }
      event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code === 'Space') {
        spaceRef.current = false;
        setSpaceDown(false);
      }
    };
    const onBlur = (): void => {
      spaceRef.current = false;
      setSpaceDown(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;
      const worldX = (mouseX - view.panX) / view.zoom;
      const worldY = (mouseY - view.panY) / view.zoom;
      const nextZoom = clamp(
        view.zoom * Math.exp(-event.deltaY * 0.0015),
        0.15,
        6,
      );
      setView({
        zoom: nextZoom,
        panX: mouseX - worldX * nextZoom,
        panY: mouseY - worldY * nextZoom,
      });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [setView, view.panX, view.panY, view.zoom]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvasSize.width <= 0 || canvasSize.height <= 0) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.floor(canvasSize.width * dpr));
    const pixelHeight = Math.max(1, Math.floor(canvasSize.height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, canvasSize.width, canvasSize.height);
    context.fillStyle = '#090c12';
    context.fillRect(0, 0, canvasSize.width, canvasSize.height);

    const size = tileSize(map);
    const mapWidth = map.width * size;
    const mapHeight = map.height * size;

    context.save();
    context.translate(view.panX, view.panY);
    context.scale(view.zoom, view.zoom);
    context.imageSmoothingEnabled = false;

    context.fillStyle = '#111722';
    context.fillRect(0, 0, mapWidth, mapHeight);

    const startX = Math.max(
      0,
      Math.floor(-view.panX / (view.zoom * size)),
    );
    const startY = Math.max(
      0,
      Math.floor(-view.panY / (view.zoom * size)),
    );
    const endX = Math.min(
      map.width - 1,
      Math.ceil((canvasSize.width - view.panX) / (view.zoom * size)),
    );
    const endY = Math.min(
      map.height - 1,
      Math.ceil((canvasSize.height - view.panY) / (view.zoom * size)),
    );

    const image = imageRef.current;
    const tileset = map.tilesets[0];
    if (image && imageReady && tileset) {
      const firstgid = tileset.firstgid;
      const columns = tileset.columns;
      const tw = tileset.tilewidth;
      const th = tileset.tileheight;
      for (const layer of map.layers) {
        if (!isTileLayer(layer) || layer.name === 'collision') {
          continue;
        }
        if (layer.visible === false) {
          continue;
        }
        context.globalAlpha = layer.opacity ?? 1;
        for (let y = startY; y <= endY; y += 1) {
          for (let x = startX; x <= endX; x += 1) {
            const gid = layer.data[y * map.width + x] ?? 0;
            if (gid <= 0) {
              continue;
            }
            const index = gid - firstgid;
            if (index < 0 || index >= tileset.tilecount) {
              continue;
            }
            const sx = (index % columns) * tw + (tileset.margin ?? 0);
            const sy = Math.floor(index / columns) * th + (tileset.margin ?? 0);
            context.drawImage(
              image,
              sx,
              sy,
              tw,
              th,
              x * size,
              y * size,
              size,
              size,
            );
          }
        }
      }
      context.globalAlpha = 1;
    }

    if (showCollision) {
      const collision = map.layers.find(
        (layer) => isTileLayer(layer) && layer.name === 'collision',
      );
      if (collision && isTileLayer(collision)) {
        context.fillStyle = 'rgba(255, 82, 82, 0.34)';
        for (let y = startY; y <= endY; y += 1) {
          for (let x = startX; x <= endX; x += 1) {
            if ((collision.data[y * map.width + x] ?? 0) > 0) {
              context.fillRect(x * size, y * size, size, size);
            }
          }
        }
        context.strokeStyle = 'rgba(255, 120, 120, 0.55)';
        context.lineWidth = 1 / view.zoom;
        for (let y = startY; y <= endY; y += 1) {
          for (let x = startX; x <= endX; x += 1) {
            if ((collision.data[y * map.width + x] ?? 0) > 0) {
              context.strokeRect(
                x * size + 1 / view.zoom,
                y * size + 1 / view.zoom,
                size - 2 / view.zoom,
                size - 2 / view.zoom,
              );
            }
          }
        }
      }
    }

    if (showGrid && view.zoom >= 0.28) {
      context.strokeStyle = 'rgba(255, 255, 255, 0.075)';
      context.lineWidth = 1 / view.zoom;
      context.beginPath();
      for (let x = startX; x <= endX + 1; x += 1) {
        context.moveTo(x * size, startY * size);
        context.lineTo(x * size, (endY + 1) * size);
      }
      for (let y = startY; y <= endY + 1; y += 1) {
        context.moveTo(startX * size, y * size);
        context.lineTo((endX + 1) * size, y * size);
      }
      context.stroke();
    }

    const layer = objectLayer(map);
    if (showObjects && layer && layer.visible !== false) {
      for (const object of layer.objects) {
        const def = objectTypeDef(object.type);
        const selected = object.id === selectedObjectId;
        if (object.type === 'transition' && object.point) {
          // 点传送在运行时按所在格 1×1 区域触发，绘制实际格虚线避免误解
          const tileX = Math.floor(object.x / size);
          const tileY = Math.floor(object.y / size);
          context.save();
          context.setLineDash([4 / view.zoom, 3 / view.zoom]);
          context.strokeStyle = selected ? '#ffffff' : def.color;
          context.lineWidth = 1.4 / view.zoom;
          context.strokeRect(
            tileX * size + 1 / view.zoom,
            tileY * size + 1 / view.zoom,
            size - 2 / view.zoom,
            size - 2 / view.zoom,
          );
          context.restore();
        }
        const preview =
          object.type === 'npc' ? npcPreviewBounds(object, size) : null;
        if (preview) {
          context.fillStyle = selected
            ? 'rgba(121, 192, 255, 0.24)'
            : 'rgba(121, 192, 255, 0.12)';
          context.fillRect(preview.x, preview.y, preview.width, preview.height);
          context.strokeStyle = selected ? '#ffffff' : 'rgba(121, 192, 255, 0.8)';
          context.lineWidth = (selected ? 2.2 : 1.2) / view.zoom;
          context.strokeRect(preview.x, preview.y, preview.width, preview.height);
        }
        if (object.point) {
          const radius = Math.max(5, 7 / view.zoom);
          context.beginPath();
          context.arc(object.x, object.y, radius, 0, Math.PI * 2);
          context.fillStyle = selected ? 'rgba(255, 255, 255, 0.28)' : 'rgba(9, 12, 18, 0.55)';
          context.fill();
          context.lineWidth = (selected ? 2.4 : 1.6) / view.zoom;
          context.strokeStyle = selected ? '#ffffff' : def.color;
          context.stroke();
          context.beginPath();
          context.moveTo(object.x - radius * 0.55, object.y);
          context.lineTo(object.x + radius * 0.55, object.y);
          context.moveTo(object.x, object.y - radius * 0.55);
          context.lineTo(object.x, object.y + radius * 0.55);
          context.stroke();
        } else {
          context.fillStyle = 'rgba(9, 12, 18, 0.25)';
          context.fillRect(object.x, object.y, object.width, object.height);
          context.lineWidth = (selected ? 2.4 : 1.6) / view.zoom;
          context.strokeStyle = selected ? '#ffffff' : def.color;
          context.strokeRect(object.x, object.y, object.width, object.height);
          context.fillStyle = def.color;
          context.globalAlpha = 0.18;
          context.fillRect(object.x, object.y, object.width, object.height);
          context.globalAlpha = 1;
        }
        if (view.zoom >= 0.42 || selected) {
          const label = object.name || def.label;
          context.font = `${11 / view.zoom}px "Microsoft YaHei", "PingFang SC", sans-serif`;
          context.textBaseline = 'bottom';
          context.lineWidth = 3 / view.zoom;
          context.strokeStyle = 'rgba(3, 6, 10, 0.88)';
          context.strokeText(label, object.x + 9 / view.zoom, object.y - 6 / view.zoom);
          context.fillStyle = selected ? '#ffffff' : '#d7dee8';
          context.fillText(label, object.x + 9 / view.zoom, object.y - 6 / view.zoom);
        }
      }
    }

    if (tileSelection) {
      const selX = tileSelection.x * size;
      const selY = tileSelection.y * size;
      const selWidth = tileSelection.width * size;
      const selHeight = tileSelection.height * size;
      context.fillStyle = 'rgba(230, 180, 80, 0.16)';
      context.fillRect(selX, selY, selWidth, selHeight);
      context.lineWidth = 2 / view.zoom;
      context.strokeStyle = 'rgba(255, 209, 102, 0.95)';
      context.strokeRect(
        selX + 1 / view.zoom,
        selY + 1 / view.zoom,
        selWidth - 2 / view.zoom,
        selHeight - 2 / view.zoom,
      );
      const label = `选区 ${tileSelection.width}×${tileSelection.height}`;
      context.font = `${11 / view.zoom}px "Microsoft YaHei", "PingFang SC", sans-serif`;
      context.textBaseline = 'bottom';
      context.lineWidth = 3 / view.zoom;
      context.strokeStyle = 'rgba(3, 6, 10, 0.88)';
      context.strokeText(label, selX + 4 / view.zoom, selY - 4 / view.zoom);
      context.fillStyle = '#ffd166';
      context.fillText(label, selX + 4 / view.zoom, selY - 4 / view.zoom);
    }

    if (pasteMode && clipboard && cursor) {
      const previewTileset = map.tilesets[0];
      context.save();
      for (let cy = 0; cy < clipboard.height; cy += 1) {
        for (let cx = 0; cx < clipboard.width; cx += 1) {
          const tx = cursor.x + cx;
          const ty = cursor.y + cy;
          if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
            continue;
          }
          const gid = clipboard.data[cy * clipboard.width + cx] ?? 0;
          if (gid <= 0) {
            context.fillStyle = 'rgba(126, 231, 135, 0.08)';
            context.fillRect(tx * size, ty * size, size, size);
            continue;
          }
          const tileIndex = gid - (previewTileset?.firstgid ?? 1);
          if (
            image &&
            imageReady &&
            previewTileset &&
            tileIndex >= 0 &&
            tileIndex < previewTileset.tilecount
          ) {
            const sx =
              (tileIndex % previewTileset.columns) * previewTileset.tilewidth +
              (previewTileset.margin ?? 0);
            const sy =
              Math.floor(tileIndex / previewTileset.columns) * previewTileset.tileheight +
              (previewTileset.margin ?? 0);
            context.globalAlpha = 0.58;
            context.drawImage(
              image,
              sx,
              sy,
              previewTileset.tilewidth,
              previewTileset.tileheight,
              tx * size,
              ty * size,
              size,
              size,
            );
            context.globalAlpha = 1;
          } else {
            context.fillStyle = 'rgba(126, 231, 135, 0.35)';
            context.fillRect(tx * size, ty * size, size, size);
          }
        }
      }
      const clipLeft = cursor.x * size;
      const clipTop = cursor.y * size;
      const clipWidth = clipboard.width * size;
      const clipHeight = clipboard.height * size;
      context.fillStyle = 'rgba(126, 231, 135, 0.08)';
      context.fillRect(clipLeft, clipTop, clipWidth, clipHeight);
      context.lineWidth = 1.8 / view.zoom;
      context.strokeStyle = 'rgba(126, 231, 135, 0.95)';
      context.strokeRect(
        clipLeft + 0.5 / view.zoom,
        clipTop + 0.5 / view.zoom,
        clipWidth - 1 / view.zoom,
        clipHeight - 1 / view.zoom,
      );
      context.restore();
    }

    if (cursor) {
      context.fillStyle = 'rgba(255, 214, 102, 0.12)';
      context.fillRect(cursor.x * size, cursor.y * size, size, size);
      context.lineWidth = 1.6 / view.zoom;
      context.strokeStyle = 'rgba(255, 214, 102, 0.9)';
      context.strokeRect(
        cursor.x * size + 0.5 / view.zoom,
        cursor.y * size + 0.5 / view.zoom,
        size - 1 / view.zoom,
        size - 1 / view.zoom,
      );
    }

    if (rectPreview) {
      const left = Math.min(rectPreview.startX, rectPreview.endX);
      const right = Math.max(rectPreview.startX, rectPreview.endX);
      const top = Math.min(rectPreview.startY, rectPreview.endY);
      const bottom = Math.max(rectPreview.startY, rectPreview.endY);
      context.fillStyle = 'rgba(121, 192, 255, 0.2)';
      context.fillRect(
        left * size,
        top * size,
        (right - left + 1) * size,
        (bottom - top + 1) * size,
      );
      context.lineWidth = 1.6 / view.zoom;
      context.strokeStyle = 'rgba(121, 192, 255, 0.95)';
      context.strokeRect(
        left * size + 0.5 / view.zoom,
        top * size + 0.5 / view.zoom,
        (right - left + 1) * size - 1 / view.zoom,
        (bottom - top + 1) * size - 1 / view.zoom,
      );
    }

    context.lineWidth = 2 / view.zoom;
    context.strokeStyle = 'rgba(139, 148, 158, 0.65)';
    context.strokeRect(0, 0, mapWidth, mapHeight);
    context.restore();
  }, [
    canvasSize,
    clipboard,
    cursor,
    imageReady,
    map,
    pasteMode,
    rectPreview,
    selectedObjectId,
    showCollision,
    showGrid,
    showObjects,
    tileSelection,
    view,
  ]);

  const screenToTile = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): { x: number; y: number; worldX: number; worldY: number } => {
    const rect = event.currentTarget.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;
    const worldX = (screenX - view.panX) / view.zoom;
    const worldY = (screenY - view.panY) / view.zoom;
    const size = tileSize(map);
    return {
      x: Math.floor(worldX / size),
      y: Math.floor(worldY / size),
      worldX,
      worldY,
    };
  };

  const setCursorFromEvent = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): { x: number; y: number; worldX: number; worldY: number } => {
    const cell = screenToTile(event);
    if (cell.x >= 0 && cell.y >= 0 && cell.x < map.width && cell.y < map.height) {
      setCursor({ x: cell.x, y: cell.y });
    } else {
      setCursor(null);
    }
    return cell;
  };

  const onPointerDown = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const cell = setCursorFromEvent(event);
    if (event.button === 1 || spaceRef.current) {
      dragRef.current = {
        mode: 'pan',
        startClientX: event.clientX,
        startClientY: event.clientY,
        panX: view.panX,
        panY: view.panY,
        zoom: view.zoom,
      };
      return;
    }
    if (event.button !== 0) {
      return;
    }
    if (cell.x < 0 || cell.y < 0 || cell.x >= map.width || cell.y >= map.height) {
      return;
    }
    if (tool === 'tile-select') {
      if (pasteMode) {
        if (!clipboard) {
          return;
        }
        if (!actions.beginStroke()) {
          actions.notify('当前图层已锁定或不可绘制，无法粘贴');
          return;
        }
        actions.pasteClipboardAt(cell.x, cell.y, false);
        dragRef.current = { mode: 'paste', lastX: cell.x, lastY: cell.y };
        return;
      }
      dragRef.current = {
        mode: 'tile-select',
        startX: cell.x,
        startY: cell.y,
        endX: cell.x,
        endY: cell.y,
      };
      setRectPreview({
        startX: cell.x,
        startY: cell.y,
        endX: cell.x,
        endY: cell.y,
      });
      return;
    }
    if (tool === 'select') {
      const hit = actions.hitTest(cell.worldX, cell.worldY, view.zoom);
      if (hit) {
        actions.selectObject(hit.id);
        actions.beginObjectDrag(hit.id);
        const size = tileSize(map);
        let offsetX = 0;
        let offsetY = 0;
        if (!hit.point) {
          const objectTileX = Math.floor(hit.x / size);
          const objectTileY = Math.floor(hit.y / size);
          const widthTiles = Math.max(1, Math.round(hit.width / size));
          const heightTiles = Math.max(1, Math.round(hit.height / size));
          offsetX = clamp(cell.x - objectTileX, 0, Math.max(0, widthTiles - 1));
          offsetY = clamp(cell.y - objectTileY, 0, Math.max(0, heightTiles - 1));
        }
        dragRef.current = { mode: 'object', id: hit.id, offsetX, offsetY };
      } else {
        actions.selectObject(null);
      }
      return;
    }
    if (tool === 'object') {
      actions.placeObject(editor.objectType, cell.x, cell.y);
      return;
    }
    if (tool === 'picker') {
      actions.pickAt(cell.x, cell.y);
      return;
    }
    if (tool === 'fill') {
      actions.fillAt(cell.x, cell.y);
      return;
    }
    if (tool === 'rect') {
      dragRef.current = {
        mode: 'rect',
        startX: cell.x,
        startY: cell.y,
        endX: cell.x,
        endY: cell.y,
      };
      setRectPreview({
        startX: cell.x,
        startY: cell.y,
        endX: cell.x,
        endY: cell.y,
      });
      return;
    }
    if (tool === 'collision') {
      if (!actions.beginStroke()) {
        return;
      }
      actions.toggleCollisionAt(cell.x, cell.y);
      dragRef.current = { mode: 'collision', lastX: cell.x, lastY: cell.y };
      return;
    }
    if (!actions.beginStroke()) {
      return;
    }
    actions.paintAt(cell.x, cell.y);
    dragRef.current = { mode: 'paint', lastX: cell.x, lastY: cell.y };
  };

  const onPointerMove = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): void => {
    const cell = setCursorFromEvent(event);
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    if (drag.mode === 'pan') {
      setView({
        zoom: drag.zoom,
        panX: drag.panX + event.clientX - drag.startClientX,
        panY: drag.panY + event.clientY - drag.startClientY,
      });
      return;
    }
    if (drag.mode === 'object') {
      if (cell.x >= 0 && cell.y >= 0 && cell.x < map.width && cell.y < map.height) {
        const targetX = clamp(cell.x - drag.offsetX, 0, Math.max(0, map.width - 1));
        const targetY = clamp(cell.y - drag.offsetY, 0, Math.max(0, map.height - 1));
        actions.moveObject(drag.id, targetX, targetY);
      }
      return;
    }
    if (drag.mode === 'rect' || drag.mode === 'tile-select') {
      const clampedX = clamp(cell.x, 0, map.width - 1);
      const clampedY = clamp(cell.y, 0, map.height - 1);
      drag.endX = clampedX;
      drag.endY = clampedY;
      setRectPreview({
        startX: drag.startX,
        startY: drag.startY,
        endX: clampedX,
        endY: clampedY,
      });
      return;
    }
    if (
      cell.x < 0 ||
      cell.y < 0 ||
      cell.x >= map.width ||
      cell.y >= map.height
    ) {
      return;
    }
    if (drag.lastX === cell.x && drag.lastY === cell.y) {
      return;
    }
    const path = cellsBetween(drag.lastX, drag.lastY, cell.x, cell.y).slice(1);
    drag.lastX = cell.x;
    drag.lastY = cell.y;
    for (const step of path) {
      if (
        step.x < 0 ||
        step.y < 0 ||
        step.x >= map.width ||
        step.y >= map.height
      ) {
        continue;
      }
      if (drag.mode === 'paint') {
        actions.paintAt(step.x, step.y);
      } else if (drag.mode === 'collision') {
        actions.toggleCollisionAt(step.x, step.y);
      } else if (drag.mode === 'paste') {
        actions.pasteClipboardAt(step.x, step.y, false);
      }
    }
  };

  const endDrag = (commit: boolean): void => {
    const drag = dragRef.current;
    if (commit && drag?.mode === 'rect') {
      actions.rectFill(drag.startX, drag.startY, drag.endX, drag.endY);
    }
    if (commit && drag?.mode === 'tile-select') {
      const rect = normalizeTileSelection(
        drag.startX,
        drag.startY,
        drag.endX,
        drag.endY,
        map.width,
        map.height,
      );
      actions.setTileSelection(rect);
      if (rect) {
        actions.notify(`已选择 ${rect.width} × ${rect.height} 图块区域`);
      }
    }
    dragRef.current = null;
    setRectPreview(null);
  };

  const onPointerUp = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    endDrag(true);
  };

  const onPointerCancel = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    // pointercancel 不应提交矩形填充或新选区
    endDrag(false);
  };

  const cursorStyle = spaceDown
    ? 'grab'
    : tool === 'select'
      ? 'default'
      : tool === 'picker'
        ? 'copy'
        : tool === 'object'
          ? 'cell'
          : tool === 'tile-select' && pasteMode
            ? 'copy'
            : 'crosshair';

  return (
    <div className="editor-canvas-wrap" ref={containerRef}>
      <canvas
        ref={canvasRef}
        className="editor-canvas"
        style={{ cursor: cursorStyle }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={() => {
          if (!dragRef.current) {
            setCursor(null);
          }
        }}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div className="canvas-hint">
        <span>空格 / 中键拖动平移</span>
        <span>滚轮缩放</span>
        <span>当前图层：{activeLayer}</span>
        {tileSelection ? (
          <span>
            选区：{tileSelection.width} × {tileSelection.height}
          </span>
        ) : null}
        {pasteMode && clipboard ? (
          <span>
            粘贴：{clipboard.width} × {clipboard.height} · Esc 取消
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className={`canvas-collision-toggle${showCollision ? ' active' : ''}`}
        onClick={() => setShowCollision(!showCollision)}
      >
        碰撞显示
      </button>
    </div>
  );
}
