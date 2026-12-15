import { describe, expect, it } from 'vitest';

import {
  adjustFrameColor,
  analyzeSequence,
  applyAlphaCleanup,
  cloneFrame,
  composeFrameOnCanvas,
  computeAlphaBounds,
  computeCommonAlphaBounds,
  createEmptyFrame,
  createFrameFromData,
  dedupeFrames,
  detectBackgroundColor,
  fitDimensions,
  flattenFrameOnColor,
  flipFrame,
  frameDifference,
  frameFingerprint,
  framesWithinTolerance,
  getFramePixel,
  inferSequenceFps,
  keyOutBackground,
  locateFlaggedFrame,
  offsetFrame,
  padFrame,
  renameFramesSequential,
  resampleSequenceAtFps,
  resizeFrame,
  rotateFrameQuarterTurns,
  sequenceDurationMs,
  trimFrames,
} from '../src/lib/sequence-model';
import type { RGBAFrame } from '../src/lib/sequence-model';

function solidFrame(
  width: number,
  height: number,
  color: [number, number, number, number],
  options: { id?: string; name?: string; delayMs?: number; offsetX?: number; offsetY?: number; boxW?: number; boxH?: number } = {},
): RGBAFrame {
  const data = new Uint8ClampedArray(width * height * 4);
  const x0 = options.offsetX ?? 0;
  const y0 = options.offsetY ?? 0;
  const boxW = options.boxW ?? width;
  const boxH = options.boxH ?? height;
  for (let y = y0; y < Math.min(height, y0 + boxH); y += 1) {
    for (let x = x0; x < Math.min(width, x0 + boxW); x += 1) {
      const index = (y * width + x) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = color[3];
    }
  }
  return createFrameFromData(data, width, height, {
    id: options.id ?? 'f',
    name: options.name ?? 'frame',
    delayMs: options.delayMs ?? 100,
  });
}

describe('sequence-model 基础操作', () => {
  it('计算透明边界、公共边界并裁剪/扩展', () => {
    const frame = solidFrame(8, 8, [255, 0, 0, 255], { offsetX: 2, offsetY: 3, boxW: 3, boxH: 2 });
    expect(computeAlphaBounds(frame)).toEqual({ x: 2, y: 3, w: 3, h: 2, empty: false });
    const empty = createEmptyFrame(4, 4);
    expect(computeAlphaBounds(empty).empty).toBe(true);

    const trimmedCommon = trimFrames([frame], { mode: 'common', padding: 1 });
    expect(trimmedCommon[0]).toMatchObject({ width: 5, height: 4 });
    expect(getFramePixel(trimmedCommon[0]!, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(getFramePixel(trimmedCommon[0]!, 1, 1)).toEqual([255, 0, 0, 255]);
    expect(trimmedCommon[0]!.id).toBe(frame.id);

    const second = solidFrame(8, 8, [0, 255, 0, 255], { offsetX: 5, offsetY: 1, boxW: 2, boxH: 2 });
    const union = computeCommonAlphaBounds([frame, second]);
    expect(union).toMatchObject({ x: 2, y: 1, w: 5, h: 4 });
    const each = trimFrames([frame, second], { mode: 'each', padding: 0 });
    expect(each[0]).toMatchObject({ width: 3, height: 2 });
    expect(each[1]).toMatchObject({ width: 2, height: 2 });
    expect(trimFrames([empty], { mode: 'each' })[0]!.width).toBe(4);
  });

  it('公共透明边裁剪兼容混合尺寸帧并保持输出尺寸一致', () => {
    const a = solidFrame(6, 4, [0, 0, 0, 0]);
    for (let y = 1; y < 4; y += 1) for (let x = 1; x < 4; x += 1) a.data.set([255, 0, 0, 255], (y * 6 + x) * 4);
    const b = solidFrame(4, 4, [0, 0, 0, 0]);
    for (let y = 0; y < 3; y += 1) for (let x = 0; x < 4; x += 1) b.data.set([0, 0, 255, 255], (y * 4 + x) * 4);
    const trimmed = trimFrames([a, b], { mode: 'common' });
    expect(trimmed[0]?.width).toBe(4);
    expect(trimmed[0]?.height).toBe(4);
    expect(trimmed[1]?.width).toBe(4);
    expect(trimmed[1]?.height).toBe(4);
    // a 的内容原本从 (1,1) 开始，b 从 (0,0) 开始；公共裁剪后位置保持不变
    expect(getFramePixel(trimmed[0]!, 0, 0)?.[3]).toBe(0);
    expect(getFramePixel(trimmed[0]!, 1, 1)?.[3]).toBe(255);
    expect(getFramePixel(trimmed[1]!, 0, 0)?.[3]).toBe(255);
  });

  it('padFrame 使用 fill 时按 source-over 合成透明/半透明像素', () => {
    const data = new Uint8ClampedArray([
      255, 0, 0, 0,
      0, 0, 255, 128,
    ]);
    const frame = createFrameFromData(data, 2, 1);
    const padded = padFrame(frame, { right: 1 }, { fill: [0, 255, 0, 255] });
    // 全透明红应与绿色底色合成为绿色，不应保留透明洞
    expect(getFramePixel(padded, 0, 0)).toEqual([0, 255, 0, 255]);
    // 半透明蓝与绿底合成 alpha 为 255
    const blended = getFramePixel(padded, 1, 0)!;
    expect(blended[3]).toBe(255);
    expect(blended[1]).toBeGreaterThan(100);
    expect(blended[2]).toBeGreaterThan(100);
    // 外部填充区域为纯绿
    expect(getFramePixel(padded, 2, 0)).toEqual([0, 255, 0, 255]);
  });

  it('放入画布支持不同尺寸与锚点', () => {
    const frame = solidFrame(2, 2, [10, 20, 30, 255]);
    const centered = composeFrameOnCanvas(frame, 6, 4);
    expect(centered.width).toBe(6);
    expect(getFramePixel(centered, 2, 1)).toEqual([10, 20, 30, 255]);
    expect(getFramePixel(centered, 0, 0)).toEqual([0, 0, 0, 0]);
    const topLeft = composeFrameOnCanvas(frame, 4, 4, { anchor: 'top-left' });
    expect(getFramePixel(topLeft, 0, 0)).toEqual([10, 20, 30, 255]);
    const bottom = composeFrameOnCanvas(frame, 6, 6, { anchor: 'bottom-center' });
    expect(getFramePixel(bottom, 2, 4)).toEqual([10, 20, 30, 255]);
  });

  it('缩放支持拉伸/包含/铺满与最近邻/预乘双线性', () => {
    const frame = solidFrame(4, 2, [255, 0, 0, 255]);
    const stretched = resizeFrame(frame, { width: 8, height: 4, fit: 'stretch', resample: 'nearest' });
    expect(stretched.width).toBe(8);
    expect(getFramePixel(stretched, 7, 3)).toEqual([255, 0, 0, 255]);
    const contained = resizeFrame(frame, { width: 4, height: 4, fit: 'contain' });
    expect(getFramePixel(contained, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(getFramePixel(contained, 0, 1)).toEqual([255, 0, 0, 255]);
    const covered = resizeFrame(solidFrame(4, 2, [0, 255, 0, 255]), { width: 2, height: 2, fit: 'cover' });
    expect(covered.width).toBe(2);
    expect(getFramePixel(covered, 1, 1)).toEqual([0, 255, 0, 255]);
    expect(fitDimensions(10, 5, 10, 10, 'contain')).toMatchObject({
      drawWidth: 10,
      drawHeight: 5,
      offsetY: 2,
    });
  });

  it('双线性缩放保留半透明边缘且避免黑边', () => {
    // 2x1：左半透明红色，右透明；放大到 4x1 后中间像素 alpha 应介于 0..255
    const data = new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 0, 0, 0,
    ]);
    const frame = createFrameFromData(data, 2, 1, { id: 'edge' });
    const scaled = resizeFrame(frame, {
      width: 4,
      height: 1,
      fit: 'stretch',
      resample: 'bilinear',
    });
    const rightEdge = getFramePixel(scaled, 1, 0)!;
    const left = getFramePixel(scaled, 0, 0)!;
    expect(left).toEqual([255, 0, 0, 255]);
    expect(rightEdge[3]).toBeGreaterThan(0);
    expect(rightEdge[3]).toBeLessThan(255);
    // 未预乘会产生发黑或透明色渗色；预乘后 RGB 应保持红色系
    expect(rightEdge[0]).toBeGreaterThan(200);
    expect(rightEdge[1]).toBeLessThan(40);
  });

  it('区域平均缩放保留颜色均值与预乘 alpha 混合', () => {
    // 4x4 红蓝棋盘格缩小到 2x2：每个输出像素覆盖 2x2 源像素，应得到红蓝均值
    const checker = createEmptyFrame(4, 4);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const color = (x + y) % 2 === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255];
        checker.data.set(color, (y * 4 + x) * 4);
      }
    }
    const averaged = resizeFrame(checker, {
      width: 2,
      height: 2,
      fit: 'stretch',
      resample: 'area',
    });
    expect(averaged.width).toBe(2);
    const pixel = getFramePixel(averaged, 0, 0)!;
    expect(pixel[0]).toBe(128);
    expect(pixel[2]).toBe(128);
    expect(pixel[3]).toBe(255);

    // 全透明红 + 不透明蓝平均：颜色保持蓝，alpha 约为一半，不出现暗边
    const data = new Uint8ClampedArray([
      255, 0, 0, 0,
      0, 0, 255, 255,
    ]);
    const half = createFrameFromData(data, 2, 1);
    const mixed = resizeFrame(half, {
      width: 1,
      height: 1,
      fit: 'stretch',
      resample: 'area',
    });
    expect(getFramePixel(mixed, 0, 0)).toEqual([0, 0, 255, 128]);
  });

  it('翻转、旋转与偏移', () => {
    const data = new Uint8ClampedArray(2 * 2 * 4);
    // [红, 绿; 蓝, 透明]
    data.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0]);
    const frame = createFrameFromData(data, 2, 2);
    const flipped = flipFrame(frame, 'horizontal');
    expect(getFramePixel(flipped, 0, 0)).toEqual([0, 255, 0, 255]);
    const vertical = flipFrame(frame, 'vertical');
    expect(getFramePixel(vertical, 0, 0)).toEqual([0, 0, 255, 255]);
    const rotated = rotateFrameQuarterTurns(frame, 1);
    expect(rotated.width).toBe(2);
    expect(getFramePixel(rotated, 1, 0)).toEqual([255, 0, 0, 255]);
    const shifted = offsetFrame(frame, 1, 0);
    expect(getFramePixel(shifted, 1, 0)).toEqual([255, 0, 0, 255]);
    expect(getFramePixel(shifted, 0, 0)).toEqual([0, 0, 0, 0]);
    const wrapped = offsetFrame(frame, 1, 0, { wrap: true });
    expect(getFramePixel(wrapped, 0, 0)).toEqual([0, 255, 0, 255]);
  });
});

describe('sequence-model 抠图与半透明处理', () => {
  it('自动检测纯色背景并保留透明像素', () => {
    const tiny = solidFrame(2, 2, [10, 20, 30, 255]);
    expect(detectBackgroundColor(tiny)).toEqual([10, 20, 30]);
    expect(detectBackgroundColor(solidFrame(3, 3, [30, 20, 10, 255]))).toEqual([
      30, 20, 10,
    ]);
    const frame = solidFrame(6, 6, [20, 180, 60, 255]);
    // 中央放一个 2x2 红色对象
    for (let y = 2; y < 4; y += 1) {
      for (let x = 2; x < 4; x += 1) {
        const index = (y * 6 + x) * 4;
        frame.data.set([220, 20, 20, 255], index);
      }
    }
    expect(detectBackgroundColor(frame)).toEqual([20, 180, 60]);
    expect(detectBackgroundColor(createEmptyFrame(4, 4))).toBeNull();
  });

  it('色键抠图支持羽化软边、去溢色并保留半透明', () => {
    // 3x1: 纯绿背景 / 半透明绿边 / 红色主体
    const data = new Uint8ClampedArray([
      0, 255, 0, 255,
      90, 230, 90, 128,
      255, 0, 0, 255,
    ]);
    const frame = createFrameFromData(data, 3, 1);
    const keyed = keyOutBackground(frame, {
      color: [0, 255, 0],
      tolerance: 20,
      softness: 80,
      spillSuppression: 0.8,
    });
    expect(getFramePixel(keyed, 0, 0)?.[3]).toBe(0);
    const edge = getFramePixel(keyed, 1, 0)!;
    expect(edge[3]).toBeGreaterThan(0);
    expect(edge[3]).toBeLessThan(128);
    // 绿色主通道被抑制（去溢色）
    expect(edge[1]).toBeLessThan(200);
    const body = getFramePixel(keyed, 2, 0)!;
    expect(body).toEqual([255, 0, 0, 255]);
  });

  it('边缘连通抠图保留主体内部与背景同色的区域', () => {
    const frame = solidFrame(10, 10, [0, 255, 0, 255]);
    for (let y = 2; y < 8; y += 1) {
      for (let x = 2; x < 8; x += 1) {
        frame.data.set([220, 30, 30, 255], (y * 10 + x) * 4);
      }
    }
    // 红色主体内部挖出一块与背景相同的绿色（例如眼睛/宝石）
    for (let y = 4; y < 6; y += 1) {
      for (let x = 4; x < 6; x += 1) {
        frame.data.set([0, 255, 0, 255], (y * 10 + x) * 4);
      }
    }
    const connected = keyOutBackground(frame, {
      color: [0, 255, 0],
      tolerance: 20,
      connected: true,
    });
    expect(getFramePixel(connected, 0, 0)?.[3]).toBe(0);
    expect(getFramePixel(connected, 2, 2)?.[3]).toBe(255);
    // 内部绿色不与画面边缘连通，应被保留
    expect(getFramePixel(connected, 4, 4)).toEqual([0, 255, 0, 255]);

    const global = keyOutBackground(frame, {
      color: [0, 255, 0],
      tolerance: 20,
    });
    expect(getFramePixel(global, 4, 4)?.[3]).toBe(0);
    expect(getFramePixel(global, 2, 2)?.[3]).toBe(255);
  });

  it('边缘连通抠图仍对前景执行去溢色', () => {
    const frame = solidFrame(4, 4, [0, 255, 0, 255]);
    for (let y = 1; y < 3; y += 1) {
      for (let x = 1; x < 3; x += 1) {
        frame.data.set([100, 230, 100, 255], (y * 4 + x) * 4);
      }
    }
    const keyed = keyOutBackground(frame, {
      color: [0, 255, 0],
      tolerance: 40,
      connected: true,
      spillSuppression: 1,
    });
    expect(getFramePixel(keyed, 0, 0)?.[3]).toBe(0);
    const foreground = getFramePixel(keyed, 1, 1)!;
    expect(foreground[3]).toBe(255);
    // 前景原本 G=230 > max(R,B)=100，去溢色后 G 应降至 100
    expect(foreground[1]).toBeLessThanOrEqual(110);
  });

  it('alpha 清理默认保留半透明渐变，binary 模式二值化', () => {
    const data = new Uint8ClampedArray([
      255, 0, 0, 100,
      255, 0, 0, 200,
      255, 0, 0, 30,
    ]);
    const frame = createFrameFromData(data, 3, 1);
    const preserved = applyAlphaCleanup(frame, { lowCutoff: 50 });
    expect(getFramePixel(preserved, 0, 0)?.[3]).toBe(100);
    expect(getFramePixel(preserved, 1, 0)?.[3]).toBe(200);
    expect(getFramePixel(preserved, 2, 0)?.[3]).toBe(0);

    const binary = applyAlphaCleanup(frame, { mode: 'binary', threshold: 128 });
    expect(getFramePixel(binary, 0, 0)?.[3]).toBe(0);
    expect(getFramePixel(binary, 1, 0)?.[3]).toBe(255);
    expect(getFramePixel(binary, 2, 0)?.[3]).toBe(0);

    const boosted = applyAlphaCleanup(frame, { mode: 'boost', gain: 1.5 });
    expect(getFramePixel(boosted, 0, 0)?.[3]).toBeGreaterThan(100);
    expect(getFramePixel(boosted, 0, 0)![3]).toBeLessThanOrEqual(255);
  });

  it('调色与背景合成', () => {
    const frame = solidFrame(2, 1, [100, 100, 100, 128]);
    const brighter = adjustFrameColor(frame, { brightness: 20, alphaMultiplier: 0.5 });
    expect(getFramePixel(brighter, 0, 0)?.[0]).toBe(151);
    expect(getFramePixel(brighter, 0, 0)?.[3]).toBe(64);
    const gray = adjustFrameColor(solidFrame(1, 1, [255, 0, 0, 255]), { saturation: -100 });
    expect(getFramePixel(gray, 0, 0)?.[0]).toBe(getFramePixel(gray, 0, 0)?.[1]);

    const flat = flattenFrameOnColor(solidFrame(1, 1, [255, 0, 0, 128]), [0, 0, 255]);
    const pixel = getFramePixel(flat, 0, 0)!;
    expect(pixel[3]).toBe(255);
    expect(pixel[0]).toBeGreaterThan(120);
    expect(pixel[2]).toBeGreaterThan(120);
  });
});

describe('sequence-model 分析、去重与时间线', () => {
  it('指纹忽略透明像素颜色，差异与相似判断正确', () => {
    const a = createFrameFromData(new Uint8ClampedArray([255, 0, 0, 0]), 1, 1);
    const b = createFrameFromData(new Uint8ClampedArray([0, 255, 0, 0]), 1, 1);
    expect(frameFingerprint(a)).toBe(frameFingerprint(b));
    const red = solidFrame(2, 2, [255, 0, 0, 255]);
    const blue = solidFrame(2, 2, [0, 0, 255, 255]);
    expect(frameDifference(red, red)).toBe(0);
    expect(frameDifference(red, blue)).toBe(0.5);
    expect(framesWithinTolerance(red, blue, 0.02)).toBe(false);
    expect(framesWithinTolerance(red, cloneFrame(red), 0)).toBe(true);
    // 不同尺寸帧按居中公共画布比较，而不是一律判为 100% 差异
    const trimmed = createFrameFromData(new Uint8ClampedArray([255, 0, 0, 255]), 1, 1);
    expect(frameDifference(red, trimmed)).toBe(0);
    expect(framesWithinTolerance(red, trimmed, 0)).toBe(true);
    const greenTiny = createFrameFromData(new Uint8ClampedArray([0, 255, 0, 255]), 1, 1);
    expect(frameDifference(red, greenTiny)).toBeGreaterThan(0);
    // 极低 alpha 像素的 RGB 噪声不应被放大为明显差异
    const faintRed = createFrameFromData(new Uint8ClampedArray([255, 0, 0, 1]), 1, 1);
    const faintGreen = createFrameFromData(new Uint8ClampedArray([0, 255, 0, 1]), 1, 1);
    expect(frameDifference(faintRed, faintGreen)).toBeLessThan(0.01);
    expect(framesWithinTolerance(faintRed, faintGreen, 0.01)).toBe(true);
  });

  it('分析重复帧、跳变与单帧闪回并定位', () => {
    const red = solidFrame(2, 2, [255, 0, 0, 255], { id: 'red' });
    const blue = solidFrame(2, 2, [0, 0, 255, 255], { id: 'blue' });
    const green = solidFrame(2, 2, [0, 255, 0, 255], { id: 'green' });
    const frames = [
      red,
      cloneFrame(red, { id: 'red2' }),
      blue,
      cloneFrame(red, { id: 'red3' }),
      green,
    ];
    const analysis = analyzeSequence(frames, {
      duplicateThreshold: 0.01,
      jumpThreshold: 0.3,
    });
    expect(analysis.items[1]?.duplicate).toBe(true);
    expect(analysis.items[1]?.duplicateOf).toBe(0);
    expect(analysis.items[2]?.jump).toBe(true);
    expect(analysis.items[3]?.duplicate).toBe(true);
    expect(analysis.items[3]?.duplicateOf).toBe(0);
    // 第 3 帧与 2 帧前(索引 1)同为红色，且与前一帧(蓝)差异巨大 -> 单帧闪回
    expect(analysis.items[3]?.flicker).toBe(true);
    expect(analysis.duplicateGroups[0]).toEqual([0, 1, 3]);
    expect(analysis.jumpIndices).toContain(2);
    expect(locateFlaggedFrame(analysis, 0, 1)).toBe(1);
    expect(locateFlaggedFrame(analysis, 1, 1)).toBe(2);
    expect(locateFlaggedFrame(analysis, 0, -1)).toBe(4);
    expect(locateFlaggedFrame(analysis, 2, 1, ['jump'])).toBe(4);
    expect(locateFlaggedFrame(analysis, 3, -1, ['jump'])).toBe(2);
  });

  it('连续重复帧指向根代表，且容差漂移与去重策略一致', () => {
    const p0 = solidFrame(1, 1, [255, 0, 0, 255], { id: 'p0' });
    const p1 = solidFrame(1, 1, [248, 0, 0, 255], { id: 'p1' });
    const p2 = solidFrame(1, 1, [241, 0, 0, 255], { id: 'p2' });
    const analysis = analyzeSequence([p0, p1, p2], {
      duplicateThreshold: 0.01,
      jumpThreshold: 0.9,
    });
    expect(analysis.items[1]?.duplicate).toBe(true);
    expect(analysis.items[1]?.duplicateOf).toBe(0);
    // 与上一个保留代表 p0 差异超过阈值 -> 不重复，与相邻去重结果一致
    expect(analysis.items[2]?.duplicate).toBe(false);
    expect(analysis.duplicateGroups).toEqual([[0, 1]]);
    const deduped = dedupeFrames([p0, p1, p2], { mode: 'adjacent', tolerance: 0.01 });
    expect(deduped.removedMap).toEqual([[1, 0]]);
    expect(deduped.frames).toHaveLength(2);

    // p3 与 p1 像素完全相同，但 p1 是副本，duplicateOf 应解析到根代表 p0
    const p3 = solidFrame(1, 1, [248, 0, 0, 255], { id: 'p3' });
    const chain = analyzeSequence([p0, p1, p3], {
      duplicateThreshold: 0.01,
      jumpThreshold: 0.9,
    });
    expect(chain.items[2]?.duplicate).toBe(true);
    expect(chain.items[2]?.duplicateOf).toBe(0);
    expect(chain.duplicateGroups).toEqual([[0, 1, 2]]);
  });

  it('去重支持相邻/全局模式并合并时长', () => {
    const red = solidFrame(2, 2, [255, 0, 0, 255], { id: 'r', delayMs: 100 });
    const red2 = solidFrame(2, 2, [255, 0, 0, 255], { id: 'r2', delayMs: 50 });
    const blue = solidFrame(2, 2, [0, 0, 255, 255], { id: 'b', delayMs: 80 });
    const red3 = solidFrame(2, 2, [255, 0, 0, 255], { id: 'r3', delayMs: 40 });
    const adjacent = dedupeFrames([red, red2, blue, red3], { mode: 'adjacent' });
    expect(adjacent.removed).toBe(1);
    expect(adjacent.frames.map((frame) => frame.id)).toEqual(['r', 'b', 'r3']);
    expect(adjacent.frames[0]?.delayMs).toBe(150);

    const all = dedupeFrames([red, red2, blue, red3], { mode: 'all' });
    expect(all.removed).toBe(2);
    expect(all.frames.map((frame) => frame.id)).toEqual(['r', 'b']);
    expect(all.frames[0]?.delayMs).toBe(190);
    // removedMap 第二项是去重后保留帧的下标，而不是原始下标
    expect(all.removedMap).toEqual([
      [1, 0],
      [3, 0],
    ]);
    const mixed = dedupeFrames([red, blue, red2, blue, red3], { mode: 'all' });
    expect(mixed.frames.map((frame) => frame.id)).toEqual(['r', 'b']);
    expect(mixed.removedMap).toEqual([
      [2, 0],
      [3, 1],
      [4, 0],
    ]);
    expect(dedupeFrames([], { mode: 'all' })).toEqual({ frames: [], removed: 0, removedMap: [] });
  });

  it('按帧率重采样时间线并推断帧率', () => {
    const red = solidFrame(1, 1, [255, 0, 0, 255], { id: 'r', delayMs: 500 });
    const blue = solidFrame(1, 1, [0, 0, 255, 255], { id: 'b', delayMs: 500 });
    const sampled = resampleSequenceAtFps([red, blue], { fps: 4 });
    expect(sampled).toHaveLength(4);
    expect(sampled.map((frame) => frame.id.startsWith('r') ? 'r' : 'b')).toEqual([
      'r',
      'r',
      'b',
      'b',
    ]);
    expect(sampled[0]?.delayMs).toBe(250);
    expect(resampleSequenceAtFps([], { fps: 10 })).toEqual([]);
    const shortRange = resampleSequenceAtFps([red], { fps: 2, startMs: 100, endMs: 400 });
    expect(shortRange).toHaveLength(1);
    expect(shortRange[0]?.delayMs).toBe(300);
    // 非整除尾部保留为缩短的末帧，总时长与请求范围一致
    const tailStop = resampleSequenceAtFps(
      [solidFrame(1, 1, [255, 0, 0, 255], { delayMs: 460 })],
      { fps: 8, startMs: 0, endMs: 460 },
    );
    expect(tailStop).toHaveLength(4);
    expect(tailStop.map((frame) => frame.delayMs)).toEqual([125, 125, 125, 85]);
    expect(sequenceDurationMs(tailStop)).toBe(460);
    const capped = resampleSequenceAtFps([red, blue], { fps: 20, maxFrames: 3 });
    expect(capped).toHaveLength(3);
    expect(sequenceDurationMs([red, blue])).toBe(1000);
    expect(inferSequenceFps([red, blue])).toBe(2);
    expect(inferSequenceFps([])).toBe(8);
    expect(
      renameFramesSequential([red, blue], { prefix: 'hero', start: 2 }).map((frame) => frame.name),
    ).toEqual(['hero_002', 'hero_003']);
  });
});
