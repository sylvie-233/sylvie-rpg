import { describe, expect, it } from 'vitest';

import {
  buildAtlasJson,
  packFrames,
  packFramesCompact,
  packFramesWithMode,
  parseAtlasPackingMeta,
  validateAtlasDocument,
} from '../src/lib/sprite-model';
import type { FrameInput, PackedAtlas } from '../src/lib/sprite-model';

function assertPackingInvariants(
  packed: PackedAtlas,
  inputs: FrameInput[],
  padding: number,
  maxWidth?: number,
): void {
  expect(packed.padding).toBe(padding);
  expect(packed.frames).toHaveLength(inputs.length);
  // 包内输出保持输入顺序，避免紧凑排序打乱动画帧序列。
  expect(packed.frames.map((frame) => frame.id)).toEqual(
    inputs.map((frame) => frame.id),
  );
  expect(packed.mode).toBe('compact');
  if (inputs.length === 0) {
    expect(packed.width).toBe(0);
    expect(packed.height).toBe(0);
    expect(packed.frames).toEqual([]);
    return;
  }
  const right = Math.max(...packed.frames.map((frame) => frame.x + frame.width));
  const bottom = Math.max(...packed.frames.map((frame) => frame.y + frame.height));
  expect(packed.width).toBe(right);
  expect(packed.height).toBe(bottom);
  if (maxWidth !== undefined) {
    expect(packed.width).toBeLessThanOrEqual(maxWidth);
  }
  for (const frame of packed.frames) {
    expect(Number.isInteger(frame.x)).toBe(true);
    expect(Number.isInteger(frame.y)).toBe(true);
    expect(Number.isInteger(frame.width)).toBe(true);
    expect(Number.isInteger(frame.height)).toBe(true);
    expect(frame.width).toBeGreaterThan(0);
    expect(frame.height).toBeGreaterThan(0);
    expect(frame.x).toBeGreaterThanOrEqual(padding);
    expect(frame.y).toBeGreaterThanOrEqual(padding);
    expect(frame.x + frame.width).toBeLessThanOrEqual(packed.width);
    expect(frame.y + frame.height).toBeLessThanOrEqual(packed.height);
  }
  for (let i = 0; i < packed.frames.length; i += 1) {
    for (let j = i + 1; j < packed.frames.length; j += 1) {
      const a = packed.frames[i]!;
      const b = packed.frames[j]!;
      const separatedX =
        a.x + a.width + padding <= b.x || b.x + b.width + padding <= a.x;
      const separatedY =
        a.y + a.height + padding <= b.y || b.y + b.height + padding <= a.y;
      expect(separatedX || separatedY).toBe(true);
    }
  }
}

describe('紧凑装箱', () => {
  it('多尺寸帧不重叠、间距不小于 padding，并比同列数网格更省面积', () => {
    const inputs: FrameInput[] = [
      { id: 'big', name: 'big', width: 64, height: 64 },
      { id: 'small-a', name: 'small-a', width: 32, height: 32 },
      { id: 'small-b', name: 'small-b', width: 32, height: 32 },
    ];
    const packed = packFramesCompact(inputs, { padding: 2, maxWidth: 100 });
    assertPackingInvariants(packed, inputs, 2, 100);
    expect(packed.layout).toEqual({ mode: 'compact', padding: 2, maxWidth: 100 });
    expect(packed.width).toBe(100);
    expect(packed.height).toBe(100);
    expect(packed.columns).toBe(2);
    expect(packed.rows).toBe(2);
    expect(packed.cellWidth).toBe(64);
    expect(packed.cellHeight).toBe(64);
    expect(packed.frames[0]).toMatchObject({ x: 2, y: 2 });
    expect(packed.frames[1]).toMatchObject({ x: 68, y: 2 });
    expect(packed.frames[2]).toMatchObject({ x: 2, y: 68 });

    const grid = packFrames(inputs, 2, 2);
    expect(packed.width * packed.height).toBeLessThan(grid.width * grid.height);
  });

  it('结果确定且同尺寸帧保持输入顺序与稳定位置', () => {
    const inputs: FrameInput[] = [
      { id: 'tall', name: 'tall', width: 20, height: 64 },
      { id: 'small-a', name: 'small-a', width: 16, height: 16 },
      { id: 'small-b', name: 'small-b', width: 16, height: 16 },
    ];
    const first = packFramesCompact(inputs, { padding: 3, maxWidth: 80 });
    const second = packFramesCompact(inputs, { padding: 3, maxWidth: 80 });
    expect(second).toEqual(first);
    assertPackingInvariants(first, inputs, 3, 80);
    expect(first.frames.map((frame) => frame.id)).toEqual([
      'tall',
      'small-a',
      'small-b',
    ]);

    const same: FrameInput[] = [
      { id: 'a', name: 'a', width: 16, height: 16 },
      { id: 'b', name: 'b', width: 16, height: 16 },
      { id: 'c', name: 'c', width: 16, height: 16 },
    ];
    const stable = packFramesCompact(same, { padding: 2, maxWidth: 40 });
    assertPackingInvariants(stable, same, 2, 40);
    expect(stable.frames[0]).toMatchObject({ id: 'a', x: 2, y: 2 });
    expect(stable.frames[1]).toMatchObject({ id: 'b', x: 20, y: 2 });
    expect(stable.frames[2]).toMatchObject({ id: 'c', x: 2, y: 20 });
    expect(packFramesCompact(same, { padding: 2, maxWidth: 40 })).toEqual(stable);
    // 位置参数快捷形式与 packFrames(options) 均可用。
    expect(packFramesCompact(same, 2, 40)).toEqual(stable);
    const viaPackFrames = packFrames(inputs, {
      mode: 'compact',
      padding: 3,
      maxWidth: 80,
    });
    expect(viaPackFrames).toEqual(first);
  });

  it('单帧与空输入安全', () => {
    const singleInputs: FrameInput[] = [
      { id: 'only', name: 'only', width: 24, height: 12 },
    ];
    const single = packFramesCompact(singleInputs, { padding: 3, maxWidth: 100 });
    assertPackingInvariants(single, singleInputs, 3, 100);
    expect(single).toMatchObject({
      width: 27,
      height: 15,
      columns: 1,
      rows: 1,
      cellWidth: 24,
      cellHeight: 12,
    });
    expect(single.frames[0]).toEqual({
      id: 'only',
      name: 'only',
      width: 24,
      height: 12,
      x: 3,
      y: 3,
    });
    expect(single.layout).toEqual({ mode: 'compact', padding: 3, maxWidth: 100 });

    const empty = packFramesCompact([], { padding: 5, maxWidth: 64 });
    assertPackingInvariants(empty, [], 5, 64);
    expect(empty).toMatchObject({
      width: 0,
      height: 0,
      columns: 0,
      rows: 0,
      cellWidth: 0,
      cellHeight: 0,
      frames: [],
    });
    expect(empty.layout).toEqual({ mode: 'compact', padding: 5, maxWidth: 64 });

    const emptyDefault = packFramesCompact([]);
    expect(emptyDefault).toMatchObject({
      width: 0,
      height: 0,
      padding: 0,
      frames: [],
      layout: { mode: 'compact', padding: 0 },
    });
  });

  it('极限 padding 与最大宽度不足时保持帧在画布内', () => {
    const extremeInputs: FrameInput[] = [
      { id: 'a', name: 'a', width: 10, height: 10 },
      { id: 'b', name: 'b', width: 10, height: 10 },
    ];
    const extreme = packFramesCompact(extremeInputs, {
      padding: 1000,
      maxWidth: 1500,
    });
    assertPackingInvariants(extreme, extremeInputs, 1000, 1500);
    expect(extreme.width).toBe(1010);
    expect(extreme.height).toBe(2020);

    const wideInputs: FrameInput[] = [
      { id: 'wide', name: 'wide', width: 50, height: 20 },
      { id: 'tall', name: 'tall', width: 20, height: 50 },
    ];
    const clamped = packFramesCompact(wideInputs, { padding: 4, maxWidth: 10 });
    // 最大宽度小于 单帧宽度 + padding 时自动放宽，保证不裁切帧。
    expect(clamped.layout?.maxWidth).toBe(54);
    assertPackingInvariants(clamped, wideInputs, 4, 54);
    expect(clamped.width).toBe(54);
    expect(clamped.height).toBe(78);

    // 负数 / 0 最大宽度按自动处理。
    for (const maxWidth of [0, -12, Number.NaN]) {
      const auto = packFramesCompact(wideInputs, { padding: 2, maxWidth });
      expect(auto.layout?.maxWidth).toBeGreaterThanOrEqual(52);
      assertPackingInvariants(auto, wideInputs, 2, auto.layout?.maxWidth);
    }
  });

  it('省略最大宽度时按面积自动估算且宽度不超布局限制', () => {
    const inputs: FrameInput[] = [
      { id: 'a', name: 'a', width: 64, height: 32 },
      { id: 'b', name: 'b', width: 16, height: 64 },
      { id: 'c', name: 'c', width: 32, height: 16 },
      { id: 'd', name: 'd', width: 16, height: 16 },
    ];
    const packed = packFramesCompact(inputs, { padding: 1 });
    const limit = packed.layout?.maxWidth ?? 0;
    expect(limit).toBeGreaterThan(0);
    assertPackingInvariants(packed, inputs, 1, limit);
    expect(packed.width).toBeLessThanOrEqual(limit);
    expect(packed.frames.map((frame) => frame.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('按模式分发并保持固定网格打包默认行为', () => {
    const inputs: FrameInput[] = [
      { id: 'a', name: 'a', width: 16, height: 8 },
      { id: 'b', name: 'b', width: 8, height: 16 },
      { id: 'c', name: 'c', width: 16, height: 16 },
    ];
    const grid = packFramesWithMode(inputs, { columns: 2, padding: 1 });
    expect(grid.mode).toBe('grid');
    expect(grid.layout).toEqual({ mode: 'grid', padding: 1, columns: 2 });
    expect(grid.frames).toHaveLength(3);
    expect(grid.cellWidth).toBe(16);
    expect(grid.cellHeight).toBe(16);

    const defaultMode = packFramesWithMode(inputs, { columns: 3 });
    expect(defaultMode.mode).toBe('grid');
    expect(defaultMode.layout?.columns).toBe(3);

    const compact = packFramesWithMode(inputs, {
      mode: 'compact',
      padding: 2,
      maxWidth: 80,
    });
    expect(compact.mode).toBe('compact');
    assertPackingInvariants(compact, inputs, 2, 80);
    expect(compact.layout?.mode).toBe('compact');
  });

  it('写入 compact 排布元数据且通过共享图集校验，可被解析恢复', () => {
    const packed = packFramesCompact(
      [
        { id: 'walk-0', name: 'walk-0', width: 16, height: 12 },
        { id: 'walk-1', name: 'walk-1', width: 24, height: 20 },
      ],
      { padding: 2, maxWidth: 64 },
    );
    const json = buildAtlasJson(
      packed.frames.map((frame) => ({
        name: frame.name,
        x: frame.x,
        y: frame.y,
        w: frame.width,
        h: frame.height,
      })),
      'hero.png',
      packed.width,
      packed.height,
      { walk: ['walk-0', 'walk-1'] },
      {
        animationSettings: { walk: { frameRate: 10, repeat: 0, yoyo: true } },
        packing: {
          mode: 'compact',
          padding: packed.padding,
          maxWidth: packed.layout?.maxWidth,
        },
      },
    );
    expect(json.meta.packing).toEqual({ mode: 'compact', padding: 2, maxWidth: 64 });
    expect(parseAtlasPackingMeta(json.meta)).toEqual({
      mode: 'compact',
      padding: 2,
      maxWidth: 64,
    });
    expect(validateAtlasDocument(json)).toEqual([]);

    expect(parseAtlasPackingMeta(null)).toBeNull();
    expect(parseAtlasPackingMeta({ packing: { mode: 'unknown' } })).toBeNull();
    expect(
      parseAtlasPackingMeta({ packing: { mode: 'compact', padding: -5, maxWidth: 'x' } }),
    ).toEqual({ mode: 'compact', padding: 0 });
  });
});
