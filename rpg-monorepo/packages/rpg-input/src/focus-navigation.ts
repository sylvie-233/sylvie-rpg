export type FocusDirection = 'up' | 'down' | 'left' | 'right';

export interface FocusRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FocusCandidate<T> {
  value: T;
  rect: FocusRect;
}

function center(rect: FocusRect): { x: number; y: number } {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/**
 * 根据元素矩形选择方向键焦点目标。
 * 优先选择主方向上距离最近、且与当前元素对齐度最高的候选。
 */
export function pickFocusTarget<T>(
  candidates: FocusCandidate<T>[],
  currentIndex: number,
  direction: FocusDirection,
): number {
  if (candidates.length === 0) {
    return -1;
  }
  if (currentIndex < 0 || currentIndex >= candidates.length) {
    return 0;
  }
  const current = candidates[currentIndex];
  if (!current) {
    return 0;
  }
  const origin = center(current.rect);
  let bestIndex = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let index = 0; index < candidates.length; index += 1) {
    if (index === currentIndex) {
      continue;
    }
    const candidate = candidates[index];
    if (!candidate) {
      continue;
    }
    const point = center(candidate.rect);
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    let primary = 0;
    let secondary = 0;
    if (direction === 'left') {
      if (dx >= 0) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'right') {
      if (dx <= 0) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'up') {
      if (dy >= 0) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    } else {
      if (dy <= 0) continue;
      primary = dy;
      secondary = Math.abs(dx);
    }
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return bestIndex;
}
