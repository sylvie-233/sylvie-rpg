/** 精灵表切分/打包与 TexturePacker JSON Hash 兼容模型。 */

import { sanitizeFrameName } from '@sylvie/rpg-content-tools';
import type {
  AtlasAnimationSetting,
  AtlasAnimationSettings,
  AtlasDocument,
  AtlasFrameEntry,
} from '@sylvie/rpg-content-tools';

export { sanitizeFrameName, validateAtlasDocument } from '@sylvie/rpg-content-tools';
export type {
  AtlasAnimationSetting,
  AtlasAnimationSettings,
  AtlasDocument,
  AtlasFrameEntry,
  AtlasRect,
  AtlasValidationIssue,
} from '@sylvie/rpg-content-tools';

export interface SpriteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteFrame {
  id: string;
  name: string;
  rect: SpriteRect;
}

export interface FrameInput {
  id: string;
  name: string;
  width: number;
  height: number;
}

export interface PackedFrame extends FrameInput {
  x: number;
  y: number;
}

export type AtlasPackMode = 'grid' | 'compact';

/** 打包排布元数据；grid 记录列数，compact 记录最大宽度与间距。 */
export interface PackedAtlasLayout {
  mode: AtlasPackMode;
  padding: number;
  columns?: number;
  maxWidth?: number;
}

export interface PackedAtlas {
  width: number;
  height: number;
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  padding: number;
  frames: PackedFrame[];
  /** 排布模式；旧调用可忽略，默认按 grid 处理。 */
  mode?: AtlasPackMode;
  /** 排布参数与有效宽度限制，便于 UI 与重新打开图集时恢复设置。 */
  layout?: PackedAtlasLayout;
}

export interface CompactPackOptions {
  /** 帧之间以及画布上/左边缘的最小间距；默认 0。 */
  padding?: number;
  /** 画布最大宽度；省略或 <= 0 时按帧面积自动估算。小于单帧宽度 + 间距时自动放宽。 */
  maxWidth?: number;
}

export interface PackFramesOptions {
  /** 排布方式；默认 grid（保持旧行为）。 */
  mode?: AtlasPackMode;
  /** grid 模式的列数；compact 模式忽略。 */
  columns?: number;
  /** 帧间距；compact 模式同时作为上/左外边距。 */
  padding?: number;
  /** compact 模式的最大画布宽度。 */
  maxWidth?: number;
}

/** 写入 atlas meta.packing 的排布信息，供资产库重新打开时恢复模式与参数。 */
export interface AtlasPackingMeta {
  mode: AtlasPackMode;
  padding?: number;
  columns?: number;
  maxWidth?: number;
}

export type SpriteAnchor =
  | 'top-left'
  | 'top-center'
  | 'center'
  | 'bottom-center'
  | 'bottom-left';

export interface AtlasBuildOptions {
  /** 是否把所有帧归一化到同一源画布。默认 true。 */
  align?: boolean;
  /** 帧在源画布中的对齐方式，默认 top-left（与 Aseprite 一致）。 */
  anchor?: SpriteAnchor;
  /** 可选的逐动画播放设置；仅保留 animations 中存在的动画。 */
  animationSettings?: AtlasAnimationSettings;
  /** 可选排布元数据，写入 meta.packing，便于重新打开图集时恢复排布设置。 */
  packing?: AtlasPackingMeta;
}

export interface FramePlacement {
  x: number;
  y: number;
  sourceWidth: number;
  sourceHeight: number;
}

export interface GridSliceOptions {
  frameWidth: number;
  frameHeight: number;
  offsetX?: number;
  offsetY?: number;
  gapX?: number;
  gapY?: number;
  columns?: number;
  rows?: number;
  prefix?: string;
}

export interface DetectOptions {
  alphaThreshold?: number;
  minWidth?: number;
  minHeight?: number;
  padding?: number;
  connectivity?: 4 | 8;
}

/** 网格切分帧数上限，避免 1×1 网格在超大图上冻结页面。 */
export const MAX_GRID_FRAMES = 4096;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function positiveInt(value: number, fallback = 1): number {
  return Number.isFinite(value) ? Math.max(1, Math.round(value)) : fallback;
}

function nonNegativeInt(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : fallback;
}

function positiveDimension(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.round(value)) : 1;
}

/**
 * 生成全局唯一的帧名。
 * 顺序处理每个名称；若候选名已被占用，就一直递增 `_2`、`_3`… 直到找到空位，
 * 因此 `['a', 'a', 'a_2']` 不会产生重名。
 */
export function uniqueFrameNames(names: string[]): string[] {
  const used = new Set<string>();
  const result: string[] = [];
  for (const name of names) {
    const base = sanitizeFrameName(name);
    let candidate = base;
    if (used.has(candidate)) {
      let suffix = 2;
      while (used.has(`${base}_${suffix}`)) {
        suffix += 1;
      }
      candidate = `${base}_${suffix}`;
    }
    used.add(candidate);
    result.push(candidate);
  }
  return result;
}

interface GridMetrics {
  frameWidth: number;
  frameHeight: number;
  offsetX: number;
  offsetY: number;
  gapX: number;
  gapY: number;
  columns: number;
  rows: number;
}

function gridMetrics(
  imageWidth: number,
  imageHeight: number,
  options: GridSliceOptions,
): GridMetrics {
  const frameWidth = positiveInt(options.frameWidth, 32);
  const frameHeight = positiveInt(options.frameHeight, 32);
  const offsetX = Math.max(0, Math.round(options.offsetX ?? 0));
  const offsetY = Math.max(0, Math.round(options.offsetY ?? 0));
  const gapX = Math.max(0, Math.round(options.gapX ?? 0));
  const gapY = Math.max(0, Math.round(options.gapY ?? 0));
  const maxColumns = Math.max(
    0,
    Math.floor((imageWidth - offsetX + gapX) / (frameWidth + gapX)),
  );
  const maxRows = Math.max(
    0,
    Math.floor((imageHeight - offsetY + gapY) / (frameHeight + gapY)),
  );
  const columns = clamp(positiveInt(options.columns ?? maxColumns, maxColumns), 1, maxColumns);
  const rows = clamp(positiveInt(options.rows ?? maxRows, maxRows), 1, maxRows);
  return { frameWidth, frameHeight, offsetX, offsetY, gapX, gapY, columns, rows };
}

/** 计算网格切分的总帧数（不受 MAX_GRID_FRAMES 截断），供 UI 提示。 */
export function gridFrameCount(
  imageWidth: number,
  imageHeight: number,
  options: GridSliceOptions,
): number {
  if (
    !Number.isFinite(imageWidth) ||
    !Number.isFinite(imageHeight) ||
    imageWidth <= 0 ||
    imageHeight <= 0
  ) {
    return 0;
  }
  const metrics = gridMetrics(imageWidth, imageHeight, options);
  return metrics.columns * metrics.rows;
}

/** 按固定网格切分；可通过 columns/rows 限制数量，最多输出 MAX_GRID_FRAMES 帧。 */
export function gridFrames(
  imageWidth: number,
  imageHeight: number,
  options: GridSliceOptions,
): SpriteFrame[] {
  if (
    !Number.isFinite(imageWidth) ||
    !Number.isFinite(imageHeight) ||
    imageWidth <= 0 ||
    imageHeight <= 0
  ) {
    return [];
  }
  const { frameWidth, frameHeight, offsetX, offsetY, gapX, gapY, columns, rows } =
    gridMetrics(imageWidth, imageHeight, options);
  const prefix = options.prefix?.trim() || 'frame';
  const frames: SpriteFrame[] = [];
  outer: for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (frames.length >= MAX_GRID_FRAMES) {
        break outer;
      }
      const x = offsetX + column * (frameWidth + gapX);
      const y = offsetY + row * (frameHeight + gapY);
      if (x + frameWidth > imageWidth || y + frameHeight > imageHeight) {
        continue;
      }
      const index = frames.length;
      frames.push({
        id: `grid-${index}`,
        name: `${prefix}_${String(index).padStart(3, '0')}`,
        rect: { x, y, w: frameWidth, h: frameHeight },
      });
    }
  }
  return frames;
}

/**
 * 透明背景自动找图：对 alpha 通道做连通区域分析（默认 8 连通），
 * 合并成包围盒。适合帧之间有透明间隔的精灵表。
 */
export function detectSpriteRegions(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  options: DetectOptions = {},
): SpriteRect[] {
  const requestedThreshold = options.alphaThreshold ?? 1;
  const alphaThreshold = clamp(
    Number.isFinite(requestedThreshold) ? Math.round(requestedThreshold) : 1,
    1,
    255,
  );
  const requestedMinWidth = options.minWidth ?? 1;
  const requestedMinHeight = options.minHeight ?? 1;
  const minWidth = Math.max(
    1,
    Number.isFinite(requestedMinWidth) ? Math.round(requestedMinWidth) : 1,
  );
  const minHeight = Math.max(
    1,
    Number.isFinite(requestedMinHeight) ? Math.round(requestedMinHeight) : 1,
  );
  const padding = Math.max(0, Math.round(options.padding ?? 0));
  const connectivity = options.connectivity ?? 8;
  const total = width * height;
  if (width <= 0 || height <= 0 || pixels.length < total * 4) {
    return [];
  }
  const visited = new Uint8Array(total);
  const boxes: SpriteRect[] = [];
  const neighbors =
    connectivity === 8
      ? [
          [-1, -1], [0, -1], [1, -1],
          [-1, 0], [1, 0],
          [-1, 1], [0, 1], [1, 1],
        ]
      : [
          [0, -1],
          [-1, 0],
          [1, 0],
          [0, 1],
        ];

  for (let start = 0; start < total; start += 1) {
    if (visited[start] || pixels[start * 4 + 3]! < alphaThreshold) {
      continue;
    }
    const stack = [start];
    visited[start] = 1;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    while (stack.length > 0) {
      const index = stack.pop()!;
      const x = index % width;
      const y = Math.floor(index / width);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      for (const [dx, dy] of neighbors) {
        const nx = x + dx!;
        const ny = y + dy!;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
          continue;
        }
        const next = ny * width + nx;
        if (!visited[next] && pixels[next * 4 + 3]! >= alphaThreshold) {
          visited[next] = 1;
          stack.push(next);
        }
      }
    }
    const coreWidth = maxX - minX + 1;
    const coreHeight = maxY - minY + 1;
    if (coreWidth < minWidth || coreHeight < minHeight) {
      continue;
    }
    const rect = {
      x: Math.max(0, minX - padding),
      y: Math.max(0, minY - padding),
      w: Math.min(width, maxX + padding + 1) - Math.max(0, minX - padding),
      h: Math.min(height, maxY + padding + 1) - Math.max(0, minY - padding),
    };
    boxes.push(rect);
  }

  return boxes.sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y));
}

/** 固定列数排布多帧，输出 atlas 尺寸与每帧位置。默认排布方式，行为与旧版一致。 */
export function packFrames(
  frames: FrameInput[],
  columns: number,
  padding?: number,
): PackedAtlas;
export function packFrames(
  frames: FrameInput[],
  options: PackFramesOptions,
): PackedAtlas;
export function packFrames(
  frames: FrameInput[],
  columnsOrOptions: number | PackFramesOptions,
  padding = 0,
): PackedAtlas {
  if (typeof columnsOrOptions === 'object' && columnsOrOptions !== null) {
    return packFramesWithMode(frames, columnsOrOptions);
  }
  const columns = columnsOrOptions;
  const safeColumns = Number.isFinite(columns) ? Math.max(1, Math.round(columns)) : 1;
  const safePadding = nonNegativeInt(padding, 0);
  const cellWidth = Math.max(1, ...frames.map((frame) => frame.width));
  const cellHeight = Math.max(1, ...frames.map((frame) => frame.height));
  const rows = Math.max(1, Math.ceil(frames.length / safeColumns));
  const width =
    safePadding + safeColumns * cellWidth + Math.max(0, safeColumns - 1) * safePadding;
  const height =
    safePadding + rows * cellHeight + Math.max(0, rows - 1) * safePadding;
  const packed = frames.map((frame, index) => {
    const column = index % safeColumns;
    const row = Math.floor(index / safeColumns);
    return {
      ...frame,
      x: safePadding + column * (cellWidth + safePadding),
      y: safePadding + row * (cellHeight + safePadding),
    };
  });
  return {
    width,
    height,
    columns: safeColumns,
    rows,
    cellWidth,
    cellHeight,
    padding: safePadding,
    frames: packed,
    mode: 'grid',
    layout: {
      mode: 'grid',
      padding: safePadding,
      columns: safeColumns,
    },
  };
}

/**
 * 紧凑装箱：按高度降序、宽度降序、原始顺序稳定排序后逐行货架排布（shelf）。
 * - 所有坐标与画布尺寸为整数；输出 frames 保持输入顺序，避免动画帧顺序被打乱；
 * - padding 作为上/左外边距与帧之间最小间距，画布贴合最后一帧的右/下边缘（与 grid 一致，无额外尾部边距）；
 * - maxWidth 省略时按帧总面积估算目标宽度；若 maxWidth 小于「单帧最大宽度 + padding」则自动放宽；
 * - 空输入返回 0×0 画布；相同输入与参数始终得到相同结果。
 */
export function packFramesCompact(
  frames: FrameInput[],
  options?: CompactPackOptions,
): PackedAtlas;
/** 位置参数快捷形式：packFramesCompact(frames, padding, maxWidth)。 */
export function packFramesCompact(
  frames: FrameInput[],
  padding: number,
  maxWidth?: number,
): PackedAtlas;
export function packFramesCompact(
  frames: FrameInput[],
  optionsOrPadding: CompactPackOptions | number = {},
  positionalMaxWidth?: number,
): PackedAtlas {
  const options: CompactPackOptions =
    typeof optionsOrPadding === 'number'
      ? { padding: optionsOrPadding, maxWidth: positionalMaxWidth }
      : optionsOrPadding;
  const safePadding = nonNegativeInt(options.padding, 0);
  const requestedMaxWidth =
    typeof options.maxWidth === 'number' &&
    Number.isFinite(options.maxWidth) &&
    options.maxWidth > 0
      ? Math.max(1, Math.round(options.maxWidth))
      : undefined;
  if (frames.length === 0) {
    return {
      width: 0,
      height: 0,
      columns: 0,
      rows: 0,
      cellWidth: 0,
      cellHeight: 0,
      padding: safePadding,
      frames: [],
      mode: 'compact',
      layout: {
        mode: 'compact',
        padding: safePadding,
        ...(requestedMaxWidth !== undefined ? { maxWidth: requestedMaxWidth } : {}),
      },
    };
  }
  const normalized = frames.map((frame, index) => ({
    frame,
    index,
    width: positiveDimension(frame.width),
    height: positiveDimension(frame.height),
  }));
  const cellWidth = Math.max(...normalized.map((entry) => entry.width));
  const cellHeight = Math.max(...normalized.map((entry) => entry.height));
  const minCanvasWidth = safePadding + cellWidth;
  const effectiveMaxWidth =
    requestedMaxWidth !== undefined
      ? Math.max(requestedMaxWidth, minCanvasWidth)
      : undefined;
  let targetWidth: number;
  if (effectiveMaxWidth !== undefined) {
    targetWidth = effectiveMaxWidth;
  } else {
    const totalCellArea = normalized.reduce(
      (sum, entry) =>
        sum + (entry.width + safePadding) * (entry.height + safePadding),
      0,
    );
    targetWidth = Math.max(minCanvasWidth, Math.ceil(Math.sqrt(totalCellArea)));
  }
  const sorted = [...normalized].sort(
    (left, right) =>
      right.height - left.height ||
      right.width - left.width ||
      left.index - right.index,
  );
  const placements: (PackedFrame | undefined)[] = new Array(frames.length);
  let rowStartY = safePadding;
  let shelfHeight = 0;
  let cursorX = safePadding;
  let rowFrameCount = 0;
  let rows = 0;
  let columns = 0;
  let canvasWidth = 0;
  let canvasHeight = 0;
  let started = false;
  const startShelf = (): void => {
    if (started) {
      rowStartY += shelfHeight + safePadding;
    }
    started = true;
    cursorX = safePadding;
    shelfHeight = 0;
    rowFrameCount = 0;
    rows += 1;
  };
  for (const entry of sorted) {
    if (!started) {
      startShelf();
    } else if (rowFrameCount > 0 && cursorX + entry.width > targetWidth) {
      startShelf();
    }
    const x = cursorX;
    const y = rowStartY;
    placements[entry.index] = {
      ...entry.frame,
      width: entry.width,
      height: entry.height,
      x,
      y,
    };
    cursorX += entry.width + safePadding;
    shelfHeight = Math.max(shelfHeight, entry.height);
    rowFrameCount += 1;
    columns = Math.max(columns, rowFrameCount);
    canvasWidth = Math.max(canvasWidth, x + entry.width);
    canvasHeight = Math.max(canvasHeight, y + entry.height);
  }
  return {
    width: canvasWidth,
    height: canvasHeight,
    columns,
    rows,
    cellWidth,
    cellHeight,
    padding: safePadding,
    frames: placements.filter((frame): frame is PackedFrame => frame !== undefined),
    mode: 'compact',
    layout: {
      mode: 'compact',
      padding: safePadding,
      maxWidth: targetWidth,
    },
  };
}

/** 按排布方式选择打包函数；默认 grid，保持已有调用行为。 */
export function packFramesWithMode(
  frames: FrameInput[],
  options: PackFramesOptions = {},
): PackedAtlas {
  if (options.mode === 'compact') {
    return packFramesCompact(frames, {
      padding: options.padding,
      maxWidth: options.maxWidth,
    });
  }
  return packFrames(frames, options.columns ?? 1, options.padding ?? 0);
}

/**
 * 从帧名前缀自动生成动画组，例如 hero-walk-down-0..3。
 * 识别出组后，组内顺序严格跟随传入帧顺序：拖拽/倒序会同步影响动画播放顺序；
 * 网格或已有图集按文件名/数字后缀顺序传入时，自然保持数字顺序兼容。
 */
export function groupAnimations(
  frameNames: string[],
): Record<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const name of frameNames) {
    const match = /^(.*?)[-_ ]?(\d+)$/.exec(name);
    if (!match) {
      continue;
    }
    const group = match[1] ?? '';
    if (!group) {
      continue;
    }
    const entries = groups.get(group) ?? [];
    entries.push(name);
    groups.set(group, entries);
  }
  const animations: Record<string, string[]> = {};
  for (const [group, entries] of groups) {
    if (entries.length < 2) {
      continue;
    }
    animations[group] = entries;
  }
  return animations;
}

/**
 * 计算一帧在统一源画布中的落点。
 * 左上角与 Aseprite 导入序列帧的默认对齐方式一致；
 * 底部居中适合脚底基线一致的行走图，居中适合图标/通用精灵。
 */
export function placeFrame(
  frame: { w: number; h: number },
  sourceWidth: number,
  sourceHeight: number,
  anchor: SpriteAnchor,
): FramePlacement {
  const width = Math.max(1, Math.round(sourceWidth));
  const height = Math.max(1, Math.round(sourceHeight));
  const x =
    anchor === 'top-left' || anchor === 'bottom-left'
      ? 0
      : Math.max(0, Math.floor((width - frame.w) / 2));
  const y =
    anchor === 'top-left' || anchor === 'top-center'
      ? 0
      : anchor === 'bottom-center' || anchor === 'bottom-left'
        ? Math.max(0, height - frame.h)
        : Math.max(0, Math.floor((height - frame.h) / 2));
  return { x, y, sourceWidth: width, sourceHeight: height };
}

/**
 * 生成 TexturePacker JSON Hash。
 * 默认把所有帧归一化到最大帧尺寸，并写入 trimmed/sourceSize/spriteSourceSize，
 * Phaser 会按统一源画布计算显示尺寸，避免不同尺寸帧在动画中各自居中而抖动。
 */
export function buildAtlasJson(
  frames: { name: string; x: number; y: number; w: number; h: number }[],
  imageName: string,
  width: number,
  height: number,
  animations?: Record<string, string[]>,
  options: AtlasBuildOptions = {},
): AtlasDocument {
  const align = options.align ?? true;
  const anchor = options.anchor ?? 'top-left';
  const sourceWidth = align
    ? Math.max(1, ...frames.map((frame) => frame.w))
    : 1;
  const sourceHeight = align
    ? Math.max(1, ...frames.map((frame) => frame.h))
    : 1;
  const entries: Record<string, AtlasFrameEntry> = {};
  for (const frame of frames) {
    if (Object.hasOwn(entries, frame.name)) {
      throw new Error(`图集包含重复帧名：${frame.name}`);
    }
    const placement = align
      ? placeFrame(frame, sourceWidth, sourceHeight, anchor)
      : {
          x: 0,
          y: 0,
          sourceWidth: frame.w,
          sourceHeight: frame.h,
        };
    const trimmed =
      align &&
      (placement.sourceWidth !== frame.w || placement.sourceHeight !== frame.h);
    entries[frame.name] = {
      frame: { x: frame.x, y: frame.y, w: frame.w, h: frame.h },
      rotated: false,
      trimmed,
      spriteSourceSize: {
        x: trimmed ? placement.x : 0,
        y: trimmed ? placement.y : 0,
        w: frame.w,
        h: frame.h,
      },
      sourceSize: { w: placement.sourceWidth, h: placement.sourceHeight },
    };
  }
  const animationEntries =
    animations && Object.keys(animations).length > 0 ? animations : undefined;
  let settingEntries: AtlasAnimationSettings | undefined;
  if (animationEntries && options.animationSettings) {
    const filtered: AtlasAnimationSettings = {};
    for (const [name, setting] of Object.entries(options.animationSettings)) {
      if (animationEntries[name] !== undefined && setting !== undefined) {
        filtered[name] = setting;
      }
    }
    if (Object.keys(filtered).length > 0) {
      settingEntries = filtered;
    }
  }
  return {
    frames: entries,
    ...(animationEntries ? { animations: animationEntries } : {}),
    ...(settingEntries && Object.keys(settingEntries).length > 0
      ? { animationSettings: settingEntries }
      : {}),
    meta: {
      app: 'Sylvie Sprite Editor',
      version: '1.0',
      image: imageName,
      format: 'RGBA8888',
      size: { w: width, h: height },
      scale: '1',
      ...(options.packing ? { packing: options.packing } : {}),
    },
  };
}

/** 从图集 meta 中读取并通过校验的 packing 元数据；缺失或格式无效时返回 null。 */
export function parseAtlasPackingMeta(meta: unknown): AtlasPackingMeta | null {
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) {
    return null;
  }
  const raw = (meta as Record<string, unknown>).packing;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const mode = record.mode;
  if (mode !== 'grid' && mode !== 'compact') {
    return null;
  }
  const padding =
    typeof record.padding === 'number' && Number.isFinite(record.padding)
      ? Math.max(0, Math.round(record.padding))
      : undefined;
  const columns =
    typeof record.columns === 'number' &&
    Number.isFinite(record.columns) &&
    record.columns >= 1
      ? Math.max(1, Math.round(record.columns))
      : undefined;
  const maxWidth =
    typeof record.maxWidth === 'number' &&
    Number.isFinite(record.maxWidth) &&
    record.maxWidth > 0
      ? Math.max(1, Math.round(record.maxWidth))
      : undefined;
  return {
    mode,
    ...(padding !== undefined ? { padding } : {}),
    ...(columns !== undefined ? { columns } : {}),
    ...(maxWidth !== undefined ? { maxWidth } : {}),
  };
}

/** 将数组中的元素从 from 移动到 to，越界时保持原顺序 */
export function reorderItems<T>(items: T[], from: number, to: number): T[] {
  if (
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length ||
    from === to
  ) {
    return [...items];
  }
  const next = [...items];
  const [entry] = next.splice(from, 1);
  if (entry === undefined) {
    return [...items];
  }
  next.splice(to, 0, entry);
  return next;
}

/** 按动画组名顺序取出帧；未指定组或组不存在时返回全部帧 */
export function animationSequence<T extends { name: string }>(
  frames: T[],
  animations: Record<string, string[]> | undefined,
  group: string,
): T[] {
  if (!group || !animations?.[group]) {
    return frames;
  }
  const byName = new Map(frames.map((frame) => [frame.name, frame]));
  return (animations[group] ?? [])
    .map((name) => byName.get(name))
    .filter((frame): frame is T => Boolean(frame));
}

/** 动画设置是否循环：repeat 0 为播放一次，其余（缺省 -1 或正数）视为循环。 */
export function animationSettingLoops(
  setting: AtlasAnimationSetting | undefined,
): boolean {
  return setting?.repeat !== 0;
}

export interface OnionSkinNeighbors {
  previous: number | null;
  next: number | null;
}

/**
 * 计算当前帧在序列中的前一帧 / 后一帧索引。
 * - 循环序列首尾相接（第 0 帧的前一帧是末帧，末帧的后一帧是第 0 帧）；
 * - 非循环序列在首尾不越界，返回 null；
 * - 空序列、单帧与越界索引均返回 null。
 */
export function onionSkinNeighbors(
  index: number,
  count: number,
  looping: boolean,
): OnionSkinNeighbors {
  if (
    !Number.isInteger(index) ||
    !Number.isInteger(count) ||
    count <= 1 ||
    index < 0 ||
    index >= count
  ) {
    return { previous: null, next: null };
  }
  if (looping) {
    return {
      previous: (index - 1 + count) % count,
      next: (index + 1) % count,
    };
  }
  return {
    previous: index > 0 ? index - 1 : null,
    next: index < count - 1 ? index + 1 : null,
  };
}

export interface OnionSkinEntry<T> {
  frame: T;
  index: number;
}

export interface ResolvedOnionSkin<T> {
  looping: boolean;
  previous: OnionSkinEntry<T> | null;
  next: OnionSkinEntry<T> | null;
}

/** 按序列与循环规则解析相邻帧；传入子集帧数组时索引相对子集计算。 */
export function resolveOnionSkin<T>(
  frames: T[],
  index: number,
  looping: boolean,
): ResolvedOnionSkin<T> {
  const neighbors = onionSkinNeighbors(index, frames.length, looping);
  const previousFrame =
    neighbors.previous === null ? undefined : frames[neighbors.previous];
  const nextFrame = neighbors.next === null ? undefined : frames[neighbors.next];
  return {
    looping,
    previous:
      neighbors.previous !== null && previousFrame !== undefined
        ? { frame: previousFrame, index: neighbors.previous }
        : null,
    next:
      neighbors.next !== null && nextFrame !== undefined
        ? { frame: nextFrame, index: neighbors.next }
        : null,
  };
}

/**
 * 动画预览用的洋葱皮相邻帧解析：先按动画组筛出序列，再根据该组 animationSettings.repeat
 * 决定首尾是否衔接（「全部帧」默认循环）。
 */
export function resolveAnimationOnionSkin<T extends { name: string }>(
  frames: T[],
  animations: Record<string, string[]> | undefined,
  group: string,
  index: number,
  animationSettings?: AtlasAnimationSettings,
): ResolvedOnionSkin<T> {
  const sequence = animationSequence(frames, animations, group);
  const looping =
    group && animations?.[group] !== undefined
      ? animationSettingLoops(animationSettings?.[group])
      : true;
  return resolveOnionSkin(sequence, index, looping);
}
