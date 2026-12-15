import { describe, expect, it } from 'vitest';

import {
  applyBrushStroke,
  computeFrameAnchor,
  magicWandErase,
  stabilizeFrames,
} from '../src/lib/sequence-edit';
import {
  createEmptyFrame,
  createFrameFromData,
  getFramePixel,
  type RGBAFrame,
} from '../src/lib/sequence-model';

function fillRect(
  frame: RGBAFrame,
  x: number,
  y: number,
  w: number,
  h: number,
  color: [number, number, number, number],
): void {
  for (let py = y; py < y + h; py += 1) {
    for (let px = x; px < x + w; px += 1) {
      if (px < 0 || py < 0 || px >= frame.width || py >= frame.height) continue;
      const offset = (py * frame.width + px) * 4;
      frame.data[offset] = color[0];
      frame.data[offset + 1] = color[1];
      frame.data[offset + 2] = color[2];
      frame.data[offset + 3] = color[3];
    }
  }
}

function rectFrame(
  width: number,
  height: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: [number, number, number, number],
  id = 'f',
): RGBAFrame {
  const frame = createEmptyFrame(width, height, { id, delayMs: 80 });
  fillRect(frame, x, y, w, h, color);
  return frame;
}

describe('applyBrushStroke', () => {
  it('沿线段连续擦除且保持原帧不变', () => {
    const frame = rectFrame(16, 16, 0, 0, 16, 16, [200, 50, 50, 255]);
    const result = applyBrushStroke(
      frame,
      [
        { x: 2, y: 8 },
        { x: 14, y: 8 },
      ],
      { radius: 2, tool: 'erase', hardness: 1 },
    );
    expect(getFramePixel(result, 8, 8)).toEqual([0, 0, 0, 0]);
    expect(getFramePixel(result, 1, 1)?.[3]).toBe(255);
    expect(getFramePixel(frame, 8, 8)?.[3]).toBe(255);
  });

  it('支持半透明绘制与软边透明度渐变', () => {
    const frame = createEmptyFrame(16, 16);
    const result = applyBrushStroke(
      frame,
      [{ x: 8, y: 8 }],
      {
        radius: 4,
        tool: 'paint',
        color: [255, 0, 0, 255],
        opacity: 0.5,
        hardness: 0.5,
      },
    );
    const center = getFramePixel(result, 8, 8);
    expect(center?.[0]).toBe(255);
    expect(center?.[3]).toBeGreaterThan(100);
    expect(center?.[3]).toBeLessThan(140);
    const edge = getFramePixel(result, 11, 8);
    expect(edge?.[3] ?? 0).toBeGreaterThan(0);
    expect(edge?.[3] ?? 255).toBeLessThan(center?.[3] ?? 0);
    expect(getFramePixel(result, 0, 0)?.[3]).toBe(0);
  });

  it('重叠线段不会重复叠加同一笔画', () => {
    const frame = createEmptyFrame(12, 12);
    const result = applyBrushStroke(
      frame,
      [
        { x: 3, y: 6 },
        { x: 9, y: 6 },
        { x: 3, y: 6 },
      ],
      {
        radius: 2,
        tool: 'paint',
        color: [0, 255, 0, 255],
        opacity: 0.25,
        hardness: 1,
      },
    );
    expect(getFramePixel(result, 6, 6)?.[3]).toBe(Math.round(255 * 0.25));
  });

  it('restore 工具从原帧恢复像素，尺寸不匹配时保持原样', () => {
    const source = rectFrame(16, 16, 4, 4, 8, 8, [20, 40, 200, 255], 'same');
    const erased = applyBrushStroke(
      source,
      [{ x: 8, y: 8 }],
      { radius: 6, tool: 'erase', hardness: 1 },
    );
    expect(getFramePixel(erased, 8, 8)?.[3]).toBe(0);
    const restored = applyBrushStroke(
      erased,
      [{ x: 8, y: 8 }],
      { radius: 4, tool: 'restore', hardness: 1 },
      source,
    );
    expect(getFramePixel(restored, 8, 8)).toEqual([20, 40, 200, 255]);
    const wrongSource = createEmptyFrame(8, 8);
    const untouched = applyBrushStroke(
      erased,
      [{ x: 8, y: 8 }],
      { radius: 4, tool: 'restore', hardness: 1 },
      wrongSource,
    );
    expect(getFramePixel(untouched, 8, 8)?.[3]).toBe(0);
  });

  it('空点集或零不透明度返回克隆帧', () => {
    const frame = rectFrame(4, 4, 0, 0, 4, 4, [10, 20, 30, 255]);
    expect(getFramePixel(applyBrushStroke(frame, [], { radius: 2, tool: 'erase' }), 1, 1)).toEqual([
      10, 20, 30, 255,
    ]);
    expect(
      getFramePixel(
        applyBrushStroke(frame, [{ x: 1, y: 1 }], {
          radius: 3,
          tool: 'erase',
          opacity: 0,
        }),
        1,
        1,
      )?.[3],
    ).toBe(255);
  });
});

describe('magicWandErase', () => {
  it('默认只擦除与种子连通的相近颜色，保留不连通同色区域', () => {
    const frame = createEmptyFrame(16, 16);
    fillRect(frame, 0, 0, 16, 16, [30, 200, 60, 255]);
    fillRect(frame, 4, 4, 4, 4, [200, 30, 30, 255]);
    const result = magicWandErase(frame, 1, 1, { tolerance: 20 });
    expect(result.mutated).toBe(true);
    expect(getFramePixel(result.frame, 0, 0)?.[3]).toBe(0);
    expect(getFramePixel(result.frame, 12, 12)?.[3]).toBe(0);
    expect(getFramePixel(result.frame, 5, 5)).toEqual([200, 30, 30, 255]);
    expect(result.erasedPixels).toBe(16 * 16 - 16);
  });

  it('不连通模式会擦除全图所有相近颜色', () => {
    const frame = createEmptyFrame(16, 16);
    fillRect(frame, 0, 0, 16, 16, [30, 200, 60, 255]);
    fillRect(frame, 4, 4, 4, 4, [200, 30, 30, 255]);
    const result = magicWandErase(frame, 1, 1, {
      tolerance: 20,
      contiguous: false,
    });
    expect(getFramePixel(result.frame, 12, 12)?.[3]).toBe(0);
    expect(getFramePixel(result.frame, 5, 5)?.[3]).toBe(255);
    expect(result.erasedPixels).toBe(16 * 16 - 16);
  });

  it('容差控制匹配范围，透明种子与越界种子不发生修改', () => {
    const frame = createEmptyFrame(8, 8);
    fillRect(frame, 0, 0, 8, 8, [100, 100, 100, 255]);
    fillRect(frame, 0, 0, 2, 2, [130, 100, 100, 255]);
    const narrow = magicWandErase(frame, 5, 5, { tolerance: 5 });
    expect(narrow.mutated).toBe(true);
    expect(narrow.erasedPixels).toBe(60);
    expect(getFramePixel(narrow.frame, 0, 0)).toEqual([130, 100, 100, 255]);
    const wide = magicWandErase(frame, 5, 5, { tolerance: 25 });
    expect(wide.erasedPixels).toBe(64);
    expect(magicWandErase(frame, 0, 9).mutated).toBe(false);
    const empty = createEmptyFrame(4, 4);
    expect(magicWandErase(empty, 1, 1).mutated).toBe(false);
  });

  it('支持对角连通', () => {
    const frame = createEmptyFrame(4, 4);
    fillRect(frame, 0, 0, 1, 1, [200, 0, 0, 255]);
    fillRect(frame, 1, 1, 1, 1, [200, 0, 0, 255]);
    const four = magicWandErase(frame, 0, 0, { tolerance: 0 });
    expect(four.erasedPixels).toBe(1);
    const eight = magicWandErase(frame, 0, 0, { tolerance: 0, diagonal: true });
    expect(eight.erasedPixels).toBe(2);
  });
});

describe('computeFrameAnchor / stabilizeFrames', () => {
  it('质心与边界中心锚点计算正确，空帧返回 null', () => {
    const frame = rectFrame(16, 16, 4, 6, 4, 2, [255, 255, 255, 255]);
    expect(computeFrameAnchor(frame, 'centroid')).toEqual({ x: 6, y: 7 });
    expect(computeFrameAnchor(frame, 'bounds')).toEqual({ x: 6, y: 7 });
    expect(computeFrameAnchor(createEmptyFrame(8, 8), 'centroid')).toBeNull();
    expect(computeFrameAnchor(createEmptyFrame(8, 8), 'bounds')).toBeNull();
  });

  it('稳定器把平移抖动的帧对齐到参考帧', () => {
    const a = rectFrame(20, 20, 4, 8, 4, 4, [255, 255, 255, 255], 'a');
    const b = rectFrame(20, 20, 8, 6, 4, 4, [255, 255, 255, 255], 'b');
    const c = rectFrame(20, 20, 2, 11, 4, 4, [255, 255, 255, 255], 'c');
    const result = stabilizeFrames([a, b, c], { mode: 'centroid' });
    expect(result.offsets.map((offset) => [offset.dx, offset.dy])).toEqual([
      [0, 0],
      [-4, 2],
      [2, -3],
    ]);
    expect(result.expanded).toBe(false);
    expect(result.maxShift).toBe(4);
    for (const frame of result.frames) {
      const bounds = getFramePixel(frame, 6, 10);
      expect(bounds?.[3]).toBe(255);
    }
    // 未扩展时负向平移会裁切，原帧不被修改
    expect(getFramePixel(result.frames[2]!, 1, 1)?.[3]).toBe(0);
    expect(getFramePixel(c, 2, 11)?.[3]).toBe(255);
  });

  it('expand 模式扩展画布避免裁切并保持所有帧尺寸一致', () => {
    const a = rectFrame(20, 20, 2, 2, 4, 4, [255, 255, 255, 255], 'a');
    const b = rectFrame(20, 20, 6, 6, 4, 4, [255, 255, 255, 255], 'b');
    const result = stabilizeFrames([a, b], {
      mode: 'bounds',
      expand: true,
    });
    expect(result.expanded).toBe(true);
    expect(result.width).toBe(24);
    expect(result.height).toBe(24);
    expect(result.frames.every((frame) => frame.width === 24 && frame.height === 24)).toBe(
      true,
    );
    // 对齐后两帧内容边界都位于扩展画布中的同一位置
    expect(getFramePixel(result.frames[0]!, 6, 6)?.[3]).toBe(255);
    expect(getFramePixel(result.frames[1]!, 6, 6)?.[3]).toBe(255);
    expect(getFramePixel(result.frames[1]!, 4, 4)?.[3]).toBe(0);
    expect(getFramePixel(result.frames[1]!, 10, 10)?.[3]).toBe(0);
  });

  it('全透明帧与空输入安全处理', () => {
    const empty = stabilizeFrames([]);
    expect(empty.frames).toEqual([]);
    expect(empty.width).toBe(0);
    const transparent = createEmptyFrame(4, 4, { id: 't' });
    const result = stabilizeFrames([transparent]);
    expect(result.offsets[0]).toEqual({ dx: 0, dy: 0, anchor: null });
    expect(result.maxShift).toBe(0);
    expect(result.frames[0]?.data.length).toBe(64);
    expect(createFrameFromData(new Uint8ClampedArray(64), 4, 4).width).toBe(4);
  });
});
