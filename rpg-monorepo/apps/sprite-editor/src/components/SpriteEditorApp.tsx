'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { strToU8, zipSync } from 'fflate';

import {
  animationSequence,
  buildAtlasJson,
  detectSpriteRegions,
  gridFrames,
  groupAnimations,
  packFrames,
  placeFrame,
  reorderItems,
  sanitizeFrameName,
  uniqueFrameNames,
  validateAtlasDocument,
} from '@/lib/sprite-model';
import type { SpriteAnchor, SpriteFrame, SpriteRect } from '@/lib/sprite-model';

type Mode = 'slice' | 'make';
type SliceMethod = 'grid' | 'auto';

interface LoadedImage {
  id: string;
  name: string;
  url: string;
  image: HTMLImageElement;
  width: number;
  height: number;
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
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const frame of frames) {
    context.drawImage(frame.image, frame.x, frame.y);
  }
  return canvas;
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
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [pingpong, setPingpong] = useState(false);
  const [group, setGroup] = useState('');
  const [tick, setTick] = useState(selected);

  const groups = useMemo(() => Object.keys(animations ?? {}), [animations]);
  const activeFrames = useMemo(
    () => animationSequence(frames, animations, group),
    [animations, frames, group],
  );
  const count = activeFrames.length;
  const period = pingpong && count > 1 ? 2 * count - 2 : Math.max(1, count);
  const normalized = count > 0 ? ((tick % period) + period) % period : 0;
  const current =
    pingpong && count > 1 && normalized >= count ? period - normalized : normalized;

  useEffect(() => {
    if (group && !animations?.[group]) {
      setGroup('');
    }
  }, [animations, group]);

  useEffect(() => {
    setTick(Math.min(selected, Math.max(0, count - 1)));
  }, [count, selected]);

  useEffect(() => {
    if (!playing || count <= 1) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setTick((value) => value + 1);
    }, Math.max(33, 1000 / Math.max(1, fps)));
    return () => window.clearInterval(timer);
  }, [count, fps, playing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const frame = activeFrames[current];
    if (!canvas || !source || !frame) {
      return;
    }
    const placement = align
      ? placeFrame(frame.rect, sourceSize.w, sourceSize.h, anchor)
      : {
          x: 0,
          y: 0,
          sourceWidth: Math.max(1, frame.rect.w),
          sourceHeight: Math.max(1, frame.rect.h),
        };
    canvas.width = placement.sourceWidth;
    canvas.height = placement.sourceHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      source,
      frame.rect.x,
      frame.rect.y,
      frame.rect.w,
      frame.rect.h,
      placement.x,
      placement.y,
      frame.rect.w,
      frame.rect.h,
    );
  }, [activeFrames, align, anchor, current, source, sourceSize.h, sourceSize.w]);

  const activeFrame = activeFrames[current];
  const canvasWidth = align
    ? sourceSize.w
    : Math.max(1, activeFrame?.rect.w ?? sourceSize.w);
  const canvasHeight = align
    ? sourceSize.h
    : Math.max(1, activeFrame?.rect.h ?? sourceSize.h);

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
  const [fps, setFps] = useState('8');
  const [alignFrames, setAlignFrames] = useState(true);
  const [spriteAnchor, setSpriteAnchor] = useState<SpriteAnchor>('top-left');
  const [previewZoom, setPreviewZoom] = useState('auto');
  const [numberPrefix, setNumberPrefix] = useState('frame');
  const [numberStart, setNumberStart] = useState('0');

  const [makerFrames, setMakerFrames] = useState<LoadedImage[]>([]);
  const [makerColumns, setMakerColumns] = useState('4');
  const [makerPadding, setMakerPadding] = useState('2');
  const [makerSelected, setMakerSelected] = useState(0);
  const [makerName, setMakerName] = useState('new-atlas');
  const [excludedMakerIds, setExcludedMakerIds] = useState<Set<string>>(() => new Set());

  const sliceInputRef = useRef<HTMLInputElement | null>(null);
  const makerInputRef = useRef<HTMLInputElement | null>(null);
  const urlsRef = useRef<Set<string>>(new Set());

  useEffect(
    () => () => {
      for (const url of urlsRef.current) {
        URL.revokeObjectURL(url);
      }
    },
    [],
  );

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 3500);
  }, []);

  const rememberImage = useCallback((loaded: LoadedImage) => {
    urlsRef.current.add(loaded.url);
    return loaded;
  }, []);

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

  const sliceFrames = useMemo(
    () =>
      orderedSliceFrames.map((frame) => {
        const name = sliceNameOverrides[frame.id];
        return name !== undefined ? { ...frame, name } : frame;
      }),
    [orderedSliceFrames, sliceNameOverrides],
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
    showNotice(frames.length > 0 ? `自动找到 ${frames.length} 个精灵` : '没有找到不透明精灵');
  }, [autoSettings, grid.prefix, showNotice, sliceImage]);

  const switchSliceMethod = useCallback((method: SliceMethod) => {
    setSliceMethod(method);
    setSliceSelected(0);
    setSliceOrder(null);
    setSliceNameOverrides({});
    setExcludedSliceIds(new Set());
  }, []);

  const makerPacked = useMemo(() => {
    const columns = Math.max(1, numberValue(makerColumns, 4));
    const padding = Math.max(0, numberValue(makerPadding, 2));
    const names = uniqueFrameNames(makerFrames.map((frame) => frame.name));
    return packFrames(
      makerFrames.map((frame, index) => ({
        id: frame.id,
        name: names[index] ?? `frame_${index}`,
        width: frame.width,
        height: frame.height,
      })),
      columns,
      padding,
    );
  }, [makerColumns, makerFrames, makerPadding]);

  const makerAtlasFrames = useMemo(() => {
    return makerPacked.frames.flatMap((frame) => {
      const image = makerFrames.find((entry) => entry.id === frame.id)?.image;
      if (!image) {
        return [];
      }
      return [{ ...frame, image }];
    });
  }, [makerFrames, makerPacked.frames]);

  const selectedSliceFrames = useMemo(
    () => sliceFrames.filter((frame) => !excludedSliceIds.has(frame.id)),
    [excludedSliceIds, sliceFrames],
  );

  const selectedMakerFrames = useMemo(
    () => makerFrames.filter((frame) => !excludedMakerIds.has(frame.id)),
    [excludedMakerIds, makerFrames],
  );

  const makerExportPacked = useMemo(() => {
    const columns = Math.max(
      1,
      Math.min(numberValue(makerColumns, 4), selectedMakerFrames.length || 1),
    );
    const padding = Math.max(0, numberValue(makerPadding, 2));
    const names = uniqueFrameNames(selectedMakerFrames.map((frame) => frame.name));
    return packFrames(
      selectedMakerFrames.map((frame, index) => ({
        id: frame.id,
        name: names[index] ?? `frame_${index}`,
        width: frame.width,
        height: frame.height,
      })),
      columns,
      padding,
    );
  }, [makerColumns, makerPadding, selectedMakerFrames]);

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

  const sliceExportFrames = useMemo(() => {
    const names = uniqueFrameNames(selectedSliceFrames.map((frame) => frame.name));
    return selectedSliceFrames.map((frame, index) => ({
      ...frame,
      name: names[index] ?? frame.name,
    }));
  }, [selectedSliceFrames]);

  const sliceAtlasFrames = useMemo(
    () =>
      sliceExportFrames.map((frame) => ({
        name: frame.name,
        x: frame.rect.x,
        y: frame.rect.y,
        w: frame.rect.w,
        h: frame.rect.h,
      })),
    [sliceExportFrames],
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
      sliceImage && sliceExportFrames.length > 0
        ? buildAtlasJson(
            sliceAtlasFrames,
            `${sanitizeFrameName(sliceName)}.png`,
            sliceImage.width,
            sliceImage.height,
            groupAnimations(sliceExportFrames.map((frame) => frame.name)),
            { align: alignFrames, anchor: spriteAnchor },
          )
        : null,
    [
      alignFrames,
      sliceAtlasFrames,
      sliceExportFrames,
      sliceImage,
      sliceName,
      spriteAnchor,
    ],
  );

  const makerJson = useMemo(
    () =>
      makerExportAtlasFrames.length > 0
        ? buildAtlasJson(
            makerAtlasJsonFrames,
            `${sanitizeFrameName(makerName)}.png`,
            makerExportPacked.width,
            makerExportPacked.height,
            groupAnimations(makerExportPacked.frames.map((frame) => frame.name)),
            { align: alignFrames, anchor: spriteAnchor },
          )
        : null,
    [
      alignFrames,
      makerAtlasJsonFrames,
      makerExportAtlasFrames.length,
      makerExportPacked,
      makerName,
      spriteAnchor,
    ],
  );

  const animationFrames = useMemo(() => {
    if (mode === 'slice') {
      return sliceFrames.map((frame) => ({ name: frame.name, rect: frame.rect }));
    }
    return makerPacked.frames.map((frame) => ({
      name: frame.name,
      rect: { x: frame.x, y: frame.y, w: frame.width, h: frame.height },
    }));
  }, [makerPacked.frames, mode, sliceFrames]);

  const animationSourceSize = useMemo(() => {
    if (mode === 'slice') {
      return {
        w: Math.max(1, ...sliceFrames.map((frame) => frame.rect.w)),
        h: Math.max(1, ...sliceFrames.map((frame) => frame.rect.h)),
      };
    }
    return {
      w: Math.max(1, makerPacked.cellWidth),
      h: Math.max(1, makerPacked.cellHeight),
    };
  }, [makerPacked.cellHeight, makerPacked.cellWidth, mode, sliceFrames]);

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

  const makerAnimationSource = useMemo(
    () =>
      renderAtlasCanvas(makerAtlasFrames, {
        width: makerPacked.width,
        height: makerPacked.height,
      }),
    [makerAtlasFrames, makerPacked.height, makerPacked.width],
  );

  const animationSource =
    mode === 'slice' ? sliceImage?.image ?? null : makerAnimationSource;

  const totalFrameCount = mode === 'slice' ? sliceFrames.length : makerFrames.length;
  const selectedFrameCount =
    mode === 'slice' ? selectedSliceFrames.length : selectedMakerFrames.length;
  const selectedFrame =
    mode === 'slice' ? sliceFrames[sliceSelected] : makerFrames[makerSelected];
  const selectedFrameName = selectedFrame?.name ?? '';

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
    const name = sanitizeFrameName(mode === 'slice' ? sliceName : makerName);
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
    makerExportAtlasFrames,
    makerJson,
    makerName,
    mode,
    selectedFrameCount,
    showNotice,
    sliceExportFrames,
    sliceImage,
    sliceJson,
    sliceName,
  ]);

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
    const name = sanitizeFrameName(mode === 'slice' ? sliceName : makerName);
    let atlasImage = '';
    if (mode === 'slice' && sliceImage) {
      atlasImage = imageDataUrlFromElement(sliceImage.image);
    } else if (mode === 'make') {
      const canvas = renderAtlasCanvas(makerExportAtlasFrames, {
        width: makerExportPacked.width,
        height: makerExportPacked.height,
      });
      atlasImage = canvas?.toDataURL('image/png') ?? '';
    }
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
    makerExportAtlasFrames,
    makerExportPacked.height,
    makerExportPacked.width,
    makerJson,
    makerName,
    mode,
    showNotice,
    sliceExportFrames,
    sliceImage,
    sliceJson,
    sliceName,
  ]);

  const saveAtlas = useCallback(async () => {
    const json = mode === 'slice' ? sliceJson : makerJson;
    const outputName = sanitizeFrameName(mode === 'slice' ? sliceName : makerName);
    if (!json || !outputName) {
      showNotice('没有可保存的图集。');
      return;
    }
    if (validateAtlasDocument(json).some((issue) => issue.severity === 'error')) {
      showNotice('图集校验存在错误，请先修复。');
      return;
    }
    let imageData = '';
    if (mode === 'slice' && sliceImage) {
      imageData = imageDataUrlFromElement(sliceImage.image);
    } else if (mode === 'make') {
      const canvas = renderAtlasCanvas(makerExportAtlasFrames, {
        width: makerExportPacked.width,
        height: makerExportPacked.height,
      });
      imageData = canvas?.toDataURL('image/png') ?? '';
    }
    if (!imageData) {
      showNotice('图集图片尚未生成。');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/atlas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: outputName, image: imageData, json }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; json?: string };
      if (!response.ok || !data.ok) {
        throw new Error(data.error || '保存失败');
      }
      showNotice(`已保存到 ${data.json ?? outputName}`);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }, [
    makerExportAtlasFrames,
    makerExportPacked.height,
    makerExportPacked.width,
    makerJson,
    makerName,
    mode,
    showNotice,
    sliceImage,
    sliceJson,
    sliceName,
  ]);

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    handleFiles(Array.from(event.dataTransfer.files));
  };

  const sliceFrame = sliceFrames[sliceSelected];
  const makerFrame = makerPacked.frames[makerSelected];
  const activeJson = mode === 'slice' ? sliceJson : makerJson;
  const atlasIssues = useMemo(
    () => (activeJson ? validateAtlasDocument(activeJson) : []),
    [activeJson],
  );
  const atlasErrors = atlasIssues.filter((issue) => issue.severity === 'error').length;

  return (
    <div className="sprite-editor" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
      <header className="sprite-header">
        <div className="sprite-brand">
          <div className="sprite-brand-mark">帧</div>
          <div>
            <strong>月影精灵表工坊</strong>
            <span>切分 · 打包 · 动画预览</span>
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
        </div>
        <div className="sprite-header-actions">
          <span className={`sprite-notice${notice ? ' active' : ''}`}>{notice}</span>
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
        </div>
      </header>

      <main className="sprite-body">
        <aside className="sprite-panel sprite-left">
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
                    <Field label="Alpha 阈值" value={autoSettings.alphaThreshold} onChange={(value) => setAutoSettings({ ...autoSettings, alphaThreshold: value })} />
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
              </section>

              <section className="sprite-section">
                <h2>输出</h2>
                <label className="sprite-field">
                  <span>图集名称</span>
                  <input
                    value={sliceName}
                    onChange={(event) => setSliceName(event.target.value)}
                  />
                </label>
                <p className="sprite-hint">
                  当前 {sliceFrames.length} 帧 · 导出 {selectedSliceFrames.length} 帧
                  {sliceMethod === 'grid' && sliceImage
                    ? ` · ${gridConfig.frameWidth} × ${gridConfig.frameHeight}`
                    : ''}
                </p>
                <button type="button" className="sprite-button wide" onClick={exportFramesZip}>
                  下载选中帧 PNG ZIP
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
                <div className="sprite-field-grid">
                  <Field label="列数" value={makerColumns} onChange={setMakerColumns} />
                  <Field label="间距 px" value={makerPadding} onChange={setMakerPadding} />
                </div>
                <label className="sprite-field">
                  <span>图集名称</span>
                  <input value={makerName} onChange={(event) => setMakerName(event.target.value)} />
                </label>
                <p className="sprite-hint">
                  {makerFrames.length} 帧 · 导出 {selectedMakerFrames.length} 帧 · 输出{' '}
                  {makerExportPacked.width} × {makerExportPacked.height}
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
            <>
              <AtlasCanvas
                frames={makerAtlasFrames}
                size={{ width: makerPacked.width, height: makerPacked.height }}
                selected={makerSelected}
              />
              <div className="sprite-stage-caption">
                {makerFrame
                  ? `${makerFrame.name} · x${makerFrame.x} y${makerFrame.y}`
                  : '没有帧'}
              </div>
            </>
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
                  value={selectedFrameName}
                  disabled={!selectedFrame}
                  placeholder="选择一帧后编辑名称"
                  onChange={(event) => renameSelectedFrame(event.target.value)}
                />
              </label>
            </div>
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
                        <span>{frame.name}</span>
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
                            URL.revokeObjectURL(frame.url);
                            urlsRef.current.delete(frame.url);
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
            </div>
            {alignFrames ? (
              <p className="sprite-hint">
                统一画布 {animationSourceSize.w} × {animationSourceSize.h} ·
                {ANCHOR_LABELS[spriteAnchor]}对齐
                {spriteAnchor === 'top-left' ? '，与 Aseprite 序列帧预览一致' : ''}
              </p>
            ) : (
              <p className="sprite-hint">已关闭统一帧画布，动画按每帧原始包围盒播放。</p>
            )}
            <AnimationPreview
              source={animationSource}
              frames={animationFrames}
              fps={numberValue(fps, 8)}
              selected={mode === 'slice' ? sliceSelected : makerSelected}
              align={alignFrames}
              anchor={spriteAnchor}
              sourceSize={animationSourceSize}
              zoom={effectivePreviewZoom}
              animations={activeJson?.animations}
            />
            {activeJson?.animations ? (
              <p className="sprite-hint">
                动画组：{Object.keys(activeJson.animations).join('、') || '无'}
              </p>
            ) : null}
          </section>
        </aside>
      </main>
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

function EmptyStage({ text }: { text: string }) {
  return (
    <div className="sprite-empty">
      <strong>{text}</strong>
      <span>拖入图片或使用左侧按钮载入</span>
    </div>
  );
}

function imageDataUrlFromElement(image: HTMLImageElement): string {
  return imageDataUrl(image);
}
