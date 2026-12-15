/**
 * 序列帧像素精修：笔刷擦除/绘制/恢复、魔术棒擦除与帧对齐稳定。
 * 纯 RGBA 运算，不依赖 DOM；供 SequenceStudio 与单元测试复用。
 */

import {
  cloneFrame,
  computeAlphaBounds,
  offsetFrame,
  type RGBA,
  type RGBAFrame,
} from './sequence-model';

export interface Point2D {
  x: number;
  y: number;
}

export type BrushTool = 'erase' | 'paint' | 'restore';

export interface BrushOptions {
  /** 笔刷半径（像素，最小 0.5） */
  radius: number;
  /** erase 擦除透明；paint 按颜色绘制；restore 从 source 原帧恢复 */
  tool: BrushTool;
  /** paint 颜色，默认不透明白色 */
  color?: RGBA;
  /** 0..1，默认 1 */
  opacity?: number;
  /** 0..1，笔刷边缘硬度；1 为硬边，默认 0.75 */
  hardness?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampByte(value: number): number {
  return Number.isFinite(value) ? Math.min(255, Math.max(0, Math.round(value))) : 0;
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function coverageForDistance(
  distance: number,
  radius: number,
  hardness: number,
): number {
  if (distance >= radius) return 0;
  const inner = radius * hardness;
  if (distance <= inner) return 1;
  const span = radius - inner;
  if (span <= 1e-6) return 0;
  return smoothstep((radius - distance) / span);
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lengthSq = abx * abx + aby * aby;
  if (lengthSq <= 1e-9) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lengthSq, 0, 1);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

/**
 * 对一条连续笔画应用笔刷；所有线段合并为最大覆盖度后一次性合成，
 * 因此同一笔画反复涂抹不会产生重复叠加的脏边。
 */
export function applyBrushStroke(
  frame: RGBAFrame,
  points: Point2D[],
  options: BrushOptions,
  source?: RGBAFrame | null,
): RGBAFrame {
  const out = cloneFrame(frame);
  if (points.length === 0) return out;
  const radius = Math.max(0.5, Number.isFinite(options.radius) ? options.radius : 1);
  const hardness = clamp(options.hardness ?? 0.75, 0, 1);
  const opacity = clamp(options.opacity ?? 1, 0, 1);
  const tool = options.tool;
  if (tool === 'restore') {
    if (!source || source.width !== frame.width || source.height !== frame.height) {
      return out;
    }
  }
  if (opacity <= 0) return out;

  const { width, height } = frame;
  const coverage = new Float32Array(width * height);
  const pointsList =
    points.length === 1 ? [points[0]!, points[0]!] : points;
  for (let i = 1; i < pointsList.length; i += 1) {
    const from = pointsList[i - 1]!;
    const to = pointsList[i]!;
    if (
      !Number.isFinite(from.x) ||
      !Number.isFinite(from.y) ||
      !Number.isFinite(to.x) ||
      !Number.isFinite(to.y)
    ) {
      continue;
    }
    const minX = Math.max(0, Math.floor(Math.min(from.x, to.x) - radius));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(from.x, to.x) + radius));
    const minY = Math.max(0, Math.floor(Math.min(from.y, to.y) - radius));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(from.y, to.y) + radius));
    if (maxX < minX || maxY < minY) continue;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dist = distanceToSegment(x + 0.5, y + 0.5, from.x, from.y, to.x, to.y);
        const cover = coverageForDistance(dist, radius, hardness);
        if (cover <= 0) continue;
        const index = y * width + x;
        if (cover > (coverage[index] ?? 0)) {
          coverage[index] = cover;
        }
      }
    }
  }

  const paint = options.color ?? [255, 255, 255, 255];
  const paintAlpha = clamp(paint[3] / 255, 0, 1);
  for (let index = 0; index < coverage.length; index += 1) {
    const cover = coverage[index] ?? 0;
    if (cover <= 0) continue;
    const intensity = clamp(cover * opacity, 0, 1);
    if (intensity <= 0) continue;
    const offset = index * 4;
    if (tool === 'erase') {
      const alpha = frame.data[offset + 3] ?? 0;
      const nextAlpha = clampByte(alpha * (1 - intensity));
      out.data[offset + 3] = nextAlpha;
      if (nextAlpha === 0) {
        out.data[offset] = 0;
        out.data[offset + 1] = 0;
        out.data[offset + 2] = 0;
      }
      continue;
    }
    if (tool === 'restore') {
      if (!source) continue;
      for (let channel = 0; channel < 4; channel += 1) {
        const current = frame.data[offset + channel] ?? 0;
        const target = source.data[offset + channel] ?? 0;
        out.data[offset + channel] = clampByte(
          current + (target - current) * intensity,
        );
      }
      continue;
    }
    // paint: source-over 合成
    const srcA = paintAlpha * intensity;
    if (srcA <= 0) continue;
    const dstA = (frame.data[offset + 3] ?? 0) / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) {
      out.data[offset] = 0;
      out.data[offset + 1] = 0;
      out.data[offset + 2] = 0;
      out.data[offset + 3] = 0;
      continue;
    }
    for (let channel = 0; channel < 3; channel += 1) {
      const src = paint[channel] ?? 0;
      const dst = frame.data[offset + channel] ?? 0;
      out.data[offset + channel] = clampByte(
        (src * srcA + dst * dstA * (1 - srcA)) / outA,
      );
    }
    out.data[offset + 3] = clampByte(outA * 255);
  }
  return out;
}

export interface MagicWandOptions {
  /** 颜色容差 0-255（按 RGB 归一化欧氏距离，与色键一致） */
  tolerance?: number;
  /** 默认 true：只擦除与种子像素连通的区域；false：擦除全图所有相近颜色 */
  contiguous?: boolean;
  /** 连通判定是否包含对角邻居，默认 false */
  diagonal?: boolean;
}

export interface MagicWandResult {
  frame: RGBAFrame;
  erasedPixels: number;
  mutated: boolean;
}

function normalizedColorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt((dr * dr + dg * dg + db * db) / 3);
}

/** 魔术棒擦除：点击一个像素，按容差擦除连通（或全局）相近颜色 */
export function magicWandErase(
  frame: RGBAFrame,
  seedX: number,
  seedY: number,
  options: MagicWandOptions = {},
): MagicWandResult {
  const out = cloneFrame(frame);
  const sx = Math.round(seedX);
  const sy = Math.round(seedY);
  if (sx < 0 || sy < 0 || sx >= frame.width || sy >= frame.height) {
    return { frame: out, erasedPixels: 0, mutated: false };
  }
  const seedIndex = sy * frame.width + sx;
  const seedOffset = seedIndex * 4;
  const seedAlpha = frame.data[seedOffset + 3] ?? 0;
  if (seedAlpha === 0) {
    return { frame: out, erasedPixels: 0, mutated: false };
  }
  const sr = frame.data[seedOffset] ?? 0;
  const sg = frame.data[seedOffset + 1] ?? 0;
  const sb = frame.data[seedOffset + 2] ?? 0;
  const tolerance = clamp(options.tolerance ?? 32, 0, 255);
  const contiguous = options.contiguous !== false;
  const diagonal = options.diagonal === true;
  const total = frame.width * frame.height;

  const matches = (index: number): boolean => {
    const offset = index * 4;
    if ((frame.data[offset + 3] ?? 0) === 0) return false;
    return (
      normalizedColorDistance(
        frame.data[offset] ?? 0,
        frame.data[offset + 1] ?? 0,
        frame.data[offset + 2] ?? 0,
        sr,
        sg,
        sb,
      ) <= tolerance
    );
  };

  const eraseAt = (index: number): void => {
    const offset = index * 4;
    out.data[offset] = 0;
    out.data[offset + 1] = 0;
    out.data[offset + 2] = 0;
    out.data[offset + 3] = 0;
  };

  let erased = 0;
  if (!contiguous) {
    for (let index = 0; index < total; index += 1) {
      if (matches(index)) {
        eraseAt(index);
        erased += 1;
      }
    }
    return { frame: out, erasedPixels: erased, mutated: erased > 0 };
  }

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  if (!matches(seedIndex)) {
    return { frame: out, erasedPixels: 0, mutated: false };
  }
  visited[seedIndex] = 1;
  queue[tail] = seedIndex;
  tail += 1;
  const width = frame.width;
  const neighbors = diagonal
    ? [-1, 1, -width, width, -width - 1, -width + 1, width - 1, width + 1]
    : [-1, 1, -width, width];
  while (head < tail) {
    const index = queue[head]!;
    head += 1;
    eraseAt(index);
    erased += 1;
    const x = index % width;
    const y = Math.floor(index / width);
    for (const delta of neighbors) {
      const next = index + delta;
      if (next < 0 || next >= total) continue;
      const nx = next % width;
      const ny = Math.floor(next / width);
      // 阻止跨行环绕
      if (Math.abs(nx - x) > 1 || Math.abs(ny - y) > 1 || nx === x && ny === y) {
        continue;
      }
      if (visited[next]) continue;
      if (!matches(next)) continue;
      visited[next] = 1;
      queue[tail] = next;
      tail += 1;
    }
  }
  return { frame: out, erasedPixels: erased, mutated: erased > 0 };
}

export type StabilizeAnchorMode = 'centroid' | 'bounds';

export interface FrameAnchor {
  x: number;
  y: number;
}

export interface StabilizeOffset {
  dx: number;
  dy: number;
  anchor: FrameAnchor | null;
}

export interface StabilizeOptions {
  /** centroid 按 alpha 加权质心；bounds 按透明边界中心。默认 centroid */
  mode?: StabilizeAnchorMode;
  /** 是否扩展画布避免平移裁切，默认 false */
  expand?: boolean;
  /** 参与计算的最小 alpha，默认 1 */
  alphaThreshold?: number;
}

export interface StabilizeResult {
  frames: RGBAFrame[];
  offsets: StabilizeOffset[];
  width: number;
  height: number;
  expanded: boolean;
  padLeft: number;
  padTop: number;
  maxShift: number;
}

/** 计算单帧锚点；全透明帧返回 null */
export function computeFrameAnchor(
  frame: RGBAFrame,
  mode: StabilizeAnchorMode = 'centroid',
  alphaThreshold = 1,
): FrameAnchor | null {
  const threshold = clamp(Math.round(alphaThreshold), 1, 255);
  if (mode === 'bounds') {
    const bounds = computeAlphaBounds(frame, { threshold });
    if (bounds.empty) return null;
    return { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
  }
  let totalWeight = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      const alpha = frame.data[(y * frame.width + x) * 4 + 3] ?? 0;
      if (alpha < threshold) continue;
      const weight = alpha / 255;
      totalWeight += weight;
      sumX += (x + 0.5) * weight;
      sumY += (y + 0.5) * weight;
    }
  }
  if (totalWeight <= 0) return null;
  return { x: sumX / totalWeight, y: sumY / totalWeight };
}

function translatedFrameOnCanvas(
  frame: RGBAFrame,
  width: number,
  height: number,
  originX: number,
  originY: number,
): RGBAFrame {
  const out = new Uint8ClampedArray(width * height * 4);
  const srcW = frame.width;
  const srcH = frame.height;
  for (let y = 0; y < srcH; y += 1) {
    const dy = y + originY;
    if (dy < 0 || dy >= height) continue;
    const copyStartX = Math.max(0, -originX);
    const copyEndX = Math.min(srcW, width - originX);
    if (copyEndX <= copyStartX) continue;
    const srcStart = (y * srcW + copyStartX) * 4;
    const count = (copyEndX - copyStartX) * 4;
    const dstStart = (dy * width + originX + copyStartX) * 4;
    out.set(frame.data.subarray(srcStart, srcStart + count), dstStart);
  }
  return {
    id: frame.id,
    name: frame.name,
    width,
    height,
    delayMs: frame.delayMs,
    data: out,
  };
}

/**
 * 稳定序列帧：以首个非空帧的锚点为参考，计算每帧整数平移量。
 * expand=true 时自动扩大画布以完整保留平移后的内容（不裁切）。
 */
export function stabilizeFrames(
  frames: RGBAFrame[],
  options: StabilizeOptions = {},
): StabilizeResult {
  if (frames.length === 0) {
    return {
      frames: [],
      offsets: [],
      width: 0,
      height: 0,
      expanded: false,
      padLeft: 0,
      padTop: 0,
      maxShift: 0,
    };
  }
  const mode = options.mode ?? 'centroid';
  const threshold = options.alphaThreshold ?? 1;
  const anchors = frames.map((frame) => computeFrameAnchor(frame, mode, threshold));
  const reference = anchors.find((anchor) => anchor !== null) ?? null;
  if (!reference) {
    return {
      frames: frames.map((frame) => cloneFrame(frame)),
      offsets: frames.map(() => ({ dx: 0, dy: 0, anchor: null })),
      width: frames[0]!.width,
      height: frames[0]!.height,
      expanded: false,
      padLeft: 0,
      padTop: 0,
      maxShift: 0,
    };
  }
  const offsets: StabilizeOffset[] = anchors.map((anchor) => {
    if (!anchor) return { dx: 0, dy: 0, anchor: null };
    return {
      dx: Math.round(reference.x - anchor.x),
      dy: Math.round(reference.y - anchor.y),
      anchor,
    };
  });
  const maxShift = offsets.reduce(
    (max, offset) => Math.max(max, Math.abs(offset.dx), Math.abs(offset.dy)),
    0,
  );
  if (!options.expand) {
    const translated = frames.map((frame, index) =>
      offsetFrame(frame, offsets[index]!.dx, offsets[index]!.dy, { wrap: false }),
    );
    return {
      frames: translated,
      offsets,
      width: frames[0]!.width,
      height: frames[0]!.height,
      expanded: false,
      padLeft: 0,
      padTop: 0,
      maxShift,
    };
  }
  const baseWidth = Math.max(...frames.map((frame) => frame.width));
  const baseHeight = Math.max(...frames.map((frame) => frame.height));
  let minDx = 0;
  let maxDx = 0;
  let minDy = 0;
  let maxDy = 0;
  for (const offset of offsets) {
    minDx = Math.min(minDx, offset.dx);
    maxDx = Math.max(maxDx, offset.dx);
    minDy = Math.min(minDy, offset.dy);
    maxDy = Math.max(maxDy, offset.dy);
  }
  const width = baseWidth + maxDx - minDx;
  const height = baseHeight + maxDy - minDy;
  const translated = frames.map((frame, index) => {
    const offset = offsets[index]!;
    const centerX = Math.floor((baseWidth - frame.width) / 2);
    const centerY = Math.floor((baseHeight - frame.height) / 2);
    return translatedFrameOnCanvas(
      frame,
      width,
      height,
      centerX + offset.dx - minDx,
      centerY + offset.dy - minDy,
    );
  });
  return {
    frames: translated,
    offsets,
    width,
    height,
    expanded: width !== baseWidth || height !== baseHeight,
    padLeft: -minDx,
    padTop: -minDy,
    maxShift,
  };
}
