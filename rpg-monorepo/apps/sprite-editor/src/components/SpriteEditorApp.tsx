'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { strToU8, zipSync } from 'fflate';

import type { AtlasAnimationSettings } from '@sylvie/rpg-content-tools';

import type { AtlasReference } from '@/lib/atlas-references';
import { frameToPngDataUrl } from '@/lib/media-extract';
import { SequenceStudio } from '@/components/SequenceStudio';
import type { StudioMakerPayload } from '@/components/SequenceStudio';
import type {
  AtlasLibraryEntry,
  AtlasLibraryResponse,
  AtlasProjectInfo,
  AtlasSaveResponse,
} from '@/lib/atlas-types';
import {
  MAX_GRID_FRAMES,
  animationSequence,
  animationSettingLoops,
  buildAtlasJson,
  detectSpriteRegions,
  gridFrameCount,
  gridFrames,
  groupAnimations,
  packFrames,
  packFramesCompact,
  parseAtlasPackingMeta,
  placeFrame,
  reorderItems,
  resolveAnimationOnionSkin,
  sanitizeFrameName,
  uniqueFrameNames,
  validateAtlasDocument,
} from '@/lib/sprite-model';
import type {
  AtlasPackMode,
  AtlasPackingMeta,
  PackedAtlas,
  SpriteAnchor,
  SpriteFrame,
  SpriteRect,
} from '@/lib/sprite-model';

type Mode = 'slice' | 'make' | 'studio';
type SliceMethod = 'grid' | 'auto';

interface LoadedImage {
  id: string;
  name: string;
  url: string;
  image: HTMLImageElement;
  width: number;
  height: number;
}

interface SliceFrameView extends SpriteFrame {
  /** 用户输入 / 源文件名，未经清洗与去重 */
  rawName: string;
}

interface AnimationDraft {
  id: string;
  /** 用户输入的动画名；导出时会做 sanitize 与去重 */
  name: string;
  /** 以帧 id 引用成员，帧改名/重排不会丢失成员关系 */
  frameIds: string[];
  frameRate: string;
  repeat: string;
  yoyo: boolean;
  /** 自动推导的动画在帧重排时继续跟随当前导出帧顺序 */
  autoOrder: boolean;
}

interface ResolvedAnimationData {
  animations: Record<string, string[]>;
  settings: AtlasAnimationSettings;
  finalNames: string[];
}

interface SliceSettings {
  frameWidth: string;
  frameHeight: string;
  offsetX: string;
  offsetY: string;
  gapX: string;
  gapY: string;
  columns: string;
  rows: string;
  prefix: string;
}

interface AutoSettings {
  alphaThreshold: string;
  minWidth: string;
  minHeight: string;
  padding: string;
  connectivity: '4' | '8';
}

const DEFAULT_GRID: SliceSettings = {
  frameWidth: '32',
  frameHeight: '32',
  offsetX: '0',
  offsetY: '0',
  gapX: '0',
  gapY: '0',
  columns: '',
  rows: '',
  prefix: 'frame',
};

const DEFAULT_AUTO: AutoSettings = {
  alphaThreshold: '1',
  minWidth: '4',
  minHeight: '4',
  padding: '0',
  connectivity: '8',
};

const ANCHOR_OPTIONS: ReadonlyArray<{ value: SpriteAnchor; label: string }> = [
  { value: 'top-left', label: '左上角（Aseprite）' },
  { value: 'top-center', label: '顶部居中' },
  { value: 'center', label: '居中' },
  { value: 'bottom-center', label: '底部居中' },
  { value: 'bottom-left', label: '左下角' },
];

const ANCHOR_LABELS: Record<SpriteAnchor, string> = {
  'top-left': '左上角',
  'top-center': '顶部居中',
  center: '居中',
  'bottom-center': '底部居中',
  'bottom-left': '左下角',
};

function numberValue(value: string, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bytesFromDataUrl(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function positiveFieldNumber(value: string, fallback: number): number {
  if (!value.trim()) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** 可选的宽度限制：空白或非法值按未填写（自动）处理，有效正数向上取整。 */
function optionalPositiveField(value: string): number | undefined {
  if (!value.trim()) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.max(1, Math.round(parsed)) : undefined;
}

function isOptionalWidthFieldInvalid(value: string): boolean {
  return value.trim() !== '' && optionalPositiveField(value) === undefined;
}

function packingOptionFor(
  packed: PackedAtlas,
  layout: AtlasPackMode,
): { packing?: AtlasPackingMeta } {
  if (layout !== 'compact') {
    return {};
  }
  return {
    packing: {
      mode: 'compact',
      padding: packed.padding,
      ...(packed.layout?.maxWidth !== undefined
        ? { maxWidth: packed.layout.maxWidth }
        : {}),
    },
  };
}

function repeatFieldNumber(value: string, fallback = -1): number {
  if (!value.trim()) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && Number.isInteger(parsed) && parsed >= -1
    ? parsed
    : fallback;
}

function deriveAutoAnimationDrafts(
  frames: { id: string; name: string }[],
  frameRate: number,
): AnimationDraft[] {
  const groups = groupAnimations(frames.map((frame) => frame.name));
  const idByName = new Map(frames.map((frame) => [frame.name, frame.id]));
  return Object.entries(groups).map(([name, names]) => ({
    id: `auto-${name}`,
    name,
    frameIds: names
      .map((frameName) => idByName.get(frameName))
      .filter((id): id is string => id !== undefined),
    frameRate: String(frameRate),
    repeat: '-1',
    yoyo: false,
    autoOrder: true,
  }));
}

function resolveAnimationData(
  drafts: AnimationDraft[],
  exportFrames: { id: string; name: string }[],
): ResolvedAnimationData {
  const byId = new Map(exportFrames.map((frame) => [frame.id, frame]));
  const exportIndex = new Map(exportFrames.map((frame, index) => [frame.id, index]));
  const finalNames = uniqueFrameNames(
    drafts.map((draft) => draft.name || 'animation'),
  );
  const animations: Record<string, string[]> = {};
  const settings: AtlasAnimationSettings = {};
  drafts.forEach((draft, index) => {
    const finalName = finalNames[index] ?? `animation_${index}`;
    let ids = draft.frameIds.filter((id) => byId.has(id));
    if (draft.autoOrder) {
      ids = [...ids].sort(
        (left, right) => (exportIndex.get(left) ?? 0) - (exportIndex.get(right) ?? 0),
      );
    }
    // 成员全部被排除或尚未添加时，不把空动画与孤立的 animationSettings 写入图集。
    if (ids.length === 0) {
      return;
    }
    animations[finalName] = ids.map((id) => byId.get(id)!.name);
    settings[finalName] = {
      frameRate: positiveFieldNumber(draft.frameRate, 8),
      repeat: repeatFieldNumber(draft.repeat, -1),
      yoyo: draft.yoyo,
    };
  });
  return { animations, settings, finalNames };
}

function draftDisplayedMemberIds(
  draft: AnimationDraft,
  exportFrames: { id: string }[],
): string[] {
  const available = new Set(exportFrames.map((frame) => frame.id));
  const ids = draft.frameIds.filter((id) => available.has(id));
  if (!draft.autoOrder) {
    return ids;
  }
  const order = new Map(exportFrames.map((frame, index) => [frame.id, index]));
  return [...ids].sort((left, right) => (order.get(left) ?? 0) - (order.get(right) ?? 0));
}

function loadImageUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法读取图片数据'));
    image.src = url;
  });
}

function formatReference(reference: AtlasReference): string {
  if (reference.kind === 'map') {
    const objectLabel = reference.objectName
      ? `${reference.objectName}${reference.objectType ? `（${reference.objectType}）` : ''}`
      : '(未命名对象)';
    const uses = reference.uses.map((use) => {
      if (use === 'animation') {
        return `动画 ${reference.animation ?? reference.animationName ?? ''}`;
      }
      if (use === 'frame') {
        return `帧 ${reference.frame ?? ''}`;
      }
      return '图集';
    });
    return `地图 ${reference.mapId ?? reference.source} · ${objectLabel}：${uses.join('、')}`;
  }
  return reference.detail ?? `源码 ${reference.source}`;
}

function downloadBlob(data: Uint8Array | Blob, fileName: string): void {
  const blob =
    data instanceof Blob
      ? data
      : new Blob([data.slice().buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function imageDataUrl(image: HTMLImageElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) {
    return '';
  }
  context.drawImage(image, 0, 0);
  return canvas.toDataURL('image/png');
}

interface AtlasFrameImage {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  image: HTMLImageElement;
}

/** 生成不包含选择框/辅助线的干净图集，供导出与保存使用 */
function renderAtlasCanvas(
  frames: AtlasFrameImage[],
  size: { width: number; height: number },
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, size.width);
  canvas.height = Math.max(1, size.height);
  const context = canvas.getContext('2d');
  if (!context) {
    return null;
  }
  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const frame of frames) {
    context.drawImage(frame.image, frame.x, frame.y);
  }
  return canvas;
}

interface CroppedAtlasFrame {
  source: CanvasImageSource;
  sourceRect: SpriteRect;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 从一张源精灵表按原矩形裁切并排列到紧凑图集画布，供页面切分导出与预览使用。 */
function renderCroppedAtlasCanvas(
  frames: CroppedAtlasFrame[],
  size: { width: number; height: number },
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(size.width));
  canvas.height = Math.max(1, Math.round(size.height));
  const context = canvas.getContext('2d');
  if (!context) {
    return null;
  }
  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const frame of frames) {
    context.drawImage(
      frame.source,
      frame.sourceRect.x,
      frame.sourceRect.y,
      frame.sourceRect.w,
      frame.sourceRect.h,
      frame.x,
      frame.y,
      frame.width,
      frame.height,
    );
  }
  return canvas;
}

const ONION_PREVIOUS_COLOR = '#ff7b72';
const ONION_PREVIOUS_ALPHA = 0.36;
const ONION_NEXT_COLOR = '#58a6ff';
const ONION_NEXT_ALPHA = 0.26;

/** 在离屏画布上把帧轮廓染色后按透明度叠到当前预览画布，前后帧颜色/透明度可区分。 */
function drawOnionGhost(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  rect: SpriteRect,
  placement: { x: number; y: number; sourceWidth: number; sourceHeight: number },
  color: string,
  alpha: number,
): void {
  if (typeof document === 'undefined') {
    return;
  }
  const width = Math.max(1, placement.sourceWidth);
  const height = Math.max(1, placement.sourceHeight);
  const buffer = document.createElement('canvas');
  buffer.width = width;
  buffer.height = height;
  const bufferContext = buffer.getContext('2d');
  if (!bufferContext) {
    return;
  }
  bufferContext.imageSmoothingEnabled = false;
  bufferContext.drawImage(
    source,
    rect.x,
    rect.y,
    rect.w,
    rect.h,
    placement.x,
    placement.y,
    rect.w,
    rect.h,
  );
  bufferContext.globalCompositeOperation = 'source-in';
  bufferContext.fillStyle = color;
  bufferContext.fillRect(0, 0, width, height);
  context.save();
  context.globalAlpha = alpha;
  context.imageSmoothingEnabled = false;
  context.drawImage(buffer, 0, 0);
  context.restore();
}

function loadImageFile(file: File, id: string): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({
        id,
        name: file.name,
        url,
        image,
        width: image.naturalWidth,
        height: image.naturalHeight,
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`无法读取图片：${file.name}`));
    };
    image.src = url;
  });
}

function SlicePreview({
  image,
  frames,
  selected,
  onSelect,
}: {
  image: HTMLImageElement;
  frames: SpriteFrame[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) {
      return;
    }
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    frames.forEach((frame, index) => {
      const active = index === selected;
      context.fillStyle = active ? 'rgba(121,192,255,0.16)' : 'rgba(0,0,0,0.02)';
      context.fillRect(frame.rect.x, frame.rect.y, frame.rect.w, frame.rect.h);
      context.strokeStyle = active ? '#79c0ff' : 'rgba(230,180,80,0.7)';
      context.lineWidth = active ? 2 : 1;
      context.strokeRect(
        frame.rect.x + 0.5,
        frame.rect.y + 0.5,
        frame.rect.w - 1,
        frame.rect.h - 1,
      );
    });
  }, [frames, image, selected]);

  return (
    <div className="sprite-preview-wrap">
      <canvas
        ref={ref}
        className="sprite-preview-canvas"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * image.naturalWidth;
          const y = ((event.clientY - rect.top) / rect.height) * image.naturalHeight;
          const hit = frames.findIndex(
            (frame) =>
              x >= frame.rect.x &&
              x <= frame.rect.x + frame.rect.w &&
              y >= frame.rect.y &&
              y <= frame.rect.y + frame.rect.h,
          );
          if (hit >= 0) {
            onSelect(hit);
          }
        }}
      />
    </div>
  );
}

function AtlasCanvas({
  frames,
  size,
  selected,
}: {
  frames: AtlasFrameImage[];
  size: { width: number; height: number };
  selected: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) {
      return;
    }
    canvas.width = Math.max(1, size.width);
    canvas.height = Math.max(1, size.height);
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    frames.forEach((frame, index) => {
      context.drawImage(frame.image, frame.x, frame.y);
      if (index === selected) {
        context.strokeStyle = '#79c0ff';
        context.lineWidth = 2;
        context.strokeRect(frame.x + 1, frame.y + 1, frame.width - 2, frame.height - 2);
      }
    });
  }, [frames, selected, size.height, size.width]);

  return (
    <div className="sprite-preview-wrap">
      <canvas ref={ref} className="sprite-preview-canvas" />
    </div>
  );
}

function AnimationPreview({
  source,
  frames,
  fps,
  selected,
  align,
  anchor,
  sourceSize,
  zoom,
  animations,
  animationSettings,
  onionSkin,
}: {
  source: CanvasImageSource | null;
  frames: { name: string; rect: SpriteRect }[];
  fps: number;
  selected: number;
  align: boolean;
  anchor: SpriteAnchor;
  sourceSize: { w: number; h: number };
  zoom: number;
  animations?: Record<string, string[]>;
  animationSettings?: AtlasAnimationSettings;
  onionSkin: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [pingpong, setPingpong] = useState(false);
  const [group, setGroup] = useState('');
  const [tick, setTick] = useState(selected);
  const lastGroupRef = useRef(group);
  const lastSelectedRef = useRef(selected);

  const groups = useMemo(() => Object.keys(animations ?? {}), [animations]);
  const activeFrames = useMemo(
    () => animationSequence(frames, animations, group),
    [animations, frames, group],
  );
  const count = activeFrames.length;
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 8;
  const period = pingpong && count > 1 ? 2 * count - 2 : Math.max(1, count);
  const normalized = count > 0 ? ((tick % period) + period) % period : 0;
  const current =
    pingpong && count > 1 && normalized >= count ? period - normalized : normalized;
  const activeFrame = activeFrames[current];
  const activeLooping = group ? animationSettingLoops(animationSettings?.[group]) : true;
  const onion = useMemo(
    () =>
      onionSkin
        ? resolveAnimationOnionSkin(frames, animations, group, current, animationSettings)
        : null,
    [animationSettings, animations, current, frames, group, onionSkin],
  );

  useEffect(() => {
    if (group && !animations?.[group]) {
      setGroup('');
    }
  }, [animations, group]);

  // 动画组切换时回到组内第 0 帧；点击帧列表时跳到对应帧；其余变化只收敛越界索引。
  useEffect(() => {
    if (lastGroupRef.current !== group) {
      lastGroupRef.current = group;
      lastSelectedRef.current = selected;
      setTick(0);
      return;
    }
    if (lastSelectedRef.current !== selected) {
      lastSelectedRef.current = selected;
      setTick(Math.min(Math.max(0, selected), Math.max(0, count - 1)));
      return;
    }
    setTick((value) => Math.min(Math.max(0, value), Math.max(0, count - 1)));
  }, [count, group, selected]);

  useEffect(() => {
    if (!playing || count <= 1) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setTick((value) => value + 1);
    }, Math.max(33, 1000 / Math.max(1, safeFps)));
    return () => window.clearInterval(timer);
  }, [count, playing, safeFps]);

  const canvasWidth = align
    ? Math.max(1, sourceSize.w)
    : Math.max(1, activeFrame?.rect.w ?? sourceSize.w);
  const canvasHeight = align
    ? Math.max(1, sourceSize.h)
    : Math.max(1, activeFrame?.rect.h ?? sourceSize.h);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!source || !activeFrame) {
      return;
    }
    const placement = align
      ? placeFrame(activeFrame.rect, sourceSize.w, sourceSize.h, anchor)
      : { x: 0, y: 0, sourceWidth: canvasWidth, sourceHeight: canvasHeight };
    if (onionSkin && onion) {
      if (onion.previous) {
        const ghost = onion.previous.frame.rect;
        const ghostPlacement = align
          ? placeFrame(ghost, sourceSize.w, sourceSize.h, anchor)
          : {
              x: 0,
              y: 0,
              sourceWidth: Math.max(1, ghost.w),
              sourceHeight: Math.max(1, ghost.h),
            };
        drawOnionGhost(
          context,
          source,
          ghost,
          ghostPlacement,
          ONION_PREVIOUS_COLOR,
          ONION_PREVIOUS_ALPHA,
        );
      }
      if (onion.next) {
        const ghost = onion.next.frame.rect;
        const ghostPlacement = align
          ? placeFrame(ghost, sourceSize.w, sourceSize.h, anchor)
          : {
              x: 0,
              y: 0,
              sourceWidth: Math.max(1, ghost.w),
              sourceHeight: Math.max(1, ghost.h),
            };
        drawOnionGhost(
          context,
          source,
          ghost,
          ghostPlacement,
          ONION_NEXT_COLOR,
          ONION_NEXT_ALPHA,
        );
      }
    }
    context.imageSmoothingEnabled = false;
    context.drawImage(
      source,
      activeFrame.rect.x,
      activeFrame.rect.y,
      activeFrame.rect.w,
      activeFrame.rect.h,
      placement.x,
      placement.y,
      activeFrame.rect.w,
      activeFrame.rect.h,
    );
  }, [
    activeFrame,
    align,
    anchor,
    canvasHeight,
    canvasWidth,
    onion,
    onionSkin,
    source,
    sourceSize.h,
    sourceSize.w,
  ]);

  return (
    <div className="sprite-animation">
      <div className="sprite-animation-canvas">
        <canvas
          ref={canvasRef}
          style={{ width: canvasWidth * zoom, height: canvasHeight * zoom }}
        />
      </div>
      {groups.length > 0 ? (
        <div className="sprite-animation-group">
          <label className="sprite-inline-field">
            <span>动画组</span>
            <select
              value={group}
              onChange={(event) => {
                setGroup(event.target.value);
                setTick(0);
              }}
            >
              <option value="">全部帧</option>
              {groups.map((name) => (
                <option key={name} value={name}>
                  {name}（{animations?.[name]?.length ?? 0}）
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      {onionSkin ? (
        <div className="sprite-onion-legend">
          <span className="sprite-onion-chip previous">前帧</span>
          <span className="sprite-onion-chip next">后帧</span>
          <span>
            {count <= 1
              ? '单帧不显示叠影'
              : activeLooping
                ? '循环：首尾相接'
                : '非循环：首尾不跨界'}
          </span>
        </div>
      ) : null}
      <div className="sprite-animation-controls">
        <button type="button" className="tiny-button" onClick={() => setPlaying(!playing)}>
          {playing ? '暂停' : '播放'}
        </button>
        <button
          type="button"
          className="tiny-button"
          title="上一帧"
          disabled={count <= 1}
          onClick={() => setTick((value) => value - 1)}
        >
          ‹
        </button>
        <button
          type="button"
          className="tiny-button"
          title="下一帧"
          disabled={count <= 1}
          onClick={() => setTick((value) => value + 1)}
        >
          ›
        </button>
        <button
          type="button"
          className={`tiny-button${pingpong ? ' active' : ''}`}
          title="往返播放"
          onClick={() => setPingpong((value) => !value)}
        >
          往返
        </button>
        <span>
          {activeFrame?.name ?? '—'} · {count > 0 ? current + 1 : 0}/{count}
        </span>
      </div>
    </div>
  );
}

export function SpriteEditorApp() {
  const [mode, setMode] = useState<Mode>('slice');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const [sliceImage, setSliceImage] = useState<LoadedImage | null>(null);
  const [sliceMethod, setSliceMethod] = useState<SliceMethod>('grid');
  const [grid, setGrid] = useState<SliceSettings>(DEFAULT_GRID);
  const [autoSettings, setAutoSettings] = useState<AutoSettings>(DEFAULT_AUTO);
  const [autoFrames, setAutoFrames] = useState<SpriteFrame[]>([]);
  const [sliceSelected, setSliceSelected] = useState(0);
  const [sliceName, setSliceName] = useState('sprite-atlas');
  const [sliceOrder, setSliceOrder] = useState<string[] | null>(null);
  const [sliceNameOverrides, setSliceNameOverrides] = useState<Record<string, string>>({});
  const [excludedSliceIds, setExcludedSliceIds] = useState<Set<string>>(() => new Set());
  const [slicePacking, setSlicePacking] = useState<AtlasPackMode>('grid');
  const [slicePackPadding, setSlicePackPadding] = useState('2');
  const [slicePackMaxWidth, setSlicePackMaxWidth] = useState('512');
  const [fps, setFps] = useState('8');
  const [alignFrames, setAlignFrames] = useState(true);
  const [spriteAnchor, setSpriteAnchor] = useState<SpriteAnchor>('top-left');
  const [previewZoom, setPreviewZoom] = useState('auto');
  const [onionSkin, setOnionSkin] = useState(false);
  const [numberPrefix, setNumberPrefix] = useState('frame');
  const [numberStart, setNumberStart] = useState('0');

  const [makerFrames, setMakerFrames] = useState<LoadedImage[]>([]);
  const [makerPacking, setMakerPacking] = useState<AtlasPackMode>('grid');
  const [makerColumns, setMakerColumns] = useState('4');
  const [makerPadding, setMakerPadding] = useState('2');
  const [makerMaxWidth, setMakerMaxWidth] = useState('512');
  const [makerSelected, setMakerSelected] = useState(0);
  const [makerName, setMakerName] = useState('new-atlas');
  const [excludedMakerIds, setExcludedMakerIds] = useState<Set<string>>(() => new Set());
  const [sliceAnimations, setSliceAnimations] = useState<AnimationDraft[] | null>(null);
  const [makerAnimations, setMakerAnimations] = useState<AnimationDraft[] | null>(null);
  const [atlasLibrary, setAtlasLibrary] = useState<AtlasLibraryEntry[]>([]);
  const [projectInfo, setProjectInfo] = useState<AtlasProjectInfo | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [loadedAtlas, setLoadedAtlas] = useState<{ name: string; version: string } | null>(
    null,
  );

  const sliceInputRef = useRef<HTMLInputElement | null>(null);
  const makerInputRef = useRef<HTMLInputElement | null>(null);
  const urlsRef = useRef<Set<string>>(new Set());
  const animationIdRef = useRef(0);

  const nextAnimationId = useCallback((): string => {
    animationIdRef.current += 1;
    return `anim-${animationIdRef.current}`;
  }, []);

  useEffect(
    () => () => {
      for (const url of urlsRef.current) {
        if (url.startsWith('blob:')) {
          URL.revokeObjectURL(url);
        }
      }
    },
    [],
  );

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 3500);
  }, []);

  const rememberImage = useCallback((loaded: LoadedImage) => {
    if (loaded.url.startsWith('blob:')) {
      urlsRef.current.add(loaded.url);
    }
    return loaded;
  }, []);

  const refreshAtlasLibrary = useCallback(async (silent = false): Promise<void> => {
    if (!silent) {
      setLibraryLoading(true);
    }
    setLibraryError('');
    try {
      const response = await fetch('/api/atlas', { cache: 'no-store' });
      const data = (await response.json()) as AtlasLibraryResponse;
      if (!response.ok || !data.ok) {
        throw new Error(data.error || '读取图集库失败');
      }
      setAtlasLibrary(data.atlases ?? []);
      setProjectInfo(data.project ?? null);
    } catch (error) {
      setLibraryError(error instanceof Error ? error.message : '读取图集库失败');
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAtlasLibrary(true);
  }, [refreshAtlasLibrary]);

  // 网格/自动切分参数变化后，旧的顺序、改名、排除与动画草稿不再对应当前帧，统一重置。
  useEffect(() => {
    setSliceSelected(0);
    setSliceOrder(null);
    setSliceNameOverrides({});
    setExcludedSliceIds(new Set());
    setSliceAnimations(null);
  }, [
    autoSettings.alphaThreshold,
    autoSettings.connectivity,
    autoSettings.minHeight,
    autoSettings.minWidth,
    autoSettings.padding,
    grid.columns,
    grid.frameHeight,
    grid.frameWidth,
    grid.gapX,
    grid.gapY,
    grid.offsetX,
    grid.offsetY,
    grid.rows,
  ]);

  const loadSliceImage = useCallback(
    async (file: File) => {
      try {
        const loaded = rememberImage(await loadImageFile(file, `slice-${Date.now()}`));
        setSliceImage(loaded);
        setAutoFrames([]);
        setSliceSelected(0);
        setSliceOrder(null);
        setSliceNameOverrides({});
        setExcludedSliceIds(new Set());
        setSliceAnimations(null);
        setLoadedAtlas(null);
        setSliceName(sanitizeFrameName(file.name));
        showNotice(`已载入 ${file.name}`);
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '载入失败');
      }
    },
    [rememberImage, showNotice],
  );

  const loadMakerImages = useCallback(
    async (files: File[]) => {
      try {
        const loaded = await Promise.all(
          files.map((file, index) =>
            loadImageFile(file, `make-${Date.now()}-${index}`),
          ),
        );
        loaded.forEach(rememberImage);
        setMakerFrames((previous) => [...previous, ...loaded]);
        setLoadedAtlas(null);
        showNotice(`已添加 ${loaded.length} 帧`);
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '载入失败');
      }
    },
    [rememberImage, showNotice],
  );

  const handleFiles = useCallback(
    (files: File[]) => {
      const images = files.filter(
        (file) =>
          file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name),
      );
      if (images.length === 0) {
        return;
      }
      if (mode === 'slice') {
        void loadSliceImage(images[0]!);
      } else {
        void loadMakerImages(images);
      }
    },
    [loadMakerImages, loadSliceImage, mode],
  );

  const gridConfig = useMemo(
    () => ({
      frameWidth: numberValue(grid.frameWidth, 32),
      frameHeight: numberValue(grid.frameHeight, 32),
      offsetX: numberValue(grid.offsetX),
      offsetY: numberValue(grid.offsetY),
      gapX: numberValue(grid.gapX),
      gapY: numberValue(grid.gapY),
      columns: grid.columns ? numberValue(grid.columns) : undefined,
      rows: grid.rows ? numberValue(grid.rows) : undefined,
      prefix: grid.prefix,
    }),
    [grid],
  );

  const sliceBaseFrames = useMemo(() => {
    if (!sliceImage) {
      return [];
    }
    return sliceMethod === 'grid'
      ? gridFrames(sliceImage.width, sliceImage.height, gridConfig)
      : autoFrames;
  }, [autoFrames, gridConfig, sliceImage, sliceMethod]);

  const orderedSliceFrames = useMemo(() => {
    if (!sliceOrder) {
      return sliceBaseFrames;
    }
    const byId = new Map(sliceBaseFrames.map((frame) => [frame.id, frame]));
    const ordered: SpriteFrame[] = [];
    for (const id of sliceOrder) {
      const frame = byId.get(id);
      if (frame) {
        ordered.push(frame);
        byId.delete(id);
      }
    }
    for (const frame of sliceBaseFrames) {
      if (byId.has(frame.id)) {
        ordered.push(frame);
        byId.delete(frame.id);
      }
    }
    return ordered;
  }, [sliceBaseFrames, sliceOrder]);

  const sliceRawNames = useMemo(
    () =>
      orderedSliceFrames.map(
        (frame) => sliceNameOverrides[frame.id] ?? frame.name,
      ),
    [orderedSliceFrames, sliceNameOverrides],
  );

  const sliceFinalNames = useMemo(
    () => uniqueFrameNames(sliceRawNames),
    [sliceRawNames],
  );

  const sliceFrames = useMemo<SliceFrameView[]>(
    () =>
      orderedSliceFrames.map((frame, index) => ({
        ...frame,
        name: sliceFinalNames[index] ?? frame.name,
        rawName: sliceRawNames[index] ?? frame.name,
      })),
    [orderedSliceFrames, sliceFinalNames, sliceRawNames],
  );

  const gridCount = useMemo(
    () =>
      sliceImage && sliceMethod === 'grid'
        ? gridFrameCount(sliceImage.width, sliceImage.height, gridConfig)
        : 0,
    [gridConfig, sliceImage, sliceMethod],
  );

  useEffect(() => {
    if (sliceFrames.length === 0) {
      setSliceSelected(0);
      return;
    }
    setSliceSelected((value) => Math.min(value, sliceFrames.length - 1));
  }, [sliceFrames.length]);

  const scanSprites = useCallback(() => {
    if (!sliceImage) {
      showNotice('请先载入精灵表图片。');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = sliceImage.width;
    canvas.height = sliceImage.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      return;
    }
    context.drawImage(sliceImage.image, 0, 0);
    const data = context.getImageData(0, 0, sliceImage.width, sliceImage.height).data;
    const regions = detectSpriteRegions(data, sliceImage.width, sliceImage.height, {
      alphaThreshold: numberValue(autoSettings.alphaThreshold, 1),
      minWidth: numberValue(autoSettings.minWidth, 1),
      minHeight: numberValue(autoSettings.minHeight, 1),
      padding: numberValue(autoSettings.padding),
      connectivity: autoSettings.connectivity === '4' ? 4 : 8,
    });
    const names = uniqueFrameNames(
      regions.map((_, index) => `${grid.prefix || 'sprite'}_${index}`),
    );
    const frames = regions.map((rect, index) => ({
      id: `auto-${index}`,
      name: names[index] ?? `sprite_${index}`,
      rect,
    }));
    setSliceMethod('auto');
    setAutoFrames(frames);
    setSliceSelected(0);
    setSliceOrder(null);
    setSliceNameOverrides({});
    setExcludedSliceIds(new Set());
    setSliceAnimations(null);
    showNotice(frames.length > 0 ? `自动找到 ${frames.length} 个精灵` : '没有找到不透明精灵');
  }, [autoSettings, grid.prefix, showNotice, sliceImage]);

  const switchSliceMethod = useCallback((method: SliceMethod) => {
    setSliceMethod(method);
    setSliceSelected(0);
    setSliceOrder(null);
    setSliceNameOverrides({});
    setExcludedSliceIds(new Set());
    setSliceAnimations(null);
  }, []);

  const makerFinalNames = useMemo(
    () => uniqueFrameNames(makerFrames.map((frame) => frame.name)),
    [makerFrames],
  );

  const makerFinalNameById = useMemo(
    () =>
      new Map(
        makerFrames.map((frame, index) => [
          frame.id,
          makerFinalNames[index] ?? frame.name,
        ]),
      ),
    [makerFinalNames, makerFrames],
  );

  const selectedSliceFrames = useMemo(
    () => sliceFrames.filter((frame) => !excludedSliceIds.has(frame.id)),
    [excludedSliceIds, sliceFrames],
  );

  const selectedMakerFrames = useMemo(
    () => makerFrames.filter((frame) => !excludedMakerIds.has(frame.id)),
    [excludedMakerIds, makerFrames],
  );

  const sliceExportFrames = selectedSliceFrames;

  const slicePackPaddingNumber = Math.max(0, Math.round(numberValue(slicePackPadding, 2)));
  const slicePackMaxWidthNumber = optionalPositiveField(slicePackMaxWidth);
  const slicePackMaxWidthInvalid = isOptionalWidthFieldInvalid(slicePackMaxWidth);
  const makerPaddingNumber = Math.max(0, Math.round(numberValue(makerPadding, 2)));
  const makerMaxWidthNumber = optionalPositiveField(makerMaxWidth);
  const makerMaxWidthInvalid = isOptionalWidthFieldInvalid(makerMaxWidth);

  /**
   * 切分导出的统一打包结果：
   * - 固定网格：沿用原表矩形直接映射，保持旧导出一致；
   * - 紧凑装箱：仅重排选中帧，其他模式共用该位置与画布尺寸。
   */
  const sliceExportPacked = useMemo<PackedAtlas>(() => {
    if (slicePacking === 'compact') {
      return packFramesCompact(
        sliceExportFrames.map((frame) => ({
          id: frame.id,
          name: frame.name,
          width: frame.rect.w,
          height: frame.rect.h,
        })),
        { padding: slicePackPaddingNumber, maxWidth: slicePackMaxWidthNumber },
      );
    }
    return {
      width: sliceImage?.width ?? 0,
      height: sliceImage?.height ?? 0,
      columns: 0,
      rows: 0,
      cellWidth: Math.max(0, ...sliceExportFrames.map((frame) => frame.rect.w)),
      cellHeight: Math.max(0, ...sliceExportFrames.map((frame) => frame.rect.h)),
      padding: 0,
      frames: sliceExportFrames.map((frame) => ({
        id: frame.id,
        name: frame.name,
        width: frame.rect.w,
        height: frame.rect.h,
        x: frame.rect.x,
        y: frame.rect.y,
      })),
      mode: 'grid',
      layout: { mode: 'grid', padding: 0 },
    };
  }, [
    sliceExportFrames,
    sliceImage,
    slicePackMaxWidthNumber,
    slicePackPaddingNumber,
    slicePacking,
  ]);

  const slicePackMaxWidthClamped =
    slicePacking === 'compact' &&
    sliceExportPacked.frames.length > 0 &&
    slicePackMaxWidthNumber !== undefined &&
    sliceExportPacked.layout?.maxWidth !== undefined &&
    sliceExportPacked.layout.maxWidth > slicePackMaxWidthNumber;

  const makerExportPacked = useMemo(() => {
    const inputs = selectedMakerFrames.map((frame) => ({
      id: frame.id,
      name: makerFinalNameById.get(frame.id) ?? frame.name,
      width: frame.width,
      height: frame.height,
    }));
    if (makerPacking === 'compact') {
      return packFramesCompact(inputs, {
        padding: makerPaddingNumber,
        maxWidth: makerMaxWidthNumber,
      });
    }
    const columns = Math.max(
      1,
      Math.min(
        Math.max(1, Math.round(numberValue(makerColumns, 4))),
        selectedMakerFrames.length || 1,
      ),
    );
    return packFrames(inputs, columns, makerPaddingNumber);
  }, [
    makerColumns,
    makerFinalNameById,
    makerMaxWidthNumber,
    makerPaddingNumber,
    makerPacking,
    selectedMakerFrames,
  ]);

  const makerPackMaxWidthClamped =
    makerPacking === 'compact' &&
    makerExportPacked.frames.length > 0 &&
    makerMaxWidthNumber !== undefined &&
    makerExportPacked.layout?.maxWidth !== undefined &&
    makerExportPacked.layout.maxWidth > makerMaxWidthNumber;

  const slicePackingOptions = useMemo(
    () => packingOptionFor(sliceExportPacked, slicePacking),
    [sliceExportPacked, slicePacking],
  );

  const makerPackingOptions = useMemo(
    () => packingOptionFor(makerExportPacked, makerPacking),
    [makerExportPacked, makerPacking],
  );

  const makerExportAtlasFrames = useMemo(() => {
    return makerExportPacked.frames.flatMap((frame) => {
      const image = makerFrames.find((entry) => entry.id === frame.id)?.image;
      if (!image) {
        return [];
      }
      return [{ ...frame, image }];
    });
  }, [makerExportPacked.frames, makerFrames]);

  useEffect(() => {
    if (makerFrames.length === 0) {
      setMakerSelected(0);
    } else {
      setMakerSelected((value) => Math.min(value, makerFrames.length - 1));
    }
  }, [makerFrames.length]);

  const previewFps = positiveFieldNumber(fps, 8);

  const autoSliceAnimationDrafts = useMemo(
    () => deriveAutoAnimationDrafts(sliceExportFrames, previewFps),
    [previewFps, sliceExportFrames],
  );
  const autoMakerAnimationDrafts = useMemo(
    () => deriveAutoAnimationDrafts(makerExportPacked.frames, previewFps),
    [makerExportPacked.frames, previewFps],
  );
  const sliceResolvedAnimations = useMemo(
    () =>
      resolveAnimationData(sliceAnimations ?? autoSliceAnimationDrafts, sliceExportFrames),
    [autoSliceAnimationDrafts, sliceAnimations, sliceExportFrames],
  );
  const makerResolvedAnimations = useMemo(
    () =>
      resolveAnimationData(
        makerAnimations ?? autoMakerAnimationDrafts,
        makerExportPacked.frames,
      ),
    [autoMakerAnimationDrafts, makerAnimations, makerExportPacked.frames],
  );

  const slicePreviewFrames = useMemo(
    () =>
      sliceExportPacked.frames.map((frame) => ({
        id: frame.id,
        name: frame.name,
        rect: { x: frame.x, y: frame.y, w: frame.width, h: frame.height },
      })),
    [sliceExportPacked.frames],
  );
  const makerPreviewFrames = useMemo(
    () =>
      makerExportPacked.frames.map((frame) => ({
        id: frame.id,
        name: frame.name,
        rect: { x: frame.x, y: frame.y, w: frame.width, h: frame.height },
      })),
    [makerExportPacked.frames],
  );

  const sliceAtlasFrames = useMemo(
    () =>
      sliceExportPacked.frames.map((frame) => ({
        name: frame.name,
        x: frame.x,
        y: frame.y,
        w: frame.width,
        h: frame.height,
      })),
    [sliceExportPacked.frames],
  );

  const makerAtlasJsonFrames = useMemo(
    () =>
      makerExportPacked.frames.map((frame) => ({
        name: frame.name,
        x: frame.x,
        y: frame.y,
        w: frame.width,
        h: frame.height,
      })),
    [makerExportPacked.frames],
  );

  const sliceJson = useMemo(
    () =>
      sliceImage && sliceExportPacked.frames.length > 0
        ? buildAtlasJson(
            sliceAtlasFrames,
            `${sanitizeFrameName(sliceName)}.png`,
            sliceExportPacked.width,
            sliceExportPacked.height,
            sliceResolvedAnimations.animations,
            {
              align: alignFrames,
              anchor: spriteAnchor,
              animationSettings: sliceResolvedAnimations.settings,
              ...slicePackingOptions,
            },
          )
        : null,
    [
      alignFrames,
      sliceAtlasFrames,
      sliceExportPacked.frames.length,
      sliceExportPacked.height,
      sliceExportPacked.width,
      sliceImage,
      sliceName,
      slicePackingOptions,
      sliceResolvedAnimations,
      spriteAnchor,
    ],
  );

  const makerJson = useMemo(
    () =>
      makerExportPacked.frames.length > 0
        ? buildAtlasJson(
            makerAtlasJsonFrames,
            `${sanitizeFrameName(makerName)}.png`,
            makerExportPacked.width,
            makerExportPacked.height,
            makerResolvedAnimations.animations,
            {
              align: alignFrames,
              anchor: spriteAnchor,
              animationSettings: makerResolvedAnimations.settings,
              ...makerPackingOptions,
            },
          )
        : null,
    [
      alignFrames,
      makerAtlasJsonFrames,
      makerExportPacked.frames.length,
      makerExportPacked.height,
      makerExportPacked.width,
      makerName,
      makerPackingOptions,
      makerResolvedAnimations,
      spriteAnchor,
    ],
  );

  const animationFrames = mode === 'slice' ? slicePreviewFrames : makerPreviewFrames;
  const activeAnimationDrafts =
    mode === 'slice'
      ? sliceAnimations ?? autoSliceAnimationDrafts
      : makerAnimations ?? autoMakerAnimationDrafts;
  const activeResolvedAnimations =
    mode === 'slice' ? sliceResolvedAnimations : makerResolvedAnimations;
  const activeExportFrames = mode === 'slice' ? slicePreviewFrames : makerPreviewFrames;
  const activeDraftsAreAutomatic =
    mode === 'slice' ? sliceAnimations === null : makerAnimations === null;

  const animationSourceSize = useMemo(() => {
    if (mode === 'slice') {
      return {
        w: Math.max(1, ...sliceExportFrames.map((frame) => frame.rect.w)),
        h: Math.max(1, ...sliceExportFrames.map((frame) => frame.rect.h)),
      };
    }
    return {
      w: Math.max(1, makerExportPacked.cellWidth),
      h: Math.max(1, makerExportPacked.cellHeight),
    };
  }, [makerExportPacked.cellHeight, makerExportPacked.cellWidth, mode, sliceExportFrames]);

  const effectivePreviewZoom =
    previewZoom === 'auto'
      ? Math.min(
          4,
          Math.max(
            1,
            Math.floor(
              144 / Math.max(1, animationSourceSize.w, animationSourceSize.h),
            ),
          ),
        )
      : Math.max(1, Math.round(numberValue(previewZoom, 2)));

  const makerExportCanvas = useMemo(
    () =>
      makerExportAtlasFrames.length > 0
        ? renderAtlasCanvas(makerExportAtlasFrames, {
            width: makerExportPacked.width,
            height: makerExportPacked.height,
          })
        : null,
    [makerExportAtlasFrames, makerExportPacked.height, makerExportPacked.width],
  );

  const sliceExportCropFrames = useMemo<CroppedAtlasFrame[]>(() => {
    if (slicePacking !== 'compact' || !sliceImage) {
      return [];
    }
    const sourceById = new Map(
      sliceExportFrames.map((frame) => [frame.id, frame.rect]),
    );
    return sliceExportPacked.frames.flatMap((frame) => {
      const sourceRect = sourceById.get(frame.id);
      if (!sourceRect) {
        return [];
      }
      return [
        {
          source: sliceImage.image,
          sourceRect,
          x: frame.x,
          y: frame.y,
          width: frame.width,
          height: frame.height,
        },
      ];
    });
  }, [sliceExportFrames, sliceExportPacked.frames, sliceImage, slicePacking]);

  const sliceCompactCanvas = useMemo(
    () =>
      slicePacking === 'compact' &&
      sliceImage &&
      sliceExportCropFrames.length > 0
        ? renderCroppedAtlasCanvas(sliceExportCropFrames, {
            width: sliceExportPacked.width,
            height: sliceExportPacked.height,
          })
        : null,
    [
      sliceExportCropFrames,
      sliceExportPacked.height,
      sliceExportPacked.width,
      sliceImage,
      slicePacking,
    ],
  );

  const sliceAtlasSource: CanvasImageSource | null =
    slicePacking === 'compact' ? sliceCompactCanvas : sliceImage?.image ?? null;

  const animationSource =
    mode === 'slice' ? sliceAtlasSource : makerExportCanvas;

  const selectedPreviewIndex = useMemo(() => {
    if (mode === 'slice') {
      const selectedId = sliceFrames[sliceSelected]?.id;
      return Math.max(
        0,
        sliceExportPacked.frames.findIndex((frame) => frame.id === selectedId),
      );
    }
    const selectedId = makerFrames[makerSelected]?.id;
    return Math.max(
      0,
      makerExportPacked.frames.findIndex((frame) => frame.id === selectedId),
    );
  }, [
    makerExportPacked.frames,
    makerFrames,
    makerSelected,
    mode,
    sliceExportPacked.frames,
    sliceFrames,
    sliceSelected,
  ]);

  const makerSelectionId = makerFrames[makerSelected]?.id;
  const makerSelectedPacked = useMemo(
    () =>
      makerExportPacked.frames.find((frame) => frame.id === makerSelectionId) ?? null,
    [makerExportPacked.frames, makerSelectionId],
  );
  const makerStageSelectedIndex = makerExportPacked.frames.findIndex(
    (frame) => frame.id === makerSelectionId,
  );

  const totalFrameCount = mode === 'slice' ? sliceFrames.length : makerFrames.length;
  const selectedFrameCount =
    mode === 'slice' ? selectedSliceFrames.length : selectedMakerFrames.length;
  const selectedFrame =
    mode === 'slice' ? sliceFrames[sliceSelected] : makerFrames[makerSelected];
  const selectedRawFrameName =
    mode === 'slice'
      ? sliceFrames[sliceSelected]?.rawName ?? ''
      : makerFrames[makerSelected]?.name ?? '';
  const selectedFinalFrameName =
    mode === 'slice'
      ? sliceFrames[sliceSelected]?.name ?? ''
      : selectedFrame
        ? makerFinalNameById.get(selectedFrame.id) ?? selectedFrame.name
        : '';
  const activeAtlasName = (mode === 'slice' ? sliceName : makerName).trim();
  const activeAtlasKey = sanitizeFrameName(mode === 'slice' ? sliceName : makerName);

  const renameSelectedFrame = useCallback(
    (value: string) => {
      if (mode === 'slice') {
        const frame = sliceFrames[sliceSelected];
        if (!frame) {
          return;
        }
        setSliceNameOverrides((previous) => ({ ...previous, [frame.id]: value }));
        return;
      }
      const frame = makerFrames[makerSelected];
      if (!frame) {
        return;
      }
      setMakerFrames((previous) =>
        previous.map((entry) => (entry.id === frame.id ? { ...entry, name: value } : entry)),
      );
    },
    [makerFrames, makerSelected, mode, sliceFrames, sliceSelected],
  );

  const renumberFrames = useCallback(() => {
    const frames = mode === 'slice' ? sliceFrames : makerFrames;
    if (frames.length === 0) {
      showNotice('没有可编号的帧。');
      return;
    }
    const prefix = sanitizeFrameName(numberPrefix) || 'frame';
    const start = Math.max(0, Math.floor(numberValue(numberStart, 0)));
    const names = frames.map(
      (_, index) => `${prefix}_${String(start + index).padStart(3, '0')}`,
    );
    if (mode === 'slice') {
      setSliceNameOverrides((previous) => {
        const next = { ...previous };
        sliceFrames.forEach((frame, index) => {
          next[frame.id] = names[index] ?? frame.name;
        });
        return next;
      });
    } else {
      setMakerFrames((previous) =>
        previous.map((frame, index) => ({ ...frame, name: names[index] ?? frame.name })),
      );
    }
    showNotice(`已按顺序编号 ${frames.length} 帧`);
  }, [makerFrames, mode, numberPrefix, numberStart, showNotice, sliceFrames]);

  const moveSliceFrame = useCallback(
    (index: number, delta: number) => {
      const target = index + delta;
      if (target < 0 || target >= sliceFrames.length) {
        return;
      }
      const ids = sliceFrames.map((frame) => frame.id);
      [ids[index], ids[target]] = [ids[target]!, ids[index]!];
      setSliceOrder(ids);
      setSliceSelected(target);
    },
    [sliceFrames],
  );

  const moveMakerFrame = useCallback(
    (index: number, delta: number) => {
      const target = index + delta;
      if (target < 0 || target >= makerFrames.length) {
        return;
      }
      const next = [...makerFrames];
      [next[index], next[target]] = [next[target]!, next[index]!];
      setMakerFrames(next);
      setMakerSelected(target);
    },
    [makerFrames],
  );

  const reorderSliceFrame = useCallback(
    (from: number, to: number) => {
      const next = reorderItems(sliceFrames, from, to);
      if (next.every((frame, index) => frame.id === sliceFrames[index]?.id)) {
        return;
      }
      setSliceOrder(next.map((frame) => frame.id));
      setSliceSelected(to);
    },
    [sliceFrames],
  );

  const reorderMakerFrame = useCallback(
    (from: number, to: number) => {
      const next = reorderItems(makerFrames, from, to);
      if (next.every((frame, index) => frame.id === makerFrames[index]?.id)) {
        return;
      }
      setMakerFrames(next);
      setMakerSelected(to);
    },
    [makerFrames],
  );

  const reverseFrames = useCallback(() => {
    if (mode === 'slice') {
      if (sliceFrames.length <= 1) {
        return;
      }
      setSliceOrder([...sliceFrames].reverse().map((frame) => frame.id));
      setSliceSelected(0);
    } else {
      if (makerFrames.length <= 1) {
        return;
      }
      setMakerFrames([...makerFrames].reverse());
      setMakerSelected(0);
    }
    showNotice('已倒序排列帧');
  }, [makerFrames, mode, showNotice, sliceFrames]);

  const updateActiveAnimationDrafts = useCallback(
    (updater: (drafts: AnimationDraft[]) => AnimationDraft[]) => {
      if (mode === 'slice') {
        setSliceAnimations((current) => updater(current ?? autoSliceAnimationDrafts));
      } else {
        setMakerAnimations((current) => updater(current ?? autoMakerAnimationDrafts));
      }
    },
    [autoMakerAnimationDrafts, autoSliceAnimationDrafts, mode],
  );

  const patchAnimation = useCallback(
    (index: number, patch: Partial<AnimationDraft>) => {
      updateActiveAnimationDrafts((drafts) =>
        drafts.map((draft, draftIndex) =>
          draftIndex === index ? { ...draft, ...patch } : draft,
        ),
      );
    },
    [updateActiveAnimationDrafts],
  );

  const addAnimation = useCallback(() => {
    updateActiveAnimationDrafts((drafts) => [
      ...drafts,
      {
        id: nextAnimationId(),
        name: 'animation',
        frameIds: [],
        frameRate: String(previewFps),
        repeat: '-1',
        yoyo: false,
        autoOrder: false,
      },
    ]);
  }, [nextAnimationId, previewFps, updateActiveAnimationDrafts]);

  const deleteAnimation = useCallback(
    (index: number) => {
      updateActiveAnimationDrafts((drafts) =>
        drafts.filter((_, draftIndex) => draftIndex !== index),
      );
    },
    [updateActiveAnimationDrafts],
  );

  const resetAnimations = useCallback(() => {
    if (mode === 'slice') {
      setSliceAnimations(null);
    } else {
      setMakerAnimations(null);
    }
  }, [mode]);

  const updateAnimationMembers = useCallback(
    (
      index: number,
      updater: (frameIds: string[], displayedIds: string[]) => string[],
    ) => {
      updateActiveAnimationDrafts((drafts) =>
        drafts.map((draft, draftIndex) => {
          if (draftIndex !== index) {
            return draft;
          }
          const displayedIds = draftDisplayedMemberIds(draft, activeExportFrames);
          return {
            ...draft,
            frameIds: updater(draft.frameIds, displayedIds),
            autoOrder: false,
          };
        }),
      );
    },
    [activeExportFrames, updateActiveAnimationDrafts],
  );

  const moveAnimationMember = useCallback(
    (index: number, frameId: string, delta: number) => {
      updateAnimationMembers(index, (frameIds, displayedIds) => {
        const position = displayedIds.indexOf(frameId);
        const target = position + delta;
        if (position < 0 || target < 0 || target >= displayedIds.length) {
          return frameIds;
        }
        const next = [...displayedIds];
        [next[position], next[target]] = [next[target]!, next[position]!];
        const hidden = frameIds.filter((id) => !displayedIds.includes(id));
        return [...next, ...hidden];
      });
    },
    [updateAnimationMembers],
  );

  const removeAnimationMember = useCallback(
    (index: number, frameId: string) => {
      updateAnimationMembers(index, (frameIds) =>
        frameIds.filter((id) => id !== frameId),
      );
    },
    [updateAnimationMembers],
  );

  const addAnimationMember = useCallback(
    (index: number, frameId: string) => {
      updateAnimationMembers(index, (frameIds) =>
        frameIds.includes(frameId) ? frameIds : [...frameIds, frameId],
      );
    },
    [updateAnimationMembers],
  );

  const copyText = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showNotice(`已复制 ${text}`);
      } catch {
        showNotice('复制失败，请手动选择文本复制');
      }
    },
    [showNotice],
  );

  const openLibraryAtlas = useCallback(
    async (entry: AtlasLibraryEntry) => {
      if (!entry.json || !entry.image) {
        showNotice('该图集缺少 JSON 或 PNG，无法打开。');
        return;
      }
      try {
        const sourceImage = await loadImageUrl(entry.image);
        const frameEntries = Object.entries(entry.json.frames ?? {});
        if (frameEntries.length === 0) {
          throw new Error('图集没有可载入的帧');
        }
        const loadedFrames: LoadedImage[] = [];
        for (let index = 0; index < frameEntries.length; index += 1) {
          const [frameName, frameEntry] = frameEntries[index]!;
          const rect = frameEntry.frame;
          const sourceSize = frameEntry.sourceSize ?? { w: rect.w, h: rect.h };
          const canvasWidth = Math.max(1, Math.round(sourceSize.w));
          const canvasHeight = Math.max(1, Math.round(sourceSize.h));
          const canvas = document.createElement('canvas');
          canvas.width = canvasWidth;
          canvas.height = canvasHeight;
          const context = canvas.getContext('2d');
          if (!context) {
            throw new Error('无法创建画布');
          }
          const sourceRect =
            frameEntry.spriteSourceSize ?? {
              x: 0,
              y: 0,
              w: rect.w,
              h: rect.h,
            };
          context.drawImage(
            sourceImage,
            rect.x,
            rect.y,
            rect.w,
            rect.h,
            Math.max(0, Math.round(sourceRect.x)),
            Math.max(0, Math.round(sourceRect.y)),
            Math.max(1, Math.round(sourceRect.w)),
            Math.max(1, Math.round(sourceRect.h)),
          );
          const dataUrl = canvas.toDataURL('image/png');
          const frameImage = await loadImageUrl(dataUrl);
          loadedFrames.push({
            id: `atlas-${entry.name}-${index}`,
            name: frameName,
            url: dataUrl,
            image: frameImage,
            width: canvasWidth,
            height: canvasHeight,
          });
        }

        const rects = frameEntries.map(([, frameEntry]) => frameEntry.frame);
        const minX = Math.min(...rects.map((rect) => rect.x));
        const minY = Math.min(...rects.map((rect) => rect.y));
        const padding = minX === minY ? Math.max(0, Math.round(minX)) : 0;
        const rowCounts = new Map<number, number>();
        for (const rect of rects) {
          rowCounts.set(rect.y, (rowCounts.get(rect.y) ?? 0) + 1);
        }
        const columns = Math.max(
          1,
          Math.min(loadedFrames.length, Math.max(...rowCounts.values())),
        );

        const frameIdByName = new Map(
          loadedFrames.map((frame) => [frame.name, frame.id]),
        );
        const settings = entry.json.animationSettings ?? {};
        const animationEntries = Object.entries(entry.json.animations ?? {});
        const drafts: AnimationDraft[] | null =
          animationEntries.length > 0
            ? animationEntries.map(([animationName, frameNames]) => {
                const setting = settings[animationName];
                return {
                  id: nextAnimationId(),
                  name: animationName,
                  frameIds: frameNames
                    .map((frameName) => frameIdByName.get(frameName))
                    .filter((id): id is string => id !== undefined),
                  frameRate: String(
                    typeof setting?.frameRate === 'number' && setting.frameRate > 0
                      ? setting.frameRate
                      : 8,
                  ),
                  repeat: String(
                    typeof setting?.repeat === 'number' &&
                      Number.isInteger(setting.repeat) &&
                      setting.repeat >= -1
                      ? setting.repeat
                      : -1,
                  ),
                  yoyo: setting?.yoyo === true,
                  autoOrder: false,
                };
              })
            : null;

        setMode('make');
        setMakerFrames(loadedFrames);
        setMakerSelected(0);
        setExcludedMakerIds(new Set());
        setMakerName(entry.name);
        setMakerColumns(String(columns));
        const packingMeta = parseAtlasPackingMeta(entry.json.meta);
        if (packingMeta?.mode === 'compact') {
          setMakerPacking('compact');
          setMakerPadding(String(packingMeta.padding ?? padding));
          setMakerMaxWidth(packingMeta.maxWidth !== undefined ? String(packingMeta.maxWidth) : '');
        } else {
          setMakerPacking('grid');
          setMakerColumns(String(packingMeta?.columns ?? columns));
          setMakerPadding(String(packingMeta?.padding ?? padding));
          setMakerMaxWidth('512');
        }
        setMakerAnimations(drafts);
        setAlignFrames(true);
        setLoadedAtlas({ name: entry.name, version: entry.version });
        if (drafts?.[0]) {
          setFps(drafts[0].frameRate);
        }
        showNotice(
          `已载入图集 ${entry.name}（${loadedFrames.length} 帧${packingMeta?.mode === 'compact' ? ' · 紧凑装箱' : ''}）`,
        );
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '载入图集失败');
      }
    },
    [nextAnimationId, showNotice],
  );

  const sendSliceToMaker = useCallback(async () => {
    if (!sliceImage || sliceFrames.length === 0) {
      showNotice('没有可送入制作器的帧。');
      return;
    }
    try {
      const stamp = Date.now();
      const idMap = new Map<string, string>();
      const mappedExcluded = new Set<string>();
      const loadedFrames: LoadedImage[] = [];
      for (let index = 0; index < sliceFrames.length; index += 1) {
        const frame = sliceFrames[index]!;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, frame.rect.w);
        canvas.height = Math.max(1, frame.rect.h);
        const context = canvas.getContext('2d');
        if (!context) {
          throw new Error('无法创建画布');
        }
        context.drawImage(
          sliceImage.image,
          frame.rect.x,
          frame.rect.y,
          frame.rect.w,
          frame.rect.h,
          0,
          0,
          frame.rect.w,
          frame.rect.h,
        );
        const dataUrl = canvas.toDataURL('image/png');
        const image = await loadImageUrl(dataUrl);
        const id = `slice-to-maker-${stamp}-${index}`;
        idMap.set(frame.id, id);
        if (excludedSliceIds.has(frame.id)) {
          mappedExcluded.add(id);
        }
        loadedFrames.push({
          id,
          name: frame.name,
          url: dataUrl,
          image,
          width: frame.rect.w,
          height: frame.rect.h,
        });
      }
      const mappedDrafts = sliceAnimations
        ? sliceAnimations.map((draft) => ({
            ...draft,
            id: nextAnimationId(),
            frameIds: draft.frameIds
              .map((frameId) => idMap.get(frameId))
              .filter((frameId): frameId is string => frameId !== undefined),
          }))
        : null;
      setMode('make');
      setMakerFrames(loadedFrames);
      setExcludedMakerIds(mappedExcluded);
      setMakerSelected(0);
      setMakerName(sliceName);
      setMakerPacking(slicePacking);
      if (slicePacking === 'compact') {
        setMakerPadding(slicePackPadding);
        setMakerMaxWidth(slicePackMaxWidth);
      }
      setMakerAnimations(mappedDrafts);
      setLoadedAtlas(null);
      showNotice(
        `已送入制作器：${loadedFrames.length} 帧，保留名称、顺序、排除、动画设置${slicePacking === 'compact' ? '与紧凑装箱参数' : ''}`,
      );
    } catch (error) {
      showNotice(error instanceof Error ? error.message : '送入制作器失败');
    }
  }, [
    excludedSliceIds,
    nextAnimationId,
    showNotice,
    sliceAnimations,
    sliceFrames,
    sliceImage,
    sliceName,
    slicePackMaxWidth,
    slicePackPadding,
    slicePacking,
  ]);

  const sendStudioToMaker = useCallback(
    async (payload: StudioMakerPayload): Promise<void> => {
      const stamp = Date.now();
      const loadedFrames: LoadedImage[] = [];
      for (let index = 0; index < payload.frames.length; index += 1) {
        const frame = payload.frames[index]!;
        const dataUrl = frameToPngDataUrl(frame);
        const image = await loadImageUrl(dataUrl);
        loadedFrames.push({
          id: `studio-${stamp}-${index}`,
          name: frame.name,
          url: dataUrl,
          image,
          width: frame.width,
          height: frame.height,
        });
      }
      const columns = Math.max(1, Math.ceil(Math.sqrt(loadedFrames.length)));
      const animationName = sanitizeFrameName(payload.name) || 'animation';
      const draft: AnimationDraft = {
        id: nextAnimationId(),
        name: animationName,
        frameIds: loadedFrames.map((frame) => frame.id),
        frameRate: String(Math.max(1, Math.round(payload.fps))),
        repeat: payload.loop ? '-1' : '0',
        yoyo: false,
        autoOrder: false,
      };
      setMode('make');
      setMakerFrames(loadedFrames);
      setMakerSelected(0);
      setExcludedMakerIds(new Set());
      setMakerName(sanitizeFrameName(payload.name) || 'sequence');
      setMakerPacking('grid');
      setMakerColumns(String(columns));
      setMakerPadding('0');
      setMakerMaxWidth('512');
      setMakerAnimations([draft]);
      setAlignFrames(true);
      setSpriteAnchor('top-left');
      setFps(String(Math.max(1, Math.round(payload.fps))));
      setLoadedAtlas(null);
      showNotice(
        `已接收 ${loadedFrames.length} 帧并生成动画 ${animationName}（${Math.max(1, Math.round(payload.fps))} FPS）`,
      );
    },
    [nextAnimationId, showNotice],
  );

  const toggleSliceExport = useCallback((id: string) => {
    setExcludedSliceIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const toggleMakerExport = useCallback((id: string) => {
    setExcludedMakerIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const selectAllFrames = useCallback(() => {
    if (mode === 'slice') {
      setExcludedSliceIds(new Set());
    } else {
      setExcludedMakerIds(new Set());
    }
  }, [mode]);

  const clearAllFrames = useCallback(() => {
    if (mode === 'slice') {
      setExcludedSliceIds(new Set(sliceFrames.map((frame) => frame.id)));
    } else {
      setExcludedMakerIds(new Set(makerFrames.map((frame) => frame.id)));
    }
  }, [makerFrames, mode, sliceFrames]);

  const selectOnlyCurrentFrame = useCallback(() => {
    if (mode === 'slice') {
      const current = sliceFrames[sliceSelected];
      setExcludedSliceIds(
        new Set(
          sliceFrames
            .filter((frame) => frame.id !== current?.id)
            .map((frame) => frame.id),
        ),
      );
      return;
    }
    const current = makerFrames[makerSelected];
    setExcludedMakerIds(
      new Set(
        makerFrames
          .filter((frame) => frame.id !== current?.id)
          .map((frame) => frame.id),
      ),
    );
  }, [makerFrames, makerSelected, mode, sliceFrames, sliceSelected]);

  const exportFramesZip = useCallback(() => {
    if (selectedFrameCount === 0) {
      showNotice('请至少选择一帧用于导出。');
      return;
    }
    if (!activeAtlasName) {
      showNotice('请先填写图集名称。');
      return;
    }
    const name = activeAtlasKey;
    const files: Record<string, Uint8Array> = {};
    if (mode === 'slice') {
      if (!sliceImage) {
        showNotice('没有可导出的帧。');
        return;
      }
      for (const frame of sliceExportFrames) {
        const canvas = document.createElement('canvas');
        canvas.width = frame.rect.w;
        canvas.height = frame.rect.h;
        const context = canvas.getContext('2d');
        if (!context) {
          continue;
        }
        context.drawImage(
          sliceImage.image,
          frame.rect.x,
          frame.rect.y,
          frame.rect.w,
          frame.rect.h,
          0,
          0,
          frame.rect.w,
          frame.rect.h,
        );
        files[`${frame.name}.png`] = bytesFromDataUrl(canvas.toDataURL('image/png'));
      }
      if (sliceJson) {
        files[`${name}.json`] = strToU8(`${JSON.stringify(sliceJson, null, 2)}\n`);
      }
    } else {
      for (const frame of makerExportAtlasFrames) {
        files[`${frame.name}.png`] = bytesFromDataUrl(
          imageDataUrl(frame.image),
        );
      }
      if (makerJson) {
        files[`${name}.json`] = strToU8(`${JSON.stringify(makerJson, null, 2)}\n`);
      }
    }
    downloadBlob(zipSync(files, { level: 6 }), `${name}-frames.zip`);
  }, [
    activeAtlasKey,
    activeAtlasName,
    makerExportAtlasFrames,
    makerJson,
    mode,
    selectedFrameCount,
    showNotice,
    sliceExportFrames,
    sliceImage,
    sliceJson,
  ]);

  const activeAtlasImageData = useCallback((): string => {
    if (mode === 'slice') {
      if (!sliceImage) {
        return '';
      }
      if (slicePacking === 'compact') {
        return sliceCompactCanvas?.toDataURL('image/png') ?? '';
      }
      return imageDataUrlFromElement(sliceImage.image);
    }
    return makerExportCanvas?.toDataURL('image/png') ?? '';
  }, [makerExportCanvas, mode, sliceCompactCanvas, sliceImage, slicePacking]);

  const downloadAtlasZip = useCallback(() => {
    const json = mode === 'slice' ? sliceJson : makerJson;
    if (!json) {
      showNotice('没有可导出的图集。');
      return;
    }
    if (validateAtlasDocument(json).some((issue) => issue.severity === 'error')) {
      showNotice('图集校验存在错误，请先修复。');
      return;
    }
    if (!activeAtlasName) {
      showNotice('请先填写图集名称。');
      return;
    }
    const name = activeAtlasKey;
    const atlasImage = activeAtlasImageData();
    if (!atlasImage) {
      showNotice('图集图片尚未生成。');
      return;
    }
    const files: Record<string, Uint8Array> = {
      [`${name}.png`]: bytesFromDataUrl(atlasImage),
      [`${name}.json`]: strToU8(`${JSON.stringify(json, null, 2)}\n`),
    };
    if (mode === 'slice' && sliceImage) {
      for (const frame of sliceExportFrames) {
        const canvas = document.createElement('canvas');
        canvas.width = frame.rect.w;
        canvas.height = frame.rect.h;
        const context = canvas.getContext('2d');
        if (!context) {
          continue;
        }
        context.drawImage(
          sliceImage.image,
          frame.rect.x,
          frame.rect.y,
          frame.rect.w,
          frame.rect.h,
          0,
          0,
          frame.rect.w,
          frame.rect.h,
        );
        files[`frames/${frame.name}.png`] = bytesFromDataUrl(canvas.toDataURL('image/png'));
      }
    }
    downloadBlob(zipSync(files, { level: 6 }), `${name}.zip`);
  }, [
    activeAtlasImageData,
    activeAtlasKey,
    activeAtlasName,
    makerJson,
    mode,
    showNotice,
    sliceExportFrames,
    sliceImage,
    sliceJson,
  ]);

  const saveAtlas = useCallback(async () => {
    const json = mode === 'slice' ? sliceJson : makerJson;
    if (!activeAtlasName) {
      showNotice('请先填写图集名称。');
      return;
    }
    const outputName = activeAtlasKey;
    if (!json || !outputName) {
      showNotice('没有可保存的图集。');
      return;
    }
    if (validateAtlasDocument(json).some((issue) => issue.severity === 'error')) {
      showNotice('图集校验存在错误，请先修复。');
      return;
    }
    const imageData = activeAtlasImageData();
    if (!imageData) {
      showNotice('图集图片尚未生成。');
      return;
    }
    const expectedVersion =
      loadedAtlas && loadedAtlas.name === outputName && loadedAtlas.version !== 'missing'
        ? loadedAtlas.version
        : undefined;
    const postAtlas = async (
      overwrite: boolean,
    ): Promise<{ response: Response; data: AtlasSaveResponse }> => {
      const response = await fetch('/api/atlas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: outputName,
          image: imageData,
          json,
          overwrite,
          ...(expectedVersion ? { expectedVersion } : {}),
        }),
      });
      const data = (await response.json()) as AtlasSaveResponse;
      return { response, data };
    };
    setSaving(true);
    try {
      let result = await postAtlas(false);
      if (result.response.status === 409 && result.data.code === 'exists') {
        const references = result.data.references ?? [];
        const referenceText =
          references.length > 0
            ? `\n\n受影响引用：\n${references.map(formatReference).join('\n')}`
            : '';
        const confirmed = window.confirm(
          `图集「${outputName}」已存在，覆盖会替换同名 PNG 与 JSON。${referenceText}\n\n确认覆盖？`,
        );
        if (!confirmed) {
          showNotice('已取消保存');
          return;
        }
        result = await postAtlas(true);
      }
      if (result.response.status === 409 && result.data.code === 'version_conflict') {
        await refreshAtlasLibrary(true);
      }
      if (!result.response.ok || !result.data.ok) {
        throw new Error(result.data.error || '保存失败');
      }
      const saved = result.data;
      if (saved.name && saved.version) {
        setLoadedAtlas({ name: saved.name, version: saved.version });
      }
      showNotice(
        `已保存到 ${saved.json ?? outputName}（${saved.width ?? 0}×${saved.height ?? 0}，${saved.frameCount ?? 0} 帧）`,
      );
      await refreshAtlasLibrary(true);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }, [
    activeAtlasImageData,
    activeAtlasKey,
    activeAtlasName,
    loadedAtlas,
    makerJson,
    mode,
    refreshAtlasLibrary,
    showNotice,
    sliceJson,
  ]);

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    handleFiles(Array.from(event.dataTransfer.files));
  };

  const sliceFrame = sliceFrames[sliceSelected];
  const activeJson = mode === 'slice' ? sliceJson : makerJson;
  const atlasIssues = useMemo(
    () => (activeJson ? validateAtlasDocument(activeJson) : []),
    [activeJson],
  );
  const atlasErrors = atlasIssues.filter((issue) => issue.severity === 'error').length;
  const fpsFieldInvalid = fps.trim() !== '' && !(Number(fps) > 0);
  const activeFrameById = useMemo(
    () => new Map(activeExportFrames.map((frame) => [frame.id, frame])),
    [activeExportFrames],
  );

  return (
    <div className="sprite-editor" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
      <header className="sprite-header">
        <div className="sprite-brand">
          <div className="sprite-brand-mark">帧</div>
          <div>
            <strong>精灵表工坊</strong>
            <span>
              {projectInfo ? `${projectInfo.name} · ` : ''}切分 · 打包 · 视频/GIF 序列帧 · 动画预览
            </span>
          </div>
        </div>
        <div className="sprite-mode-tabs">
          <button
            type="button"
            className={mode === 'slice' ? 'active' : ''}
            onClick={() => setMode('slice')}
          >
            精灵表切分器
          </button>
          <button
            type="button"
            className={mode === 'make' ? 'active' : ''}
            onClick={() => setMode('make')}
          >
            精灵表制作器
          </button>
          <button
            type="button"
            className={mode === 'studio' ? 'active' : ''}
            onClick={() => setMode('studio')}
          >
            视频 / 序列帧工坊
          </button>
        </div>
        <div className="sprite-header-actions">
          <span className={`sprite-notice${notice ? ' active' : ''}`}>{notice}</span>
          {mode !== 'studio' ? (
            <>
              <button type="button" className="sprite-button" onClick={downloadAtlasZip}>
                下载 ZIP
              </button>
              <button
                type="button"
                className="sprite-button primary"
                onClick={() => void saveAtlas()}
                disabled={saving}
              >
                {saving ? '保存中…' : '保存到项目'}
              </button>
            </>
          ) : null}
        </div>
      </header>

      <SequenceStudio
        onSendToMaker={sendStudioToMaker}
        showNotice={showNotice}
        visible={mode === 'studio'}
      />
      {mode !== 'studio' ? (
      <main className="sprite-body">
        <aside className="sprite-panel sprite-left">
          <section className="sprite-section">
            <div className="sprite-section-head">
              <h2>图集资产库</h2>
              <button
                type="button"
                className="tiny-button"
                disabled={libraryLoading}
                onClick={() => void refreshAtlasLibrary()}
              >
                {libraryLoading ? '刷新中…' : '刷新'}
              </button>
            </div>
            {libraryError ? (
              <p className="sprite-hint is-error">{libraryError}</p>
            ) : atlasLibrary.length === 0 ? (
              <p className="sprite-hint">
                {libraryLoading ? '正在读取图集…' : '暂未发现已保存图集。'}
              </p>
            ) : (
              <div className="sprite-library-list">
                {atlasLibrary.map((entry) => {
                  const errors = entry.issues.filter(
                    (issue) => issue.severity === 'error',
                  ).length;
                  const warnings = entry.issues.length - errors;
                  const canOpen = Boolean(entry.json && entry.image);
                  return (
                    <button
                      type="button"
                      className="sprite-library-item"
                      key={entry.name}
                      disabled={!canOpen}
                      onClick={() => void openLibraryAtlas(entry)}
                    >
                      <strong>{entry.name}</strong>
                      <span>
                        {entry.meta
                          ? `${entry.meta.width}×${entry.meta.height} · ${entry.meta.frameCount} 帧 · ${entry.meta.animationCount} 动画`
                          : '元数据不可用'}
                      </span>
                      <small>
                        {entry.references.length > 0
                          ? `引用 ${entry.references.length} 处：${entry.references
                              .slice(0, 2)
                              .map(formatReference)
                              .join('；')}`
                          : '暂无地图 / 源码引用'}
                      </small>
                      {errors > 0 ? (
                        <small className="is-error">
                          {errors} 错误{warnings > 0 ? ` · ${warnings} 警告` : ''}
                        </small>
                      ) : warnings > 0 ? (
                        <small className="is-warning">{warnings} 警告</small>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          {mode === 'slice' ? (
            <>
              <section className="sprite-section">
                <h2>源精灵表</h2>
                <button
                  type="button"
                  className="sprite-dropzone"
                  onClick={() => sliceInputRef.current?.click()}
                >
                  {sliceImage ? (
                    <>
                      <strong>{sliceImage.name}</strong>
                      <span>
                        {sliceImage.width} × {sliceImage.height} px
                      </span>
                      <em>点击更换图片</em>
                    </>
                  ) : (
                    <>
                      <strong>选择或拖入 PNG 精灵表</strong>
                      <span>透明背景效果最佳</span>
                    </>
                  )}
                </button>
                <input
                  ref={sliceInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) {
                      void loadSliceImage(file);
                    }
                  }}
                />
              </section>

              <section className="sprite-section">
                <div className="sprite-section-head">
                  <h2>切分方式</h2>
                  <div className="sprite-segmented">
                    <button
                      type="button"
                      className={sliceMethod === 'grid' ? 'active' : ''}
                      onClick={() => switchSliceMethod('grid')}
                    >
                      网格
                    </button>
                    <button
                      type="button"
                      className={sliceMethod === 'auto' ? 'active' : ''}
                      onClick={() => switchSliceMethod('auto')}
                    >
                      自动查找
                    </button>
                  </div>
                </div>
                {sliceMethod === 'grid' ? (
                  <div className="sprite-field-grid">
                    <Field label="帧宽" value={grid.frameWidth} onChange={(value) => setGrid({ ...grid, frameWidth: value })} />
                    <Field label="帧高" value={grid.frameHeight} onChange={(value) => setGrid({ ...grid, frameHeight: value })} />
                    <Field label="偏移 X" value={grid.offsetX} onChange={(value) => setGrid({ ...grid, offsetX: value })} />
                    <Field label="偏移 Y" value={grid.offsetY} onChange={(value) => setGrid({ ...grid, offsetY: value })} />
                    <Field label="间距 X" value={grid.gapX} onChange={(value) => setGrid({ ...grid, gapX: value })} />
                    <Field label="间距 Y" value={grid.gapY} onChange={(value) => setGrid({ ...grid, gapY: value })} />
                    <Field label="列数（空=自动）" value={grid.columns} onChange={(value) => setGrid({ ...grid, columns: value })} />
                    <Field label="行数（空=自动）" value={grid.rows} onChange={(value) => setGrid({ ...grid, rows: value })} />
                    <Field label="帧名前缀" value={grid.prefix} onChange={(value) => setGrid({ ...grid, prefix: value })} />
                  </div>
                ) : (
                  <div className="sprite-field-grid">
                    <Field label="Alpha 阈值（1–255）" value={autoSettings.alphaThreshold} onChange={(value) => setAutoSettings({ ...autoSettings, alphaThreshold: value })} />
                    <Field label="最小宽" value={autoSettings.minWidth} onChange={(value) => setAutoSettings({ ...autoSettings, minWidth: value })} />
                    <Field label="最小高" value={autoSettings.minHeight} onChange={(value) => setAutoSettings({ ...autoSettings, minHeight: value })} />
                    <Field label="外扩像素" value={autoSettings.padding} onChange={(value) => setAutoSettings({ ...autoSettings, padding: value })} />
                    <label className="sprite-field">
                      <span>连通性</span>
                      <select
                        value={autoSettings.connectivity}
                        onChange={(event) =>
                          setAutoSettings({
                            ...autoSettings,
                            connectivity: event.target.value === '4' ? '4' : '8',
                          })
                        }
                      >
                        <option value="8">8 邻接</option>
                        <option value="4">4 邻接</option>
                      </select>
                    </label>
                    <button type="button" className="sprite-button wide" onClick={scanSprites}>
                      扫描不透明精灵
                    </button>
                  </div>
                )}
                {sliceMethod === 'grid' && gridCount > MAX_GRID_FRAMES ? (
                  <p className="sprite-hint is-warning">
                    网格共 {gridCount} 帧，超过 {MAX_GRID_FRAMES} 帧上限，仅生成前{' '}
                    {MAX_GRID_FRAMES} 帧；请增大帧尺寸或限制行列数。
                  </p>
                ) : null}
                {sliceMethod === 'auto' ? (
                  <p className="sprite-hint">
                    Alpha 阈值 1–255（0 按 1 处理）；最小尺寸在 padding 外扩前判断。
                  </p>
                ) : null}
              </section>

              <section className="sprite-section">
                <h2>输出</h2>
                <div className="sprite-field">
                  <span>排布方式</span>
                  <div className="sprite-segmented">
                    <button
                      type="button"
                      className={slicePacking === 'grid' ? 'active' : ''}
                      onClick={() => setSlicePacking('grid')}
                    >
                      固定网格
                    </button>
                    <button
                      type="button"
                      className={slicePacking === 'compact' ? 'active' : ''}
                      onClick={() => setSlicePacking('compact')}
                    >
                      紧凑装箱
                    </button>
                  </div>
                </div>
                {slicePacking === 'compact' ? (
                  <>
                    <div className="sprite-field-grid">
                      <Field label="间距 / 外边距 px" value={slicePackPadding} onChange={setSlicePackPadding} />
                      <Field label="最大宽度 px（空=自动）" value={slicePackMaxWidth} onChange={setSlicePackMaxWidth} />
                    </div>
                    {slicePackMaxWidthInvalid ? (
                      <p className="sprite-hint is-warning">
                        最大宽度必须为正数，当前按自动处理。
                      </p>
                    ) : null}
                    {slicePackMaxWidthClamped ? (
                      <p className="sprite-hint is-warning">
                        最大宽度小于单帧宽度 + 间距，已自动放宽至{' '}
                        {sliceExportPacked.layout?.maxWidth} px。
                      </p>
                    ) : null}
                    <p className="sprite-hint">
                      紧凑模式只重排选中的帧，切分预览仍显示原表；导出、保存、校验与动画预览共用紧凑结果。
                    </p>
                  </>
                ) : (
                  <p className="sprite-hint">
                    固定网格：沿用原表矩形位置直接映射导出（保留偏移与间距）。
                  </p>
                )}
                <label className="sprite-field">
                  <span>图集名称</span>
                  <input
                    value={sliceName}
                    onChange={(event) => setSliceName(event.target.value)}
                  />
                </label>
                {!sliceName.trim() ? (
                  <p className="sprite-hint is-warning">请填写图集名称后再导出或保存。</p>
                ) : null}
                {sliceName.trim() && sanitizeFrameName(sliceName) !== sliceName.trim() ? (
                  <p className="sprite-hint is-warning">
                    导出文件名：{sanitizeFrameName(sliceName)}.png（非法 / 非 ASCII 字符已按规则编码）
                  </p>
                ) : null}
                <p className="sprite-hint">
                  当前 {sliceFrames.length} 帧 · 导出 {selectedSliceFrames.length} 帧
                  {sliceMethod === 'grid' && sliceImage
                    ? ` · ${gridConfig.frameWidth} × ${gridConfig.frameHeight}`
                    : ''}
                  {selectedSliceFrames.length > 0
                    ? ` · 输出 ${sliceExportPacked.width} × ${sliceExportPacked.height}`
                    : ''}
                </p>
                <button type="button" className="sprite-button wide" onClick={exportFramesZip}>
                  下载选中帧 PNG ZIP
                </button>
                <button
                  type="button"
                  className="sprite-button wide"
                  disabled={sliceFrames.length === 0}
                  onClick={() => void sendSliceToMaker()}
                >
                  送入制作器调整打包
                </button>
              </section>
            </>
          ) : (
            <>
              <section className="sprite-section">
                <h2>输入帧</h2>
                <button
                  type="button"
                  className="sprite-dropzone"
                  onClick={() => makerInputRef.current?.click()}
                >
                  <strong>选择或拖入多张 PNG</strong>
                  <span>按文件顺序排列，可上下调整</span>
                  <em>支持一次选择多帧</em>
                </button>
                <input
                  ref={makerInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = '';
                    handleFiles(files);
                  }}
                />
              </section>
              <section className="sprite-section">
                <h2>打包设置</h2>
                <div className="sprite-field">
                  <span>排布方式</span>
                  <div className="sprite-segmented">
                    <button
                      type="button"
                      className={makerPacking === 'grid' ? 'active' : ''}
                      onClick={() => setMakerPacking('grid')}
                    >
                      固定网格
                    </button>
                    <button
                      type="button"
                      className={makerPacking === 'compact' ? 'active' : ''}
                      onClick={() => setMakerPacking('compact')}
                    >
                      紧凑装箱
                    </button>
                  </div>
                </div>
                {makerPacking === 'compact' ? (
                  <>
                    <div className="sprite-field-grid">
                      <Field label="间距 / 外边距 px" value={makerPadding} onChange={setMakerPadding} />
                      <Field label="最大宽度 px（空=自动）" value={makerMaxWidth} onChange={setMakerMaxWidth} />
                    </div>
                    {makerMaxWidthInvalid ? (
                      <p className="sprite-hint is-warning">
                        最大宽度必须为正数，当前按自动处理。
                      </p>
                    ) : null}
                    {makerPackMaxWidthClamped ? (
                      <p className="sprite-hint is-warning">
                        最大宽度小于单帧宽度 + 间距，已自动放宽至{' '}
                        {makerExportPacked.layout?.maxWidth} px。
                      </p>
                    ) : null}
                    <p className="sprite-hint">
                      按高度降序逐行紧凑排布；预览、导出、校验与保存共用同一份选中帧打包结果。
                    </p>
                  </>
                ) : (
                  <div className="sprite-field-grid">
                    <Field label="列数" value={makerColumns} onChange={setMakerColumns} />
                    <Field label="间距 px" value={makerPadding} onChange={setMakerPadding} />
                  </div>
                )}
                <label className="sprite-field">
                  <span>图集名称</span>
                  <input value={makerName} onChange={(event) => setMakerName(event.target.value)} />
                </label>
                {!makerName.trim() ? (
                  <p className="sprite-hint is-warning">请填写图集名称后再导出或保存。</p>
                ) : null}
                {makerName.trim() && sanitizeFrameName(makerName) !== makerName.trim() ? (
                  <p className="sprite-hint is-warning">
                    导出文件名：{sanitizeFrameName(makerName)}.png（非法 / 非 ASCII 字符已按规则编码）
                  </p>
                ) : null}
                <p className="sprite-hint">
                  {makerFrames.length} 帧 · 导出 {selectedMakerFrames.length} 帧 ·{' '}
                  {selectedMakerFrames.length > 0
                    ? `输出 ${makerExportPacked.width} × ${makerExportPacked.height}`
                    : '尚未选择导出帧'}
                </p>
                <button type="button" className="sprite-button wide" onClick={exportFramesZip}>
                  下载选中帧 PNG ZIP
                </button>
              </section>
            </>
          )}
        </aside>

        <section className="sprite-stage">
          {mode === 'slice' ? (
            sliceImage ? (
              <>
                <SlicePreview
                  image={sliceImage.image}
                  frames={sliceFrames}
                  selected={sliceSelected}
                  onSelect={setSliceSelected}
                />
                <div className="sprite-stage-caption">
                  {sliceFrame
                    ? `${sliceFrame.name} · x${sliceFrame.rect.x} y${sliceFrame.rect.y} · ${sliceFrame.rect.w}×${sliceFrame.rect.h}`
                    : '没有帧'}
                </div>
              </>
            ) : (
              <EmptyStage text="载入一张精灵表开始切分" />
            )
          ) : makerFrames.length > 0 ? (
            makerExportAtlasFrames.length > 0 ? (
              <>
                <AtlasCanvas
                  frames={makerExportAtlasFrames}
                  size={{
                    width: makerExportPacked.width || 1,
                    height: makerExportPacked.height || 1,
                  }}
                  selected={makerStageSelectedIndex}
                />
                <div className="sprite-stage-caption">
                  {makerSelectedPacked
                    ? `${makerSelectedPacked.name} · x${makerSelectedPacked.x} y${makerSelectedPacked.y} · ${makerSelectedPacked.width}×${makerSelectedPacked.height}`
                    : selectedFrame
                      ? `${makerFinalNameById.get(selectedFrame.id) ?? selectedFrame.name} · 未参与导出`
                      : '没有帧'}
                </div>
              </>
            ) : (
              <EmptyStage
                text="请至少勾选一帧以预览并导出"
                hint="在右侧帧列表勾选「导出此帧」复选框"
              />
            )
          ) : (
            <EmptyStage text="添加多张帧图片开始制作精灵表" />
          )}
        </section>

        <aside className="sprite-panel sprite-right">
          <section className="sprite-section">
            <div className="sprite-section-head">
              <h2>帧列表</h2>
              <span className="sprite-count">{totalFrameCount} 帧</span>
            </div>
            <div className="sprite-frame-tools">
              <label className="sprite-inline-field">
                <span>当前帧名</span>
                <input
                  value={selectedRawFrameName}
                  disabled={!selectedFrame}
                  placeholder="选择一帧后编辑名称"
                  onChange={(event) => renameSelectedFrame(event.target.value)}
                />
              </label>
            </div>
            {selectedFrame && selectedFinalFrameName !== selectedRawFrameName ? (
              <p className="sprite-hint is-warning">
                导出帧名：{selectedFinalFrameName}
                {sanitizeFrameName(selectedRawFrameName) !== selectedRawFrameName
                  ? '（非 ASCII / 非法字符已编码）'
                  : '（重名自动加后缀）'}
              </p>
            ) : null}
            <div className="sprite-frame-tools">
              <label className="sprite-inline-field compact">
                <span>编号前缀</span>
                <input
                  value={numberPrefix}
                  placeholder="frame"
                  onChange={(event) => setNumberPrefix(event.target.value)}
                />
              </label>
              <label className="sprite-inline-field small">
                <span>起始</span>
                <input
                  value={numberStart}
                  placeholder="0"
                  onChange={(event) => setNumberStart(event.target.value)}
                />
              </label>
              <button type="button" className="tiny-button" onClick={renumberFrames}>
                顺序编号
              </button>
              <button type="button" className="tiny-button" onClick={reverseFrames}>
                倒序
              </button>
            </div>
            <div className="sprite-selection-bar">
              <span>
                导出 {selectedFrameCount} / {totalFrameCount} 帧
              </span>
              <button type="button" className="tiny-button" onClick={selectAllFrames}>
                全选
              </button>
              <button type="button" className="tiny-button" onClick={clearAllFrames}>
                清空
              </button>
              <button type="button" className="tiny-button" onClick={selectOnlyCurrentFrame}>
                仅选当前
              </button>
            </div>
            <div className="sprite-frame-list">
              {mode === 'slice'
                ? sliceFrames.map((frame, index) => (
                    <div
                      key={frame.id}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', String(index));
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        const from = Number(event.dataTransfer.getData('text/plain'));
                        if (Number.isInteger(from)) {
                          reorderSliceFrame(from, index);
                        }
                      }}
                      className={`sprite-frame-row${index === sliceSelected ? ' active' : ''}`}
                    >
                      <input
                        type="checkbox"
                        className="sprite-frame-check"
                        checked={!excludedSliceIds.has(frame.id)}
                        title="导出此帧"
                        onChange={() => toggleSliceExport(frame.id)}
                      />
                      <button type="button" onClick={() => setSliceSelected(index)}>
                        <span>{frame.name}</span>
                        <small>
                          {frame.rect.w}×{frame.rect.h} @ {frame.rect.x},{frame.rect.y}
                        </small>
                      </button>
                      <div className="sprite-frame-row-actions">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => moveSliceFrame(index, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={index === sliceFrames.length - 1}
                          onClick={() => moveSliceFrame(index, 1)}
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  ))
                : makerFrames.map((frame, index) => (
                    <div
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', String(index));
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        const from = Number(event.dataTransfer.getData('text/plain'));
                        if (Number.isInteger(from)) {
                          reorderMakerFrame(from, index);
                        }
                      }}
                      className={`sprite-frame-row${index === makerSelected ? ' active' : ''}`}
                      key={frame.id}
                    >
                      <input
                        type="checkbox"
                        className="sprite-frame-check"
                        checked={!excludedMakerIds.has(frame.id)}
                        title="导出此帧"
                        onChange={() => toggleMakerExport(frame.id)}
                      />
                      <button type="button" onClick={() => setMakerSelected(index)}>
                        <span>{makerFinalNameById.get(frame.id) ?? frame.name}</span>
                        <small>
                          {frame.width}×{frame.height}
                        </small>
                      </button>
                      <div className="sprite-frame-row-actions">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => moveMakerFrame(index, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={index === makerFrames.length - 1}
                          onClick={() => moveMakerFrame(index, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => {
                            if (frame.url.startsWith('blob:')) {
                              URL.revokeObjectURL(frame.url);
                              urlsRef.current.delete(frame.url);
                            }
                            setExcludedMakerIds((previous) => {
                              const next = new Set(previous);
                              next.delete(frame.id);
                              return next;
                            });
                            setMakerFrames((previous) =>
                              previous.filter((entry) => entry.id !== frame.id),
                            );
                          }}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
              {totalFrameCount === 0 ? <p className="sprite-hint">暂无帧。</p> : null}
            </div>
          </section>

          <section className="sprite-section">
            <div className="sprite-section-head">
              <h2>图集校验</h2>
              <span className={`sprite-count${atlasErrors > 0 ? ' is-error' : ''}`}>
                {atlasErrors > 0 ? `${atlasErrors} 错误` : '通过'}
              </span>
            </div>
            {!activeJson ? (
              <p className="sprite-hint">生成图集后在此显示校验结果。</p>
            ) : atlasIssues.length === 0 ? (
              <p className="sprite-hint">帧边界、trim 区域与动画引用均通过检查。</p>
            ) : (
              <ul className="sprite-atlas-issues">
                {atlasIssues.map((issue, index) => (
                  <li key={`${issue.message}-${index}`} className={issue.severity}>
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="sprite-section">
            <div className="sprite-section-head">
              <h2>动画预览</h2>
              <div className="sprite-preview-controls">
                <label className="sprite-fps">
                  <span>FPS</span>
                  <input value={fps} onChange={(event) => setFps(event.target.value)} />
                </label>
                <label className="sprite-fps">
                  <span>缩放</span>
                  <select
                    value={previewZoom}
                    onChange={(event) => setPreviewZoom(event.target.value)}
                  >
                    <option value="auto">自动</option>
                    <option value="1">1×</option>
                    <option value="2">2×</option>
                    <option value="3">3×</option>
                    <option value="4">4×</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="sprite-anim-options">
              <label className="sprite-check">
                <input
                  type="checkbox"
                  checked={alignFrames}
                  onChange={(event) => setAlignFrames(event.target.checked)}
                />
                <span>统一帧画布</span>
              </label>
              <label className="sprite-anchor-field">
                <span>对齐</span>
                <select
                  value={spriteAnchor}
                  disabled={!alignFrames}
                  onChange={(event) => setSpriteAnchor(event.target.value as SpriteAnchor)}
                >
                  {ANCHOR_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sprite-check" title="显示当前帧的前一帧与后一帧半透明叠影">
                <input
                  type="checkbox"
                  checked={onionSkin}
                  onChange={(event) => setOnionSkin(event.target.checked)}
                />
                <span>洋葱皮</span>
              </label>
            </div>
            {fpsFieldInvalid ? (
              <p className="sprite-hint is-warning">
                FPS 必须为正数，预览与自动推导动画按 8 处理。
              </p>
            ) : null}
            {alignFrames ? (
              <p className="sprite-hint">
                统一画布 {animationSourceSize.w} × {animationSourceSize.h} ·
                {ANCHOR_LABELS[spriteAnchor]}对齐
                {spriteAnchor === 'top-left' ? '，与 Aseprite 序列帧预览一致' : ''}
              </p>
            ) : (
              <p className="sprite-hint">已关闭统一帧画布，动画按每帧原始包围盒播放。</p>
            )}
            {onionSkin ? (
              <p className="sprite-hint">
                洋葱皮：红色叠影为前一帧，蓝色叠影为后一帧；循环动画首尾相接，非循环动画首尾不跨界，单帧不显示叠影。
              </p>
            ) : null}
            <AnimationPreview
              source={animationSource}
              frames={animationFrames}
              fps={previewFps}
              selected={selectedPreviewIndex}
              align={alignFrames}
              anchor={spriteAnchor}
              sourceSize={animationSourceSize}
              zoom={effectivePreviewZoom}
              animations={activeResolvedAnimations.animations}
              animationSettings={activeResolvedAnimations.settings}
              onionSkin={onionSkin}
            />
            {Object.keys(activeResolvedAnimations.animations).length > 0 ? (
              <p className="sprite-hint">
                动画组：
                {Object.keys(activeResolvedAnimations.animations).join('、')}
              </p>
            ) : null}
          </section>

          <section className="sprite-section">
            <div className="sprite-section-head">
              <h2>动画管理</h2>
              <span className="sprite-count">{activeAnimationDrafts.length} 个</span>
            </div>
            <div className="sprite-animation-toolbar">
              <button type="button" className="tiny-button" onClick={addAnimation}>
                新增动画
              </button>
              {activeDraftsAreAutomatic ? (
                <span className="sprite-hint">自动推导</span>
              ) : (
                <button type="button" className="tiny-button" onClick={resetAnimations}>
                  重置为自动
                </button>
              )}
            </div>
            <p className="sprite-hint">
              运行时动画 key 为 &lt;图集&gt;-&lt;动画名&gt;；repeat：-1 无限循环、0 播放一次、N
              为额外循环次数。调整成员顺序或成员集合后会转为显式管理。
            </p>
            {animationFrames.length === 0 ? (
              <p className="sprite-hint">请先选择至少一帧导出。</p>
            ) : activeAnimationDrafts.length === 0 ? (
              <p className="sprite-hint">
                当前导出帧未形成数字后缀动画组，可点击「新增动画」手动添加。
              </p>
            ) : (
              <div className="sprite-animation-list">
                {activeAnimationDrafts.map((draft, draftIndex) => {
                  const finalName =
                    activeResolvedAnimations.finalNames[draftIndex] ??
                    sanitizeFrameName(draft.name);
                  const runtimeKey = `${activeAtlasKey}-${finalName}`;
                  const displayedIds = draftDisplayedMemberIds(
                    draft,
                    activeExportFrames,
                  );
                  const members = displayedIds.flatMap((id) => {
                    const frame = activeFrameById.get(id);
                    return frame ? [frame] : [];
                  });
                  const memberSet = new Set(draft.frameIds);
                  const availableFrames = activeExportFrames.filter(
                    (frame) => !memberSet.has(frame.id),
                  );
                  const draftFpsInvalid =
                    draft.frameRate.trim() !== '' && !(Number(draft.frameRate) > 0);
                  const repeatNumber = Number(draft.repeat);
                  const draftRepeatInvalid =
                    draft.repeat.trim() !== '' &&
                    !(
                      Number.isFinite(repeatNumber) &&
                      Number.isInteger(repeatNumber) &&
                      repeatNumber >= -1
                    );
                  return (
                    <div className="sprite-animation-card" key={draft.id}>
                      <div className="sprite-animation-card-head">
                        <input
                          className="sprite-animation-name"
                          aria-label="动画名称"
                          placeholder="动画名称"
                          value={draft.name}
                          onChange={(event) =>
                            patchAnimation(draftIndex, { name: event.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="tiny-button danger"
                          onClick={() => deleteAnimation(draftIndex)}
                        >
                          删除
                        </button>
                      </div>
                      <div className="sprite-runtime-key">
                        <code>{runtimeKey}</code>
                        <button
                          type="button"
                          className="tiny-button"
                          onClick={() => void copyText(runtimeKey)}
                        >
                          复制
                        </button>
                      </div>
                      {!draft.name.trim() ? (
                        <p className="sprite-hint is-warning">
                          导出动画名：{finalName}（空名称按默认规则补齐）
                        </p>
                      ) : finalName !== sanitizeFrameName(draft.name) ? (
                        <p className="sprite-hint is-warning">
                          导出动画名：{finalName}（重名自动加后缀）
                        </p>
                      ) : finalName !== draft.name ? (
                        <p className="sprite-hint is-warning">
                          导出动画名：{finalName}（非法 / 非 ASCII 字符已编码）
                        </p>
                      ) : null}
                      <div className="sprite-animation-settings">
                        <label className="sprite-inline-field small">
                          <span>FPS</span>
                          <input
                            value={draft.frameRate}
                            onChange={(event) =>
                              patchAnimation(draftIndex, {
                                frameRate: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label
                          className="sprite-inline-field small"
                          title="-1 无限循环，0 播放一次，N 为额外循环次数"
                        >
                          <span>循环</span>
                          <input
                            value={draft.repeat}
                            onChange={(event) =>
                              patchAnimation(draftIndex, {
                                repeat: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label className="sprite-check">
                          <input
                            type="checkbox"
                            checked={draft.yoyo}
                            onChange={(event) =>
                              patchAnimation(draftIndex, {
                                yoyo: event.target.checked,
                              })
                            }
                          />
                          <span>往返</span>
                        </label>
                      </div>
                      {draftFpsInvalid ? (
                        <p className="sprite-hint is-warning">
                          FPS 必须为正数，导出时按 8 处理。
                        </p>
                      ) : null}
                      {draftRepeatInvalid ? (
                        <p className="sprite-hint is-warning">
                          循环次数需为 &gt;= -1 的整数，导出时按 -1 处理。
                        </p>
                      ) : null}
                      <div className="sprite-animation-members">
                        <div className="sprite-members-head">
                          <span>成员（{members.length}）</span>
                          {members.length > 1 ? (
                            <span className="sprite-hint">顺序即播放顺序</span>
                          ) : null}
                        </div>
                        {members.length === 0 ? (
                          <p className="sprite-hint">
                            {draft.frameIds.length > 0
                              ? '成员均未参与当前导出，保存时不会写入该动画；请检查帧排除状态。'
                              : '尚未添加成员，可从下方选择帧；无成员的动画不会写入图集。'}
                          </p>
                        ) : (
                          <div className="sprite-member-list">
                            {members.map((member, memberIndex) => (
                              <div className="sprite-member-row" key={member.id}>
                                <span title={member.name}>{member.name}</span>
                                <div className="sprite-member-row-actions">
                                  <button
                                    type="button"
                                    title="上移"
                                    disabled={memberIndex === 0}
                                    onClick={() =>
                                      moveAnimationMember(draftIndex, member.id, -1)
                                    }
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    title="下移"
                                    disabled={memberIndex === members.length - 1}
                                    onClick={() =>
                                      moveAnimationMember(draftIndex, member.id, 1)
                                    }
                                  >
                                    ↓
                                  </button>
                                  <button
                                    type="button"
                                    title="移除成员"
                                    onClick={() =>
                                      removeAnimationMember(draftIndex, member.id)
                                    }
                                  >
                                    ×
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        <select
                          className="sprite-member-add"
                          value=""
                          disabled={availableFrames.length === 0}
                          onChange={(event) => {
                            const frameId = event.target.value;
                            if (frameId) {
                              addAnimationMember(draftIndex, frameId);
                            }
                          }}
                        >
                          <option value="">
                            {availableFrames.length > 0 ? '+ 添加帧' : '没有可添加的帧'}
                          </option>
                          {availableFrames.map((frame) => (
                            <option key={frame.id} value={frame.id}>
                              {frame.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </main>
      ) : null}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="sprite-field">
      <span>{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function EmptyStage({
  text,
  hint = '拖入图片或使用左侧按钮载入',
}: {
  text: string;
  hint?: string;
}) {
  return (
    <div className="sprite-empty">
      <strong>{text}</strong>
      <span>{hint}</span>
    </div>
  );
}

function imageDataUrlFromElement(image: HTMLImageElement): string {
  return imageDataUrl(image);
}
