/**
 * 确定性伪随机数生成器（mulberry32）。
 * 同一 seed 与同一调用序列必然得到同一结果，便于战斗与测试复现。
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickIndex(rng: () => number, length: number): number {
  if (length <= 0) {
    return 0;
  }
  return Math.min(length - 1, Math.floor(rng() * length));
}

export function pickWeighted<T>(rng: () => number, items: T[], weightOf: (item: T) => number): T | null {
  if (items.length === 0) {
    return null;
  }
  const total = items.reduce((sum, item) => sum + Math.max(0, weightOf(item)), 0);
  if (total <= 0) {
    return items[0] ?? null;
  }
  let roll = rng() * total;
  for (const item of items) {
    roll -= Math.max(0, weightOf(item));
    if (roll <= 0) {
      return item;
    }
  }
  return items[items.length - 1] ?? null;
}
