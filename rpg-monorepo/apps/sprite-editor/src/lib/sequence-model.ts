/**
 * 序列帧处理模型：视频 / GIF / 图片提取后的逐帧图像运算。
 * 纯 TypeScript + RGBA 数据，不依赖 DOM，可在浏览器与单元测试中复用。
 */

export interface RGBAFrame {
  id: string;
  name: string;
  width: number;
  height: number;
  /** 长度必须为 width * height * 4（RGBA） */
  data: Uint8ClampedArray;
  /** 当前帧持续时间（毫秒） */
  delayMs: number;
}

export interface FrameSequenceMeta {
  fps?: number;
  loop?: boolean;
  sourceName?: string;
  sourceKind?: 'video' | 'gif' | 'image' | 'svg' | 'generated';
}

export interface FrameSequence {
  width: number;
  height: number;
  frames: RGBAFrame[];
  meta?: FrameSequenceMeta;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RGB = [number, number, number];
export type RGBA = [number, number, number, number];

export interface AlphaBounds extends Rect {
  /** 整帧完全透明时为 true */
  empty: boolean;
}

export interface ResizeOptions {
  width: number;
  height: number;
  /** stretch 拉伸；contain 等比完整放入；cover 等比铺满并居中裁切。默认 contain。 */
  fit?: 'stretch' | 'contain' | 'cover';
  /** nearest 保持像素风；bilinear 预乘 alpha 双线性；area 区域平均（高质量缩小）。默认 nearest。 */
  resample?: 'nearest' | 'bilinear' | 'area';
}

export interface ChromaKeyOptions {
  color: RGB;
  /** 与背景色的 RGB 欧氏距离阈值（0-255），低于阈值完全透明 */
  tolerance: number;
  /** 边缘羽化宽度（0-255），在 tolerance..tolerance+softness 之间平滑过渡 */
  softness?: number;
  /** 去溢色强度 0-1（适用于绿幕/蓝幕等主色背景） */
  spillSuppression?: number;
  /** 仅移除与画面边缘连通的背景，保留主体内部与背景同色的区域。默认 false */
  connected?: boolean;
  /** connected 模式的连通判定是否包含对角邻居，默认 false */
  diagonal?: boolean;
}

export interface AlphaCleanupOptions {
  /** 低于该 alpha 的像素直接透明（0-255，0 表示不处理） */
  lowCutoff?: number;
  /** preserve 保留半透明渐变（默认）；binary 二值化；boost 提升半透明可见度 */
  mode?: 'preserve' | 'binary' | 'boost';
  /** binary 模式阈值（0-255，默认 128） */
  threshold?: number;
  /** preserve / boost 下的 alpha 增益倍率（默认 1） */
  gain?: number;
}

export interface ColorAdjustOptions {
  /** -100..100，叠加到 RGB */
  brightness?: number;
  /** -100..100，围绕 128 调整对比度 */
  contrast?: number;
  /** -100..100，饱和度调整 */
  saturation?: number;
  /** 0..2，仅缩放 alpha 通道 */
  alphaMultiplier?: number;
}

export interface FrameAnalysisItem {
  index: number;
  /** 与前一帧的平均差异 0..1；首帧为 null */
  diffFromPrevious: number | null;
  /** 相邻相似或与更早帧完全相同 */
  duplicate: boolean;
  /** 若为重复帧，指向更早的代表帧下标 */
  duplicateOf: number | null;
  /** 与前一帧差异显著（可能跳变/漏帧/镜头切换） */
  jump: boolean;
  /** 单帧闪回：当前帧与两帧前相似、但与前一帧差异很大 */
  flicker: boolean;
}

export interface SequenceAnalysis {
  items: FrameAnalysisItem[];
  duplicateIndices: number[];
  jumpIndices: number[];
  flickerIndices: number[];
  /** 所有被标记（duplicate / jump / flicker）的帧下标 */
  flaggedIndices: number[];
  /** 重复帧分组：每组第一个下标为保留代表 */
  duplicateGroups: number[][];
  maxDiff: number;
}

export interface SequenceAnalysisOptions {
  /** 相邻帧差异 <= duplicateThreshold 视为重复（默认 0.002） */
  duplicateThreshold?: number;
  /** 相邻帧差异 >= jumpThreshold 视为跳变（默认 0.35） */
  jumpThreshold?: number;
  /** 比较时忽略 alpha 低于该值的像素（默认 1，即仅忽略完全透明像素） */
  alphaThreshold?: number;
}

export interface DedupeOptions {
  /** adjacent 只去连续重复（默认）；all 去任意位置重复 */
  mode?: 'adjacent' | 'all';
  /** 允许的差异阈值 0..1（默认 0.002） */
  tolerance?: number;
  /** 合并被删除帧的持续时间到保留帧（默认 true） */
  mergeDuration?: boolean;
  alphaThreshold?: number;
}

export interface DedupeResult {
  frames: RGBAFrame[];
  removed: number;
  /** 每个被移除帧的 [removedIndex, keptIndex] */
  removedMap: Array<[number, number]>;
}

export interface SequenceResampleOptions {
  fps: number;
  /** 起始时间（毫秒，默认 0） */
  startMs?: number;
  /** 结束时间（毫秒，默认序列总时长） */
  endMs?: number;
  /** 最大输出帧数；超出时在生成指定帧数后停止 */
  maxFrames?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampByte(value: number): number {
  return Number.isFinite(value) ? Math.min(255, Math.max(0, Math.round(value))) : 0;
}

function toInt(value: number, fallback = 1): number {
  return Number.isFinite(value) ? Math.max(1, Math.round(value)) : fallback;
}

export function cloneFrame(
  frame: RGBAFrame,
  overrides: Partial<Omit<RGBAFrame, 'data'>> = {},
): RGBAFrame {
  return {
    id: overrides.id ?? frame.id,
    name: overrides.name ?? frame.name,
    width: overrides.width ?? frame.width,
    height: overrides.height ?? frame.height,
    delayMs: overrides.delayMs ?? frame.delayMs,
    data: new Uint8ClampedArray(frame.data),
  };
}

export function createEmptyFrame(
  width: number,
  height: number,
  options: Partial<Omit<RGBAFrame, 'width' | 'height' | 'data'>> = {},
): RGBAFrame {
  const w = toInt(width, 1);
  const h = toInt(height, 1);
  return {
    id: options.id ?? `frame-${Date.now()}`,
    name: options.name ?? 'frame',
    width: w,
    height: h,
    delayMs: Math.max(0, options.delayMs ?? 100),
    data: new Uint8ClampedArray(w * h * 4),
  };
}

export function createFrameFromData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: Partial<Omit<RGBAFrame, 'data' | 'width' | 'height'>> = {},
): RGBAFrame {
  const w = toInt(width, 1);
  const h = toInt(height, 1);
  if (data.length !== w * h * 4) {
    throw new Error(`RGBA 数据长度不匹配：期望 ${w * h * 4}，实际 ${data.length}`);
  }
  return {
    id: options.id ?? `frame-${Date.now()}`,
    name: options.name ?? 'frame',
    width: w,
    height: h,
    delayMs: Math.max(0, options.delayMs ?? 100),
    data: new Uint8ClampedArray(data),
  };
}

export function getFramePixel(
  frame: RGBAFrame,
  x: number,
  y: number,
): RGBA | null {
  if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) {
    return null;
  }
  const index = (y * frame.width + x) * 4;
  return [
    frame.data[index] ?? 0,
    frame.data[index + 1] ?? 0,
    frame.data[index + 2] ?? 0,
    frame.data[index + 3] ?? 0,
  ];
}

/* ------------------------------------------------------------------ */
/* 透明边界 / 裁剪 / 扩展                                               */
/* ------------------------------------------------------------------ */

export function computeAlphaBounds(
  frame: RGBAFrame,
  options: { threshold?: number } = {},
): AlphaBounds {
  const threshold = clamp(Math.round(options.threshold ?? 1), 1, 255);
  let minX = frame.width;
  let minY = frame.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      const alpha = frame.data[(y * frame.width + x) * 4 + 3] ?? 0;
      if (alpha < threshold) {
        continue;
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, w: frame.width, h: frame.height, empty: true };
  }
  return {
    x: minX,
    y: minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
    empty: false,
  };
}

/** 计算多帧共同透明包围盒（可带 padding；保持动画对齐更安全） */
export function computeCommonAlphaBounds(
  frames: RGBAFrame[],
  options: { threshold?: number; padding?: number } = {},
): AlphaBounds {
  if (frames.length === 0) {
    return { x: 0, y: 0, w: 0, h: 0, empty: true };
  }
  const commonWidth = Math.max(...frames.map((frame) => frame.width));
  const commonHeight = Math.max(...frames.map((frame) => frame.height));
  const padding = Math.max(0, Math.round(options.padding ?? 0));
  let minX = commonWidth;
  let minY = commonHeight;
  let maxX = -1;
  let maxY = -1;
  let any = false;
  const threshold = clamp(Math.round(options.threshold ?? 1), 1, 255);
  for (const frame of frames) {
    const bounds = computeAlphaBounds(frame, { threshold });
    if (bounds.empty) {
      continue;
    }
    any = true;
    minX = Math.min(minX, bounds.x);
    minY = Math.min(minY, bounds.y);
    maxX = Math.max(maxX, bounds.x + bounds.w - 1);
    maxY = Math.max(maxY, bounds.y + bounds.h - 1);
  }
  if (!any) {
    return {
      x: 0,
      y: 0,
      w: commonWidth,
      h: commonHeight,
      empty: true,
    };
  }
  const x = Math.max(0, minX - padding);
  const y = Math.max(0, minY - padding);
  const right = Math.min(commonWidth, maxX + 1 + padding);
  const bottom = Math.min(commonHeight, maxY + 1 + padding);
  return {
    x,
    y,
    w: Math.max(1, right - x),
    h: Math.max(1, bottom - y),
    empty: false,
  };
}

export function cropFrame(
  frame: RGBAFrame,
  rect: Rect,
  options: { name?: string } = {},
): RGBAFrame {
  const x0 = clamp(Math.round(rect.x), 0, Math.max(0, frame.width - 1));
  const y0 = clamp(Math.round(rect.y), 0, Math.max(0, frame.height - 1));
  const w = clamp(Math.round(rect.w), 1, Math.max(1, frame.width - x0));
  const h = clamp(Math.round(rect.h), 1, Math.max(1, frame.height - y0));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const srcStart = ((y0 + y) * frame.width + x0) * 4;
    out.set(frame.data.subarray(srcStart, srcStart + w * 4), y * w * 4);
  }
  return {
    id: frame.id,
    name: options.name ?? frame.name,
    width: w,
    height: h,
    delayMs: frame.delayMs,
    data: out,
  };
}

export function padFrame(
  frame: RGBAFrame,
  padding: { top?: number; right?: number; bottom?: number; left?: number },
  options: { fill?: RGBA } = {},
): RGBAFrame {
  const top = Math.max(0, Math.round(padding.top ?? 0));
  const right = Math.max(0, Math.round(padding.right ?? 0));
  const bottom = Math.max(0, Math.round(padding.bottom ?? 0));
  const left = Math.max(0, Math.round(padding.left ?? 0));
  if (top + right + bottom + left === 0) {
    return cloneFrame(frame);
  }
  const width = frame.width + left + right;
  const height = frame.height + top + bottom;
  const out = new Uint8ClampedArray(width * height * 4);
  if (options.fill) {
    const [r, g, b, a] = options.fill.map(clampByte) as RGBA;
    for (let index = 0; index < out.length; index += 4) {
      out[index] = r;
      out[index + 1] = g;
      out[index + 2] = b;
      out[index + 3] = a;
    }
  }
  for (let y = 0; y < frame.height; y += 1) {
    const srcStart = y * frame.width * 4;
    const dstStart = ((y + top) * width + left) * 4;
    if (!options.fill) {
      out.set(frame.data.subarray(srcStart, srcStart + frame.width * 4), dstStart);
      continue;
    }
    const [fr, fg, fb, faByte] = options.fill.map(clampByte) as RGBA;
    const fillA = faByte / 255;
    for (let x = 0; x < frame.width; x += 1) {
      const src = srcStart + x * 4;
      const dst = dstStart + x * 4;
      const srcA = (frame.data[src + 3] ?? 0) / 255;
      const outA = srcA + fillA * (1 - srcA);
      if (outA <= 1e-6) {
        out[dst] = 0;
        out[dst + 1] = 0;
        out[dst + 2] = 0;
        out[dst + 3] = 0;
        continue;
      }
      out[dst] = clampByte(
        ((frame.data[src] ?? 0) * srcA + fr * fillA * (1 - srcA)) / outA,
      );
      out[dst + 1] = clampByte(
        ((frame.data[src + 1] ?? 0) * srcA + fg * fillA * (1 - srcA)) / outA,
      );
      out[dst + 2] = clampByte(
        ((frame.data[src + 2] ?? 0) * srcA + fb * fillA * (1 - srcA)) / outA,
      );
      out[dst + 3] = clampByte(outA * 255);
    }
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

export function trimFrames(
  frames: RGBAFrame[],
  options: {
    mode?: 'common' | 'each';
    threshold?: number;
    padding?: number;
  } = {},
): RGBAFrame[] {
  if (frames.length === 0) {
    return [];
  }
  const mode = options.mode ?? 'common';
  const threshold = options.threshold ?? 1;
  const padding = Math.max(0, Math.round(options.padding ?? 0));
  if (mode === 'common') {
    const commonWidth = Math.max(...frames.map((frame) => frame.width));
    const commonHeight = Math.max(...frames.map((frame) => frame.height));
    const normalized = frames.map((frame) =>
      frame.width === commonWidth && frame.height === commonHeight
        ? frame
        : padFrame(frame, {
            right: commonWidth - frame.width,
            bottom: commonHeight - frame.height,
          }),
    );
    const bounds = computeCommonAlphaBounds(normalized, { threshold, padding });
    if (bounds.empty) {
      return normalized.map((frame) => cloneFrame(frame));
    }
    if (
      bounds.x === 0 &&
      bounds.y === 0 &&
      bounds.w === commonWidth &&
      bounds.h === commonHeight
    ) {
      return normalized.map((frame) => cloneFrame(frame));
    }
    return normalized.map((frame) => cropFrame(frame, bounds));
  }
  return frames.map((frame) => {
    const bounds = computeAlphaBounds(frame, { threshold });
    if (bounds.empty) {
      return cloneFrame(frame);
    }
    const x = Math.max(0, bounds.x - padding);
    const y = Math.max(0, bounds.y - padding);
    const right = Math.min(frame.width, bounds.x + bounds.w + padding);
    const bottom = Math.min(frame.height, bounds.y + bounds.h + padding);
    return cropFrame(frame, {
      x,
      y,
      w: Math.max(1, right - x),
      h: Math.max(1, bottom - y),
    });
  });
}

/** 把任意尺寸帧放入指定画布，便于 GIF/视频/统一图集导出 */
export function composeFrameOnCanvas(
  frame: RGBAFrame,
  width: number,
  height: number,
  options: {
    anchor?: 'top-left' | 'center' | 'bottom-center';
    fill?: RGBA;
    name?: string;
  } = {},
): RGBAFrame {
  const w = toInt(width, 1);
  const h = toInt(height, 1);
  const anchor = options.anchor ?? 'center';
  const out = new Uint8ClampedArray(w * h * 4);
  if (options.fill) {
    const [r, g, b, a] = options.fill.map(clampByte) as RGBA;
    for (let index = 0; index < out.length; index += 4) {
      out[index] = r;
      out[index + 1] = g;
      out[index + 2] = b;
      out[index + 3] = a;
    }
  }
  const offsetX = anchor === 'top-left' ? 0 : Math.floor((w - frame.width) / 2);
  const offsetY =
    anchor === 'top-left'
      ? 0
      : anchor === 'bottom-center'
        ? h - frame.height
        : Math.floor((h - frame.height) / 2);
  const srcX = Math.max(0, -offsetX);
  const srcY = Math.max(0, -offsetY);
  const dstX = Math.max(0, offsetX);
  const dstY = Math.max(0, offsetY);
  const copyW = Math.min(frame.width - srcX, w - dstX);
  const copyH = Math.min(frame.height - srcY, h - dstY);
  if (copyW > 0 && copyH > 0) {
    for (let y = 0; y < copyH; y += 1) {
      const srcStart = ((srcY + y) * frame.width + srcX) * 4;
      const dstStart = ((dstY + y) * w + dstX) * 4;
      out.set(frame.data.subarray(srcStart, srcStart + copyW * 4), dstStart);
    }
  }
  return {
    id: frame.id,
    name: options.name ?? frame.name,
    width: w,
    height: h,
    delayMs: frame.delayMs,
    data: out,
  };
}

/* ------------------------------------------------------------------ */
/* 缩放 / 翻转 / 旋转 / 偏移                                            */
/* ------------------------------------------------------------------ */

export interface FitResult {
  drawWidth: number;
  drawHeight: number;
  offsetX: number;
  offsetY: number;
  /** cover 模式下的源图裁剪区域 */
  sourceRect: Rect;
}

export function fitDimensions(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  fit: 'stretch' | 'contain' | 'cover',
): FitResult {
  const sw = Math.max(1, sourceWidth);
  const sh = Math.max(1, sourceHeight);
  const tw = Math.max(1, targetWidth);
  const th = Math.max(1, targetHeight);
  if (fit === 'stretch') {
    return {
      drawWidth: tw,
      drawHeight: th,
      offsetX: 0,
      offsetY: 0,
      sourceRect: { x: 0, y: 0, w: sw, h: sh },
    };
  }
  if (fit === 'contain') {
    const scale = Math.min(tw / sw, th / sh);
    const drawWidth = Math.max(1, Math.round(sw * scale));
    const drawHeight = Math.max(1, Math.round(sh * scale));
    return {
      drawWidth,
      drawHeight,
      offsetX: Math.floor((tw - drawWidth) / 2),
      offsetY: Math.floor((th - drawHeight) / 2),
      sourceRect: { x: 0, y: 0, w: sw, h: sh },
    };
  }
  const targetRatio = tw / th;
  const sourceRatio = sw / sh;
  let cropW = sw;
  let cropH = sh;
  if (sourceRatio > targetRatio) {
    cropW = sh * targetRatio;
  } else {
    cropH = sw / targetRatio;
  }
  cropW = Math.max(1, Math.min(sw, cropW));
  cropH = Math.max(1, Math.min(sh, cropH));
  return {
    drawWidth: tw,
    drawHeight: th,
    offsetX: 0,
    offsetY: 0,
    sourceRect: {
      x: (sw - cropW) / 2,
      y: (sh - cropH) / 2,
      w: cropW,
      h: cropH,
    },
  };
}

function sampleBilinear(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  fx: number,
  fy: number,
): RGBA {
  const cx = clamp(fx, 0, width - 1);
  const cy = clamp(fy, 0, height - 1);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = cx - x0;
  const ty = cy - y0;
  const sample = (x: number, y: number): RGBA => {
    const index = (y * width + x) * 4;
    return [
      data[index] ?? 0,
      data[index + 1] ?? 0,
      data[index + 2] ?? 0,
      data[index + 3] ?? 0,
    ];
  };
  const corners: Array<{ color: RGBA; weight: number }> = [
    { color: sample(x0, y0), weight: (1 - tx) * (1 - ty) },
    { color: sample(x1, y0), weight: tx * (1 - ty) },
    { color: sample(x0, y1), weight: (1 - tx) * ty },
    { color: sample(x1, y1), weight: tx * ty },
  ];
  let alpha = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const corner of corners) {
    const a = corner.color[3] / 255;
    const weight = corner.weight * a;
    r += corner.color[0] * weight;
    g += corner.color[1] * weight;
    b += corner.color[2] * weight;
    alpha += corner.weight * a;
  }
  if (alpha <= 1e-6) {
    return [0, 0, 0, 0];
  }
  return [
    clampByte(r / alpha),
    clampByte(g / alpha),
    clampByte(b / alpha),
    clampByte(alpha * 255),
  ];
}

function sampleNearest(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  fx: number,
  fy: number,
): RGBA {
  const x = clamp(Math.floor(fx + 0.5), 0, width - 1);
  const y = clamp(Math.floor(fy + 0.5), 0, height - 1);
  const index = (y * width + x) * 4;
  return [
    data[index] ?? 0,
    data[index + 1] ?? 0,
    data[index + 2] ?? 0,
    data[index + 3] ?? 0,
  ];
}

interface AreaWeight {
  index: number;
  weight: number;
}

function buildAreaWeights(
  sourceStart: number,
  sourceLength: number,
  outputLength: number,
  maxIndex: number,
): AreaWeight[][] {
  const scale = sourceLength / outputLength;
  const result: AreaWeight[][] = [];
  for (let out = 0; out < outputLength; out += 1) {
    const start = sourceStart + out * scale;
    const end = sourceStart + (out + 1) * scale;
    const first = Math.floor(start);
    const last = Math.ceil(end) - 1;
    const list: AreaWeight[] = [];
    let total = 0;
    for (let index = first; index <= last; index += 1) {
      if (index < 0 || index > maxIndex) continue;
      const overlap = Math.min(index + 1, end) - Math.max(index, start);
      if (overlap <= 0) continue;
      list.push({ index, weight: overlap });
      total += overlap;
    }
    if (total > 0) {
      for (const entry of list) entry.weight /= total;
    }
    result.push(list);
  }
  return result;
}

export function resizeFrame(
  frame: RGBAFrame,
  options: ResizeOptions,
): RGBAFrame {
  const tw = toInt(options.width, 1);
  const th = toInt(options.height, 1);
  const fit = options.fit ?? 'contain';
  const resample = options.resample ?? 'nearest';
  if (fit === 'stretch' && tw === frame.width && th === frame.height) {
    return cloneFrame(frame);
  }
  const out = new Uint8ClampedArray(tw * th * 4);
  const { drawWidth, drawHeight, offsetX, offsetY, sourceRect } =
    fitDimensions(frame.width, frame.height, tw, th, fit);
  const useArea = resample === 'area';
  const xWeights = useArea
    ? buildAreaWeights(sourceRect.x, sourceRect.w, drawWidth, frame.width - 1)
    : null;
  const yWeights = useArea
    ? buildAreaWeights(sourceRect.y, sourceRect.h, drawHeight, frame.height - 1)
    : null;
  const sample = resample === 'bilinear' ? sampleBilinear : sampleNearest;
  for (let dy = 0; dy < drawHeight; dy += 1) {
    const ty = offsetY + dy;
    if (ty < 0 || ty >= th) continue;
    const rowY = yWeights?.[dy] ?? [];
    for (let dx = 0; dx < drawWidth; dx += 1) {
      const tx = offsetX + dx;
      if (tx < 0 || tx >= tw) continue;
      let pixel: RGBA;
      if (useArea) {
        const rowX = xWeights?.[dx] ?? [];
        let sumWeight = 0;
        let sumAlphaWeight = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        for (const yw of rowY) {
          for (const xw of rowX) {
            const weight = yw.weight * xw.weight;
            if (weight <= 0) continue;
            const srcIndex = (yw.index * frame.width + xw.index) * 4;
            const alpha = (frame.data[srcIndex + 3] ?? 0) / 255;
            const alphaWeight = weight * alpha;
            sumWeight += weight;
            sumAlphaWeight += alphaWeight;
            if (alphaWeight <= 0) continue;
            sumR += (frame.data[srcIndex] ?? 0) * alphaWeight;
            sumG += (frame.data[srcIndex + 1] ?? 0) * alphaWeight;
            sumB += (frame.data[srcIndex + 2] ?? 0) * alphaWeight;
          }
        }
        if (sumWeight <= 0 || sumAlphaWeight <= 1e-9) {
          pixel = [0, 0, 0, 0];
        } else {
          pixel = [
            clampByte(sumR / sumAlphaWeight),
            clampByte(sumG / sumAlphaWeight),
            clampByte(sumB / sumAlphaWeight),
            clampByte((sumAlphaWeight / sumWeight) * 255),
          ];
        }
      } else {
        const u = (dx + 0.5) / drawWidth;
        const v = (dy + 0.5) / drawHeight;
        const fx = sourceRect.x + u * sourceRect.w - 0.5;
        const fy = sourceRect.y + v * sourceRect.h - 0.5;
        pixel = sample(frame.data, frame.width, frame.height, fx, fy);
      }
      const [r, g, b, a] = pixel;
      const index = (ty * tw + tx) * 4;
      out[index] = r;
      out[index + 1] = g;
      out[index + 2] = b;
      out[index + 3] = a;
    }
  }
  return {
    id: frame.id,
    name: frame.name,
    width: tw,
    height: th,
    delayMs: frame.delayMs,
    data: out,
  };
}

export function resizeFrames(
  frames: RGBAFrame[],
  options: ResizeOptions,
): RGBAFrame[] {
  return frames.map((frame) => resizeFrame(frame, options));
}

export function flipFrame(
  frame: RGBAFrame,
  direction: 'horizontal' | 'vertical',
): RGBAFrame {
  const out = new Uint8ClampedArray(frame.width * frame.height * 4);
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      const sx = direction === 'horizontal' ? frame.width - 1 - x : x;
      const sy = direction === 'vertical' ? frame.height - 1 - y : y;
      const src = (sy * frame.width + sx) * 4;
      const dst = (y * frame.width + x) * 4;
      out[dst] = frame.data[src] ?? 0;
      out[dst + 1] = frame.data[src + 1] ?? 0;
      out[dst + 2] = frame.data[src + 2] ?? 0;
      out[dst + 3] = frame.data[src + 3] ?? 0;
    }
  }
  return { ...frame, data: out };
}

export function rotateFrameQuarterTurns(
  frame: RGBAFrame,
  turns: number,
): RGBAFrame {
  const normalized = ((Math.round(turns) % 4) + 4) % 4;
  if (normalized === 0) {
    return cloneFrame(frame);
  }
  const swap = normalized % 2 === 1;
  const width = swap ? frame.height : frame.width;
  const height = swap ? frame.width : frame.height;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      let nx: number;
      let ny: number;
      if (normalized === 1) {
        nx = frame.height - 1 - y;
        ny = x;
      } else if (normalized === 2) {
        nx = frame.width - 1 - x;
        ny = frame.height - 1 - y;
      } else {
        nx = y;
        ny = frame.width - 1 - x;
      }
      const src = (y * frame.width + x) * 4;
      const dst = (ny * width + nx) * 4;
      out[dst] = frame.data[src] ?? 0;
      out[dst + 1] = frame.data[src + 1] ?? 0;
      out[dst + 2] = frame.data[src + 2] ?? 0;
      out[dst + 3] = frame.data[src + 3] ?? 0;
    }
  }
  return { ...frame, width, height, data: out };
}

export function offsetFrame(
  frame: RGBAFrame,
  dx: number,
  dy: number,
  options: { wrap?: boolean } = {},
): RGBAFrame {
  const shiftX = Math.round(dx);
  const shiftY = Math.round(dy);
  const wrap = options.wrap === true;
  const out = new Uint8ClampedArray(frame.width * frame.height * 4);
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      let sx = x - shiftX;
      let sy = y - shiftY;
      if (wrap) {
        sx = ((sx % frame.width) + frame.width) % frame.width;
        sy = ((sy % frame.height) + frame.height) % frame.height;
      } else if (sx < 0 || sy < 0 || sx >= frame.width || sy >= frame.height) {
        continue;
      }
      const src = (sy * frame.width + sx) * 4;
      const dst = (y * frame.width + x) * 4;
      out[dst] = frame.data[src] ?? 0;
      out[dst + 1] = frame.data[src + 1] ?? 0;
      out[dst + 2] = frame.data[src + 2] ?? 0;
      out[dst + 3] = frame.data[src + 3] ?? 0;
    }
  }
  return { ...frame, data: out };
}

/* ------------------------------------------------------------------ */
/* 抠图 / 半透明处理 / 调色                                            */
/* ------------------------------------------------------------------ */

/** 自动检测纯色背景：对边框像素按 5-bit RGB 桶投票，返回平均值 */
export function detectBackgroundColor(
  frame: RGBAFrame,
  options: { sampleInset?: number; alphaThreshold?: number } = {},
): RGB | null {
  const minDimension = Math.min(frame.width, frame.height);
  const inset = Math.max(
    0,
    Math.min(
      options.sampleInset ?? 1,
      Math.floor((minDimension - 2) / 2),
    ),
  );
  const alphaThreshold = clamp(Math.round(options.alphaThreshold ?? 1), 1, 255);
  const buckets = new Map<
    number,
    { count: number; r: number; g: number; b: number }
  >();
  const add = (x: number, y: number): void => {
    const px = getFramePixel(frame, x, y);
    if (!px || px[3] < alphaThreshold) return;
    const r = px[0];
    const g = px[1];
    const b = px[2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const entry = buckets.get(key);
    if (entry) {
      entry.count += 1;
      entry.r += r;
      entry.g += g;
      entry.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
  };
  const x0 = Math.min(inset, frame.width - 1);
  const x1 = Math.max(0, frame.width - 1 - inset);
  const y0 = Math.min(inset, frame.height - 1);
  const y1 = Math.max(0, frame.height - 1 - inset);
  for (let x = x0; x <= x1; x += 1) {
    add(x, y0);
    add(x, y1);
  }
  for (let y = y0; y <= y1; y += 1) {
    add(x0, y);
    add(x1, y);
  }
  let best: { count: number; r: number; g: number; b: number } | null = null;
  for (const entry of buckets.values()) {
    if (!best || entry.count > best.count) {
      best = entry;
    }
  }
  if (!best) return null;
  return [
    clampByte(best.r / best.count),
    clampByte(best.g / best.count),
    clampByte(best.b / best.count),
  ];
}

/**
 * 色键抠图：按 RGB 距离移除背景色，支持羽化软边与溢色抑制；
 * 半透明像素按比例保留 alpha，不破坏原有渐变。
 * connected=true 时只处理与画面边缘连通的背景区域（可保留主体内部同色像素）。
 */
export function keyOutBackground(
  frame: RGBAFrame,
  options: ChromaKeyOptions,
): RGBAFrame {
  const out = new Uint8ClampedArray(frame.data);
  const [kr, kg, kb] = options.color;
  const tolerance = Math.max(0, options.tolerance);
  const softness = Math.max(0, options.softness ?? 0);
  const spill = clamp(options.spillSuppression ?? 0, 0, 1);

  type ChannelTriple = [number, number, number];
  const channelsByIndex: ChannelTriple[] = [
    [0, 1, 2],
    [1, 0, 2],
    [2, 0, 1],
  ];
  let spillChannel: ChannelTriple | null = null;
  if (spill > 0) {
    const keyArr = [kr, kg, kb];
    const maxChannel = keyArr.indexOf(Math.max(...keyArr));
    const sorted = [...keyArr].sort((a, b) => b - a);
    if ((sorted[0] ?? 0) - (sorted[1] ?? 0) > 16) {
      spillChannel = channelsByIndex[maxChannel] ?? null;
    }
  }

  let connectedMask: Uint8Array | null = null;
  let connectedDistances: Float32Array | null = null;
  if (options.connected) {
    const { width, height } = frame;
    const total = width * height;
    const limit = tolerance + softness;
    const distances = new Float32Array(total);
    for (let pixel = 0; pixel < total; pixel += 1) {
      const offset = pixel * 4;
      if ((frame.data[offset + 3] ?? 0) === 0) continue;
      const dr = (frame.data[offset] ?? 0) - kr;
      const dg = (frame.data[offset + 1] ?? 0) - kg;
      const db = (frame.data[offset + 2] ?? 0) - kb;
      distances[pixel] = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
    }
    const mask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;
    const seed = (index: number): void => {
      if (mask[index]) return;
      if ((distances[index] ?? Number.POSITIVE_INFINITY) > limit) return;
      mask[index] = 1;
      queue[tail] = index;
      tail += 1;
    };
    for (let x = 0; x < width; x += 1) {
      seed(x);
      seed((height - 1) * width + x);
    }
    for (let y = 0; y < height; y += 1) {
      seed(y * width);
      seed(y * width + width - 1);
    }
    const diagonal = options.diagonal === true;
    const neighbors = diagonal
      ? [-1, 1, -width, width, -width - 1, -width + 1, width - 1, width + 1]
      : [-1, 1, -width, width];
    while (head < tail) {
      const index = queue[head]!;
      head += 1;
      const x = index % width;
      const y = Math.floor(index / width);
      for (const delta of neighbors) {
        const next = index + delta;
        if (next < 0 || next >= total) continue;
        const nx = next % width;
        const ny = Math.floor(next / width);
        if (Math.abs(nx - x) > 1 || Math.abs(ny - y) > 1 || (nx === x && ny === y)) {
          continue;
        }
        if (mask[next]) continue;
        if ((distances[next] ?? Number.POSITIVE_INFINITY) > limit) continue;
        mask[next] = 1;
        queue[tail] = next;
        tail += 1;
      }
    }
    connectedMask = mask;
    connectedDistances = distances;
  }

  for (let pixel = 0; pixel * 4 < out.length; pixel += 1) {
    const index = pixel * 4;
    const alpha = frame.data[index + 3] ?? 0;
    if (alpha === 0) continue;
    const r = frame.data[index] ?? 0;
    const g = frame.data[index + 1] ?? 0;
    const b = frame.data[index + 2] ?? 0;
    const connectedAllowed = !connectedMask || connectedMask[pixel] === 1;
    let distance = connectedDistances?.[pixel];
    if (distance === undefined) {
      const dr = r - kr;
      const dg = g - kg;
      const db = b - kb;
      distance = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
    }
    if (connectedAllowed) {
      if (distance <= tolerance) {
        out[index] = 0;
        out[index + 1] = 0;
        out[index + 2] = 0;
        out[index + 3] = 0;
        continue;
      }
      if (softness > 0 && distance < tolerance + softness) {
        const t = (distance - tolerance) / softness;
        const factor = t * t * (3 - 2 * t);
        const nextAlpha = clampByte(alpha * factor);
        out[index + 3] = nextAlpha;
        if (nextAlpha === 0) {
          out[index] = 0;
          out[index + 1] = 0;
          out[index + 2] = 0;
          continue;
        }
      }
    }
    if (spillChannel) {
      const [keyChannel, otherA, otherB] = spillChannel;
      const channels = [r, g, b];
      const keyValue = channels[keyChannel] ?? 0;
      const otherMax = Math.max(channels[otherA] ?? 0, channels[otherB] ?? 0);
      if (keyValue > otherMax) {
        const reduced = otherMax + (keyValue - otherMax) * (1 - spill);
        out[index + keyChannel] = clampByte(reduced);
      }
    }
  }
  return { ...frame, data: out };
}

/**
 * alpha 清理：默认 preserve 模式保留半透明特效渐变，仅裁掉低于 lowCutoff 的杂点；
 * 切换 binary 时才会把 alpha 二值化（适合 GIF 等 1-bit 透明目标）。
 */
export function applyAlphaCleanup(
  frame: RGBAFrame,
  options: AlphaCleanupOptions = {},
): RGBAFrame {
  const out = new Uint8ClampedArray(frame.data);
  const lowCutoff = clamp(Math.round(options.lowCutoff ?? 0), 0, 255);
  const mode = options.mode ?? 'preserve';
  const threshold = clamp(Math.round(options.threshold ?? 128), 0, 255);
  const gain = Number.isFinite(options.gain) ? Math.max(0, options.gain ?? 1) : 1;
  for (let index = 0; index < out.length; index += 4) {
    let alpha = frame.data[index + 3] ?? 0;
    if (alpha === 0) continue;
    if (lowCutoff > 0 && alpha < lowCutoff) {
      out[index] = 0;
      out[index + 1] = 0;
      out[index + 2] = 0;
      out[index + 3] = 0;
      continue;
    }
    if (mode === 'binary') {
      alpha = alpha >= threshold ? 255 : 0;
    } else if (mode === 'boost') {
      const mixed = alpha + (255 - alpha) * clamp(gain - 1, 0, 1);
      alpha = clampByte(mixed);
    } else if (gain !== 1) {
      alpha = clampByte(alpha * gain);
    }
    out[index + 3] = alpha;
    if (alpha === 0) {
      out[index] = 0;
      out[index + 1] = 0;
      out[index + 2] = 0;
    }
  }
  return { ...frame, data: out };
}

export function adjustFrameColor(
  frame: RGBAFrame,
  options: ColorAdjustOptions,
): RGBAFrame {
  const out = new Uint8ClampedArray(frame.data);
  const brightness = clamp(options.brightness ?? 0, -100, 100) * 2.55;
  const contrastRaw = clamp(options.contrast ?? 0, -100, 100);
  const contrast =
    (259 * (contrastRaw * 2.55 + 255)) /
    (255 * (259 - contrastRaw * 2.55));
  const saturation = 1 + clamp(options.saturation ?? 0, -100, 100) / 100;
  const alphaMultiplier = clamp(options.alphaMultiplier ?? 1, 0, 2);
  for (let index = 0; index < out.length; index += 4) {
    const alpha = frame.data[index + 3] ?? 0;
    if (alpha === 0) continue;
    let r = frame.data[index] ?? 0;
    let g = frame.data[index + 1] ?? 0;
    let b = frame.data[index + 2] ?? 0;
    r = contrast * (r - 128) + 128 + brightness;
    g = contrast * (g - 128) + 128 + brightness;
    b = contrast * (b - 128) + 128 + brightness;
    if (saturation !== 1) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * saturation;
      g = gray + (g - gray) * saturation;
      b = gray + (b - gray) * saturation;
    }
    out[index] = clampByte(r);
    out[index + 1] = clampByte(g);
    out[index + 2] = clampByte(b);
    out[index + 3] = clampByte(alpha * alphaMultiplier);
  }
  return { ...frame, data: out };
}

/** 将帧合成到纯色背景（用于 GIF 不透明导出或 WebM 背景铺底） */
export function flattenFrameOnColor(
  frame: RGBAFrame,
  color: RGB,
): RGBAFrame {
  const out = new Uint8ClampedArray(frame.width * frame.height * 4);
  for (let index = 0; index < out.length; index += 4) {
    const a = (frame.data[index + 3] ?? 0) / 255;
    out[index] = clampByte((frame.data[index] ?? 0) * a + color[0] * (1 - a));
    out[index + 1] = clampByte(
      (frame.data[index + 1] ?? 0) * a + color[1] * (1 - a),
    );
    out[index + 2] = clampByte(
      (frame.data[index + 2] ?? 0) * a + color[2] * (1 - a),
    );
    out[index + 3] = 255;
  }
  return { ...frame, data: out };
}

/* ------------------------------------------------------------------ */
/* 帧分析 / 去重 / 时间线                                              */
/* ------------------------------------------------------------------ */

export function frameFingerprint(
  frame: RGBAFrame,
  options: { ignoreTransparentRgb?: boolean } = {},
): string {
  const ignore = options.ignoreTransparentRgb !== false;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const mix = (value: number): void => {
    h1 = Math.imul(h1 ^ value, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (value + 0x9e3779b9), 0x85ebca6b) >>> 0;
    h2 = ((h2 << 13) | (h2 >>> 19)) >>> 0;
  };
  mix(frame.width);
  mix(frame.height);
  const data = frame.data;
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] ?? 0;
    if (ignore && alpha === 0) {
      mix(0);
      mix(0);
      mix(0);
      mix(0);
      continue;
    }
    mix(data[index] ?? 0);
    mix(data[index + 1] ?? 0);
    mix(data[index + 2] ?? 0);
    mix(alpha);
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/** 逐像素平均差异 0..1（RGBA 通道绝对差均值；双方均透明的像素视为相同） */
export function frameDifference(
  left: RGBAFrame,
  right: RGBAFrame,
  options: { alphaThreshold?: number } = {},
): number {
  const threshold = clamp(Math.round(options.alphaThreshold ?? 1), 1, 255);
  if (left.width !== right.width || left.height !== right.height) {
    // 不同尺寸帧按导出 contain 的语义归一化到公共画布后再比较
    const width = Math.max(left.width, right.width);
    const height = Math.max(left.height, right.height);
    const normalizedLeft = resizeFrame(left, {
      width,
      height,
      fit: 'contain',
      resample: 'nearest',
    });
    const normalizedRight = resizeFrame(right, {
      width,
      height,
      fit: 'contain',
      resample: 'nearest',
    });
    return frameDifference(normalizedLeft, normalizedRight, options);
  }
  const totalPixels = left.width * left.height;
  if (totalPixels === 0) return 0;
  let sum = 0;
  let visiblePixels = 0;
  for (let index = 0; index < left.data.length; index += 4) {
    const a1 = left.data[index + 3] ?? 0;
    const a2 = right.data[index + 3] ?? 0;
    if (a1 < threshold && a2 < threshold) {
      continue;
    }
    visiblePixels += 1;
    const visibility = Math.max(a1, a2) / 255;
    sum +=
      (Math.abs((left.data[index] ?? 0) - (right.data[index] ?? 0)) +
        Math.abs((left.data[index + 1] ?? 0) - (right.data[index + 1] ?? 0)) +
        Math.abs((left.data[index + 2] ?? 0) - (right.data[index + 2] ?? 0))) *
        visibility +
      Math.abs(a1 - a2);
  }
  // 差异按「至少一帧可见的像素」归一化：小尺寸精灵在透明画布上的移动/跳变更敏感，
  // 同时完全不透明画面与旧的整帧归一化结果一致。
  if (visiblePixels === 0) return 0;
  return clamp(sum / (visiblePixels * 1020), 0, 1);
}

export function framesWithinTolerance(
  left: RGBAFrame,
  right: RGBAFrame,
  tolerance: number,
  options: { alphaThreshold?: number } = {},
): boolean {
  const threshold = clamp(Math.round(options.alphaThreshold ?? 1), 1, 255);
  const safeTolerance = Math.max(0, tolerance);
  if (left.width !== right.width || left.height !== right.height) {
    const width = Math.max(left.width, right.width);
    const height = Math.max(left.height, right.height);
    const normalizedLeft = resizeFrame(left, {
      width,
      height,
      fit: 'contain',
      resample: 'nearest',
    });
    const normalizedRight = resizeFrame(right, {
      width,
      height,
      fit: 'contain',
      resample: 'nearest',
    });
    return framesWithinTolerance(normalizedLeft, normalizedRight, tolerance, options);
  }
  const totalPixels = left.width * left.height;
  if (totalPixels === 0) return true;
  // 早期退出使用总像素上界（可见像素数 <= 总像素数，因此安全）
  const earlyLimit = safeTolerance * totalPixels * 1020;
  let sum = 0;
  let visiblePixels = 0;
  for (let index = 0; index < left.data.length; index += 4) {
    const a1 = left.data[index + 3] ?? 0;
    const a2 = right.data[index + 3] ?? 0;
    if (a1 < threshold && a2 < threshold) continue;
    visiblePixels += 1;
    const visibility = Math.max(a1, a2) / 255;
    sum +=
      (Math.abs((left.data[index] ?? 0) - (right.data[index] ?? 0)) +
        Math.abs((left.data[index + 1] ?? 0) - (right.data[index + 1] ?? 0)) +
        Math.abs((left.data[index + 2] ?? 0) - (right.data[index + 2] ?? 0))) *
        visibility +
      Math.abs(a1 - a2);
    if (sum > earlyLimit) {
      return false;
    }
  }
  return visiblePixels === 0 || sum <= safeTolerance * visiblePixels * 1020;
}

export function analyzeSequence(
  frames: RGBAFrame[],
  options: SequenceAnalysisOptions = {},
): SequenceAnalysis {
  const duplicateThreshold = Math.max(0, options.duplicateThreshold ?? 0.002);
  const jumpThreshold = Math.max(0, options.jumpThreshold ?? 0.35);
  const alphaThreshold = options.alphaThreshold ?? 1;
  const fingerprints = frames.map((frame) => frameFingerprint(frame));
  const firstByFingerprint = new Map<string, number>();
  const items: FrameAnalysisItem[] = [];
  const duplicateGroups = new Map<number, number[]>();
  const duplicateIndices: number[] = [];
  const jumpIndices: number[] = [];
  const flickerIndices: number[] = [];
  let maxDiff = 0;

  const representativeOf: number[] = [];
  const keptRepresentatives: number[] = [];
  const resolveRepresentative = (index: number): number => {
    let current = index;
    let guard = 0;
    while (
      representativeOf[current] !== undefined &&
      representativeOf[current] !== current &&
      guard <= frames.length
    ) {
      current = representativeOf[current]!;
      guard += 1;
    }
    return current;
  };

  frames.forEach((frame, index) => {
    let diffFromPrevious: number | null = null;
    let duplicate = false;
    let duplicateOf: number | null = null;
    let jump = false;
    let flicker = false;
    const fingerprint = fingerprints[index] ?? '';

    if (index > 0) {
      const previous = frames[index - 1]!;
      diffFromPrevious = frameDifference(previous, frame, { alphaThreshold });
      maxDiff = Math.max(maxDiff, diffFromPrevious);
      const earlier = firstByFingerprint.get(fingerprint);
      let duplicateCandidate: number | null = null;
      if (earlier !== undefined) {
        duplicateCandidate = resolveRepresentative(earlier);
      } else {
        const lastRepIndex = keptRepresentatives[keptRepresentatives.length - 1];
        if (lastRepIndex !== undefined) {
          const lastRep = frames[lastRepIndex]!;
          if (
            framesWithinTolerance(lastRep, frame, duplicateThreshold, {
              alphaThreshold,
            })
          ) {
            duplicateCandidate = lastRepIndex;
          }
        }
      }
      if (duplicateCandidate !== null && duplicateCandidate !== index) {
        duplicate = true;
        duplicateOf = duplicateCandidate;
      }
      if (!duplicate && diffFromPrevious >= jumpThreshold) {
        jump = true;
      }
      if (
        index >= 2 &&
        diffFromPrevious > duplicateThreshold * 4 &&
        framesWithinTolerance(frames[index - 2]!, frame, duplicateThreshold, {
          alphaThreshold,
        })
      ) {
        flicker = true;
      }
    }

    if (!firstByFingerprint.has(fingerprint)) {
      firstByFingerprint.set(fingerprint, index);
    }
    if (duplicate && duplicateOf !== null) {
      representativeOf[index] = duplicateOf;
      const group = duplicateGroups.get(duplicateOf) ?? [duplicateOf];
      group.push(index);
      duplicateGroups.set(duplicateOf, group);
      duplicateIndices.push(index);
    } else {
      representativeOf[index] = index;
      keptRepresentatives.push(index);
    }
    if (jump) jumpIndices.push(index);
    if (flicker) flickerIndices.push(index);
    items.push({
      index,
      diffFromPrevious,
      duplicate,
      duplicateOf,
      jump,
      flicker,
    });
  });

  const flaggedIndices = items
    .filter((item) => item.duplicate || item.jump || item.flicker)
    .map((item) => item.index);

  return {
    items,
    duplicateIndices,
    jumpIndices,
    flickerIndices,
    flaggedIndices,
    duplicateGroups: [...duplicateGroups.values()],
    maxDiff,
  };
}

export function dedupeFrames(
  frames: RGBAFrame[],
  options: DedupeOptions = {},
): DedupeResult {
  if (frames.length === 0) {
    return { frames: [], removed: 0, removedMap: [] };
  }
  const mode = options.mode ?? 'adjacent';
  const tolerance = Math.max(0, options.tolerance ?? 0.002);
  const mergeDuration = options.mergeDuration !== false;
  const alphaThreshold = options.alphaThreshold ?? 1;
  const removedMap: Array<[number, number]> = [];

  if (mode === 'adjacent') {
    const kept: RGBAFrame[] = [];
    frames.forEach((frame, index) => {
      const last = kept[kept.length - 1];
      if (last && framesWithinTolerance(last, frame, tolerance, { alphaThreshold })) {
        const keptIndex = kept.length - 1;
        removedMap.push([index, keptIndex]);
        if (mergeDuration) {
          kept[keptIndex] = {
            ...last,
            delayMs: last.delayMs + Math.max(0, frame.delayMs),
          };
        }
        return;
      }
      kept.push(cloneFrame(frame));
    });
    return { frames: kept, removed: removedMap.length, removedMap };
  }

  const kept: RGBAFrame[] = [];
  type Representative = { index: number; frame: RGBAFrame; keptIndex: number };
  const representativesByDims = new Map<string, Representative[]>();
  const representativesByFingerprint = new Map<string, Representative>();
  frames.forEach((frame, index) => {
    const dimKey = `${frame.width}x${frame.height}`;
    const bucket = representativesByDims.get(dimKey) ?? [];
    const fingerprint = frameFingerprint(frame);
    const exactCandidate = representativesByFingerprint.get(fingerprint);
    let match: Representative | undefined;
    if (
      exactCandidate &&
      exactCandidate.frame.width === frame.width &&
      exactCandidate.frame.height === frame.height &&
      framesWithinTolerance(exactCandidate.frame, frame, tolerance, {
        alphaThreshold,
      })
    ) {
      match = exactCandidate;
    } else {
      match = bucket.find((entry) =>
        framesWithinTolerance(entry.frame, frame, tolerance, { alphaThreshold }),
      );
    }
    if (match) {
      removedMap.push([index, match.keptIndex]);
      if (mergeDuration) {
        const current = kept[match.keptIndex]!;
        kept[match.keptIndex] = {
          ...current,
          delayMs: current.delayMs + Math.max(0, frame.delayMs),
        };
      }
      return;
    }
    const clone = cloneFrame(frame);
    const keptIndex = kept.length;
    kept.push(clone);
    const representative: Representative = { index, frame: clone, keptIndex };
    bucket.push(representative);
    representativesByDims.set(dimKey, bucket);
    if (!representativesByFingerprint.has(fingerprint)) {
      representativesByFingerprint.set(fingerprint, representative);
    }
  });
  return { frames: kept, removed: removedMap.length, removedMap };
}

export function sequenceDurationMs(frames: RGBAFrame[]): number {
  return frames.reduce((sum, frame) => sum + Math.max(0, frame.delayMs), 0);
}

export function inferSequenceFps(frames: RGBAFrame[]): number {
  const delays = frames
    .map((frame) => frame.delayMs)
    .filter((delay) => Number.isFinite(delay) && delay > 0)
    .sort((a, b) => a - b);
  if (delays.length === 0) return 8;
  const median = delays[Math.floor(delays.length / 2)] ?? delays[0]!;
  const fps = 1000 / median;
  return Math.max(1, Math.round(fps * 100) / 100);
}

function frameAtTime(frames: RGBAFrame[], timeMs: number): RGBAFrame {
  let cursor = 0;
  let lastVisible: RGBAFrame | null = null;
  for (const frame of frames) {
    const duration = Math.max(0, frame.delayMs);
    if (duration <= 0) continue;
    lastVisible = frame;
    if (timeMs < cursor + duration) {
      return frame;
    }
    cursor += duration;
  }
  return lastVisible ?? frames[frames.length - 1]!;
}

/**
 * 按目标帧率对已有序列（GIF 等）的时间线重采样。
 * 采样点位于每个时间段起点，输出帧延迟统一为 1000/fps。
 */
export function resampleSequenceAtFps(
  frames: RGBAFrame[],
  options: SequenceResampleOptions,
): RGBAFrame[] {
  if (frames.length === 0) return [];
  const fps = options.fps;
  if (!Number.isFinite(fps) || fps <= 0) {
    return [];
  }
  const total = sequenceDurationMs(frames);
  if (total <= 0) return [];
  const startMs = clamp(options.startMs ?? 0, 0, total);
  const endMs = clamp(options.endMs ?? total, startMs, total);
  const range = endMs - startMs;
  if (range <= 0) return [];
  const stepMs = 1000 / fps;
  const fullCount = Math.max(1, Math.ceil(range / stepMs - 1e-9));
  const maxFrames =
    options.maxFrames !== undefined && Number.isFinite(options.maxFrames)
      ? Math.max(1, Math.floor(options.maxFrames))
      : Number.POSITIVE_INFINITY;
  const count = Math.min(fullCount, maxFrames);
  const output: RGBAFrame[] = [];
  for (let index = 0; index < count; index += 1) {
    const sampleTime = startMs + index * stepMs;
    if (sampleTime >= endMs) break;
    const source = frameAtTime(frames, sampleTime);
    const delayMs = Math.min(stepMs, endMs - sampleTime);
    if (delayMs <= 0) break;
    output.push(
      cloneFrame(source, {
        id: `${source.id}-resample-${index}`,
        delayMs,
      }),
    );
  }
  return output;
}

/** 定位下一个/上一个被分析标记的帧下标；direction=1 向下，-1 向上；循环查找 */
export function locateFlaggedFrame(
  analysis: SequenceAnalysis,
  currentIndex: number,
  direction: 1 | -1,
  kinds: Array<'duplicate' | 'jump' | 'flicker'> = ['duplicate', 'jump', 'flicker'],
): number | null {
  const enabled = new Set(kinds);
  const flagged = analysis.items.filter(
    (item) =>
      (enabled.has('duplicate') && item.duplicate) ||
      (enabled.has('jump') && item.jump) ||
      (enabled.has('flicker') && item.flicker),
  );
  if (flagged.length === 0) return null;
  if (direction === 1) {
    const next = flagged.find((item) => item.index > currentIndex);
    return (next ?? flagged[0])?.index ?? null;
  }
  const previous = [...flagged].reverse().find((item) => item.index < currentIndex);
  return (previous ?? flagged[flagged.length - 1])?.index ?? null;
}

/** 给帧批量重命名（prefix_000 规则） */
export function renameFramesSequential(
  frames: RGBAFrame[],
  options: { prefix?: string; start?: number; padding?: number } = {},
): RGBAFrame[] {
  const prefix = options.prefix?.trim() || 'frame';
  const start = Math.max(0, Math.floor(options.start ?? 0));
  const padding = Math.max(1, Math.min(8, Math.round(options.padding ?? 3)));
  return frames.map((frame, index) => ({
    ...frame,
    name: `${prefix}_${String(start + index).padStart(padding, '0')}`,
  }));
}
