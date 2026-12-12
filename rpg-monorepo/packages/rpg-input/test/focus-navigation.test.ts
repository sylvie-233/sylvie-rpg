import { describe, expect, it } from 'vitest';

import { pickFocusTarget } from '../src/focus-navigation';
import type { FocusCandidate } from '../src/focus-navigation';

const grid: FocusCandidate<string>[] = Array.from({ length: 9 }, (_, index) => ({
  value: String(index),
  rect: {
    x: (index % 3) * 100,
    y: Math.floor(index / 3) * 50,
    width: 80,
    height: 30,
  },
}));

describe('方向键焦点导航', () => {
  it('按几何方向选择相邻元素', () => {
    expect(pickFocusTarget(grid, 4, 'down')).toBe(7);
    expect(pickFocusTarget(grid, 4, 'up')).toBe(1);
    expect(pickFocusTarget(grid, 3, 'right')).toBe(4);
    expect(pickFocusTarget(grid, 5, 'left')).toBe(4);
  });

  it('没有同方向候选时保持原位', () => {
    expect(pickFocusTarget(grid, 0, 'left')).toBe(-1);
    expect(pickFocusTarget(grid, 0, 'up')).toBe(-1);
    expect(pickFocusTarget(grid, 8, 'down')).toBe(-1);
  });

  it('当前没有焦点时选择第一个元素', () => {
    expect(pickFocusTarget(grid, -1, 'down')).toBe(0);
    expect(pickFocusTarget(grid, 99, 'right')).toBe(0);
  });

  it('优先选择与当前元素更对齐的候选', () => {
    const candidates: FocusCandidate<string>[] = [
      { value: 'origin', rect: { x: 100, y: 100, width: 40, height: 20 } },
      { value: 'offset', rect: { x: 260, y: 20, width: 40, height: 20 } },
      { value: 'aligned', rect: { x: 160, y: 100, width: 40, height: 20 } },
    ];
    expect(pickFocusTarget(candidates, 0, 'right')).toBe(2);
  });

  it('空列表返回 -1', () => {
    expect(pickFocusTarget([], 0, 'down')).toBe(-1);
  });
});
