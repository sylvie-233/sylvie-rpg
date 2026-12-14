/** 精灵表切分/打包与 TexturePacker JSON Hash 兼容模型。 */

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

export interface PackedAtlas {
  width: number;
  height: number;
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  padding: number;
  frames: PackedFrame[];
}

export interface AtlasFrameEntry {
  frame: SpriteRect;
  rotated: false;
  trimmed: boolean;
  spriteSourceSize: SpriteRect;
  sourceSize: { w: number; h: number };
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
}

export interface FramePlacement {
  x: number;
  y: number;
  sourceWidth: number;
  sourceHeight: number;
}

export interface AtlasDocument {
  frames: Record<string, AtlasFrameEntry>;
  animations?: Record<string, string[]>;
  meta: {
    app: string;
    version: string;
    image: string;
    format: 'RGBA8888';
    size: { w: number; h: number };
    scale: '1';
  };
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

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function positiveInt(value: number, fallback = 1): number {
  return Number.isFinite(value) ? Math.max(1, Math.round(value)) : fallback;
}

export function sanitizeFrameName(name: string): string {
  const base = name
    .replace(/\.(png|webp|jpe?g)$/i, '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base || 'frame';
}

export function uniqueFrameNames(names: string[]): string[] {
  const used = new Map<string, number>();
  return names.map((name) => {
    const base = sanitizeFrameName(name);
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    return count === 1 ? base : `${base}_${count}`;
  });
}

/** 按固定网格切分；可通过 columns/rows 限制数量。 */
export function gridFrames(
  imageWidth: number,
  imageHeight: number,
  options: GridSliceOptions,
): SpriteFrame[] {
  const frameWidth = positiveInt(options.frameWidth, 32);
  const frameHeight = positiveInt(options.frameHeight, 32);
  const offsetX = Math.max(0, Math.round(options.offsetX ?? 0));
  const offsetY = Math.max(0, Math.round(options.offsetY ?? 0));
  const gapX = Math.max(0, Math.round(options.gapX ?? 0));
  const gapY = Math.max(0, Math.round(options.gapY ?? 0));
  const maxColumns = Math.max(0, Math.floor((imageWidth - offsetX + gapX) / (frameWidth + gapX)));
  const maxRows = Math.max(0, Math.floor((imageHeight - offsetY + gapY) / (frameHeight + gapY)));
  const columns = clamp(positiveInt(options.columns ?? maxColumns, maxColumns), 1, maxColumns);
  const rows = clamp(positiveInt(options.rows ?? maxRows, maxRows), 1, maxRows);
  const prefix = options.prefix?.trim() || 'frame';
  const frames: SpriteFrame[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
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
  const alphaThreshold = clamp(options.alphaThreshold ?? 1, 0, 255);
  const minWidth = Math.max(1, options.minWidth ?? 1);
  const minHeight = Math.max(1, options.minHeight ?? 1);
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
    const rect = {
      x: Math.max(0, minX - padding),
      y: Math.max(0, minY - padding),
      w: Math.min(width, maxX + padding + 1) - Math.max(0, minX - padding),
      h: Math.min(height, maxY + padding + 1) - Math.max(0, minY - padding),
    };
    if (rect.w >= minWidth && rect.h >= minHeight) {
      boxes.push(rect);
    }
  }

  return boxes.sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y));
}

/** 固定列数排布多帧，输出 atlas 尺寸与每帧位置。 */
export function packFrames(
  frames: FrameInput[],
  columns: number,
  padding = 0,
): PackedAtlas {
  const safeColumns = Math.max(1, Math.round(columns));
  const safePadding = Math.max(0, Math.round(padding));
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
  };
}

/** 从帧名前缀自动生成动画组，例如 hero-walk-down-0..3。 */
export function groupAnimations(
  frameNames: string[],
): Record<string, string[]> {
  const groups = new Map<string, { index: number; name: string }[]>();
  for (const name of frameNames) {
    const match = /^(.*?)[-_ ]?(\d+)$/.exec(name);
    if (!match) {
      continue;
    }
    const group = match[1] ?? '';
    const index = Number(match[2]);
    if (!group) {
      continue;
    }
    const entries = groups.get(group) ?? [];
    entries.push({ index, name });
    groups.set(group, entries);
  }
  const animations: Record<string, string[]> = {};
  for (const [group, entries] of groups) {
    if (entries.length < 2) {
      continue;
    }
    animations[group] = entries
      .sort((a, b) => a.index - b.index)
      .map((entry) => entry.name);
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
  return {
    frames: entries,
    ...(animations && Object.keys(animations).length > 0 ? { animations } : {}),
    meta: {
      app: 'Sylvie Sprite Editor',
      version: '1.0',
      image: imageName,
      format: 'RGBA8888',
      size: { w: width, h: height },
      scale: '1',
    },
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

export interface AtlasValidationIssue {
  severity: 'error' | 'warning';
  message: string;
}

/** 校验 TexturePacker JSON Hash 图集结构、帧边界与动画引用 */
export function validateAtlasDocument(atlas: AtlasDocument): AtlasValidationIssue[] {
  const issues: AtlasValidationIssue[] = [];
  const frames = atlas.frames && typeof atlas.frames === 'object' ? atlas.frames : {};
  const frameNames = Object.keys(frames);
  if (frameNames.length === 0) {
    issues.push({ severity: 'error', message: '图集中没有帧' });
  }
  const size = atlas.meta?.size;
  if (!size || size.w <= 0 || size.h <= 0) {
    issues.push({ severity: 'error', message: '图集 meta.size 必须大于 0' });
  }
  if (!atlas.meta?.image?.trim()) {
    issues.push({ severity: 'error', message: '图集 meta.image 不能为空' });
  }
  for (const name of frameNames) {
    const entry = frames[name];
    if (!entry || !entry.frame) {
      issues.push({ severity: 'error', message: `帧 ${name} 缺少 frame 信息` });
      continue;
    }
    const { x, y, w, h } = entry.frame;
    if (w <= 0 || h <= 0) {
      issues.push({ severity: 'error', message: `帧 ${name} 尺寸必须大于 0` });
    }
    if (x < 0 || y < 0) {
      issues.push({ severity: 'error', message: `帧 ${name} 坐标不能为负数` });
    }
    if (size && size.w > 0 && size.h > 0 && (x + w > size.w || y + h > size.h)) {
      issues.push({
        severity: 'error',
        message: `帧 ${name} 超出图集尺寸 ${size.w}×${size.h}`,
      });
    }
    if (!entry.sourceSize || entry.sourceSize.w <= 0 || entry.sourceSize.h <= 0) {
      issues.push({ severity: 'error', message: `帧 ${name} 的 sourceSize 必须大于 0` });
    } else if (
      entry.trimmed &&
      entry.spriteSourceSize &&
      (entry.spriteSourceSize.x < 0 ||
        entry.spriteSourceSize.y < 0 ||
        entry.spriteSourceSize.x + entry.spriteSourceSize.w > entry.sourceSize.w ||
        entry.spriteSourceSize.y + entry.spriteSourceSize.h > entry.sourceSize.h)
    ) {
      issues.push({
        severity: 'warning',
        message: `帧 ${name} 的 trim 区域超出源画布`,
      });
    }
  }
  for (const [animation, names] of Object.entries(atlas.animations ?? {})) {
    if (!Array.isArray(names) || names.length === 0) {
      issues.push({ severity: 'warning', message: `动画 ${animation} 没有帧` });
      continue;
    }
    const seen = new Set<string>();
    for (const frameName of names) {
      if (!frames[frameName]) {
        issues.push({
          severity: 'error',
          message: `动画 ${animation} 引用了不存在的帧：${frameName}`,
        });
      }
      if (seen.has(frameName)) {
        issues.push({
          severity: 'warning',
          message: `动画 ${animation} 重复引用帧：${frameName}`,
        });
      }
      seen.add(frameName);
    }
  }
  return issues;
}
