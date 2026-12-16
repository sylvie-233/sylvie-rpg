/**
 * 网格世界寻路与视线工具（纯函数，不依赖 Phaser / DOM）。
 * 供 NPC 巡逻/游荡、明雷敌人追击/返回、任务路线引导与地图编辑器复用。
 */

export interface GridPoint {
  x: number;
  y: number;
}

export interface GridPathOptions {
  /** 是否允许对角移动（默认 false，四方向网格） */
  allowDiagonal?: boolean;
  /** 阻挡判定：返回 true 表示不可通行。起点不参与判定。 */
  blocked?: (x: number, y: number) => boolean;
  /** A* 最大扩展节点数保护，默认 width * height */
  maxNodes?: number;
}

export interface GridLineOptions {
  /** 阻挡判定；起点不参与判定 */
  blocked?: (x: number, y: number) => boolean;
}

function inBounds(width: number, height: number, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

export function gridKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function gridManhattan(a: GridPoint, b: GridPoint): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function gridChebyshev(a: GridPoint, b: GridPoint): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function gridDistance(a: GridPoint, b: GridPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

interface OpenNode {
  x: number;
  y: number;
  g: number;
  f: number;
  h: number;
  order: number;
}

class MinHeap {
  private readonly items: OpenNode[] = [];

  get size(): number {
    return this.items.length;
  }

  push(node: OpenNode): void {
    const items = this.items;
    items.push(node);
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.less(items[index]!, items[parent]!)) {
        this.swap(index, parent);
        index = parent;
      } else {
        break;
      }
    }
  }

  pop(): OpenNode | undefined {
    const items = this.items;
    if (items.length === 0) return undefined;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < items.length && this.less(items[left]!, items[smallest]!)) {
          smallest = left;
        }
        if (right < items.length && this.less(items[right]!, items[smallest]!)) {
          smallest = right;
        }
        if (smallest === index) break;
        this.swap(index, smallest);
        index = smallest;
      }
    }
    return top;
  }

  private less(a: OpenNode, b: OpenNode): boolean {
    if (a.f !== b.f) return a.f < b.f;
    if (a.h !== b.h) return a.h < b.h;
    return a.order < b.order;
  }

  private swap(a: number, b: number): void {
    const items = this.items;
    const temp = items[a]!;
    items[a] = items[b]!;
    items[b] = temp;
  }
}

const DIRS_4: ReadonlyArray<GridPoint> = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

const DIRS_8: ReadonlyArray<GridPoint> = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 },
];

/**
 * A* 网格寻路：默认四方向，确定性顺序与平局打破。
 * 返回不包含起点、包含终点的路径；起点等于终点返回 []；不可达返回 null。
 */
export function findGridPath(
  width: number,
  height: number,
  start: GridPoint,
  goal: GridPoint,
  options: GridPathOptions = {},
): GridPoint[] | null {
  if (
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !inBounds(width, height, start.x, start.y) ||
    !inBounds(width, height, goal.x, goal.y)
  ) {
    return null;
  }
  const sx = Math.trunc(start.x);
  const sy = Math.trunc(start.y);
  const gx = Math.trunc(goal.x);
  const gy = Math.trunc(goal.y);
  if (sx === gx && sy === gy) return [];
  const blocked = options.blocked;
  if (blocked?.(gx, gy)) return null;

  const diagonal = options.allowDiagonal === true;
  const dirs = diagonal ? DIRS_8 : DIRS_4;
  const heuristic = (x: number, y: number): number => {
    const dx = Math.abs(x - gx);
    const dy = Math.abs(y - gy);
    return diagonal
      ? Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)
      : dx + dy;
  };
  const totalCells = width * height;
  const maxNodes =
    options.maxNodes !== undefined && Number.isFinite(options.maxNodes)
      ? Math.max(1, Math.floor(options.maxNodes))
      : totalCells;
  const indexOf = (x: number, y: number): number => y * width + x;
  const gScore = new Float64Array(totalCells);
  gScore.fill(Number.POSITIVE_INFINITY);
  const parent = new Int32Array(totalCells);
  parent.fill(-1);
  const closed = new Uint8Array(totalCells);
  const open = new MinHeap();
  let order = 0;
  const startIndex = indexOf(sx, sy);
  gScore[startIndex] = 0;
  open.push({ x: sx, y: sy, g: 0, f: heuristic(sx, sy), h: heuristic(sx, sy), order: order++ });
  let expanded = 0;

  while (open.size > 0) {
    const current = open.pop()!;
    const currentIndex = indexOf(current.x, current.y);
    if (closed[currentIndex]) continue;
    closed[currentIndex] = 1;
    expanded += 1;
    if (expanded > maxNodes) return null;
    if (current.x === gx && current.y === gy) {
      const reversed: GridPoint[] = [];
      let cursor = currentIndex;
      while (cursor !== startIndex && cursor >= 0) {
        reversed.push({ x: cursor % width, y: Math.floor(cursor / width) });
        cursor = parent[cursor] ?? -1;
      }
      reversed.reverse();
      return reversed;
    }
    for (const dir of dirs) {
      const nx = current.x + dir.x;
      const ny = current.y + dir.y;
      if (!inBounds(width, height, nx, ny)) continue;
      if (blocked?.(nx, ny)) continue;
      if (dir.x !== 0 && dir.y !== 0) {
        // 禁止从两个阻挡格之间斜向穿墙角
        if (blocked?.(current.x + dir.x, current.y) || blocked?.(current.x, current.y + dir.y)) {
          continue;
        }
      }
      const nextIndex = indexOf(nx, ny);
      if (closed[nextIndex]) continue;
      const stepCost = dir.x !== 0 && dir.y !== 0 ? Math.SQRT2 : 1;
      const tentative = current.g + stepCost;
      if (tentative + 1e-9 >= gScore[nextIndex]!) continue;
      gScore[nextIndex] = tentative;
      parent[nextIndex] = currentIndex;
      const h = heuristic(nx, ny);
      open.push({ x: nx, y: ny, g: tentative, f: tentative + h, h, order: order++ });
    }
  }
  return null;
}

/** 返回布雷森汉姆直线经过的格子（包含起终点；重复格去重） */
export function gridLine(from: GridPoint, to: GridPoint): GridPoint[] {
  const x0 = Math.round(from.x);
  const y0 = Math.round(from.y);
  const x1 = Math.round(to.x);
  const y1 = Math.round(to.y);
  const points: GridPoint[] = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  for (let guard = 0; guard <= dx + dy + 2; guard += 1) {
    points.push({ x, y });
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  return points;
}

/** 视线检测：起点与终点之间的直线不经过阻挡格（起点自身不算阻挡） */
export function hasLineOfSight(
  width: number,
  height: number,
  from: GridPoint,
  to: GridPoint,
  options: GridLineOptions = {},
): boolean {
  if (!inBounds(width, height, from.x, from.y) || !inBounds(width, height, to.x, to.y)) {
    return false;
  }
  const cells = gridLine(from, to);
  for (let index = 1; index < cells.length; index += 1) {
    const cell = cells[index]!;
    if (options.blocked?.(cell.x, cell.y)) {
      return false;
    }
  }
  return true;
}

/** 从 origin 出发在半径内查找一个可行走候选格；用于 NPC 随机游荡 */
export function findRandomWalkableNear(
  width: number,
  height: number,
  origin: GridPoint,
  radius: number,
  random: () => number,
  options: GridPathOptions = {},
): GridPoint | null {
  const maxRadius = Math.max(0, Math.floor(radius));
  if (maxRadius <= 0) return null;
  const candidates: GridPoint[] = [];
  for (let y = origin.y - maxRadius; y <= origin.y + maxRadius; y += 1) {
    for (let x = origin.x - maxRadius; x <= origin.x + maxRadius; x += 1) {
      if (!inBounds(width, height, x, y)) continue;
      const dist = Math.abs(x - origin.x) + Math.abs(y - origin.y);
      if (dist <= 0 || dist > maxRadius) continue;
      if (options.blocked?.(x, y)) continue;
      candidates.push({ x, y });
    }
  }
  if (candidates.length === 0) return null;
  // 不依赖 Map 键顺序：先按固定顺序排序，再用随机源选择，保证跨平台确定性
  candidates.sort((a, b) => a.y - b.y || a.x - b.x);
  const picked = Math.min(
    candidates.length - 1,
    Math.max(0, Math.floor(random() * candidates.length)),
  );
  return candidates[picked] ?? null;
}
