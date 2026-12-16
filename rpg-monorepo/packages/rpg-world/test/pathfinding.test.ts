import { describe, expect, it } from 'vitest';

import {
  findGridPath,
  findRandomWalkableNear,
  gridLine,
  hasLineOfSight,
} from '../src/pathfinding';

function makeGrid(width: number, height: number, walls: Array<[number, number]>) {
  const blockedSet = new Set(walls.map(([x, y]) => `${x},${y}`));
  return {
    blocked: (x: number, y: number) =>
      x < 0 || y < 0 || x >= width || y >= height || blockedSet.has(`${x},${y}`),
  };
}

describe('findGridPath', () => {
  it('四方向绕障并返回不含起点的最短路径', () => {
    const { blocked } = makeGrid(5, 5, [[1, 0], [1, 1], [1, 2], [1, 3]]);
    const path = findGridPath(5, 5, { x: 0, y: 0 }, { x: 2, y: 0 }, { blocked });
    expect(path).not.toBeNull();
    expect(path?.[0]).not.toEqual({ x: 0, y: 0 });
    expect(path?.[path.length - 1]).toEqual({ x: 2, y: 0 });
    expect(path?.length).toBe(10);
    for (const step of path ?? []) {
      expect(blocked(step.x, step.y)).toBe(false);
    }
  });

  it('起点等于终点返回空数组，越界或目标阻挡返回 null', () => {
    expect(findGridPath(4, 4, { x: 1, y: 1 }, { x: 1, y: 1 })).toEqual([]);
    expect(findGridPath(4, 4, { x: 0, y: 0 }, { x: 4, y: 0 })).toBeNull();
    expect(
      findGridPath(4, 4, { x: 0, y: 0 }, { x: 2, y: 2 }, { blocked: (x, y) => x === 2 && y === 2 }),
    ).toBeNull();
  });

  it('不可达时返回 null，maxNodes 可限制搜索规模', () => {
    const { blocked } = makeGrid(5, 5, [[1, 0], [1, 1], [1, 2], [1, 3], [1, 4]]);
    expect(findGridPath(5, 5, { x: 0, y: 0 }, { x: 4, y: 4 }, { blocked })).toBeNull();
    const path = findGridPath(10, 10, { x: 0, y: 0 }, { x: 9, y: 9 }, { maxNodes: 1 });
    expect(path).toBeNull();
  });

  it('支持对角移动且禁止穿墙角，结果确定', () => {
    const pathA = findGridPath(6, 6, { x: 0, y: 0 }, { x: 3, y: 3 }, { allowDiagonal: true });
    const pathB = findGridPath(6, 6, { x: 0, y: 0 }, { x: 3, y: 3 }, { allowDiagonal: true });
    expect(pathA).toEqual(pathB);
    expect(pathA).toHaveLength(3);
    const cornerBlocked = (x: number, y: number) => x === 1 && y === 0;
    const around = findGridPath(
      3,
      3,
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { allowDiagonal: true, blocked: cornerBlocked },
    );
    expect(around).not.toBeNull();
    expect(around?.[0]).not.toEqual({ x: 1, y: 1 });
  });
});

describe('gridLine / hasLineOfSight / random walkable', () => {
  it('视线检测检测直线上的阻挡格', () => {
    expect(gridLine({ x: 0, y: 0 }, { x: 3, y: 0 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);
    expect(
      hasLineOfSight(5, 5, { x: 0, y: 0 }, { x: 4, y: 0 }, { blocked: (x, y) => x === 2 && y === 0 }),
    ).toBe(false);
    expect(
      hasLineOfSight(5, 5, { x: 0, y: 0 }, { x: 4, y: 0 }, { blocked: (x, y) => x === 0 && y === 0 }),
    ).toBe(true);
    expect(hasLineOfSight(5, 5, { x: 0, y: 0 }, { x: 6, y: 0 })).toBe(false);
  });

  it('在半径内按确定性顺序选取可行走目标', () => {
    const targetA = findRandomWalkableNear(5, 5, { x: 2, y: 2 }, 2, () => 0.5);
    const targetB = findRandomWalkableNear(5, 5, { x: 2, y: 2 }, 2, () => 0.5);
    expect(targetA).toEqual(targetB);
    expect(targetA).not.toBeNull();
    const dist = Math.abs(targetA!.x - 2) + Math.abs(targetA!.y - 2);
    expect(dist).toBeGreaterThan(0);
    expect(dist).toBeLessThanOrEqual(2);
    expect(findRandomWalkableNear(3, 3, { x: 1, y: 1 }, 5, () => 0, { blocked: () => true })).toBeNull();
  });
});
