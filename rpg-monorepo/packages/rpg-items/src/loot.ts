import type { DropDef } from '@sylvie/types';

/** 按概率逐个判定掉落，返回本次实际掉落的物品 id */
export function rollDrops(rng: () => number, drops: DropDef[] | undefined): string[] {
  if (!drops || drops.length === 0) {
    return [];
  }
  const result: string[] = [];
  for (const drop of drops) {
    if (rng() < drop.chance) {
      result.push(drop.itemId);
    }
  }
  return result;
}

export interface WeightedEntry<T> {
  value: T;
  weight: number;
}

/** 从权重表中选择一项，用于遭遇表、商店稀有度等 */
export function pickWeightedEntry<T>(
  rng: () => number,
  entries: WeightedEntry<T>[],
): T | null {
  const total = entries.reduce((sum, entry) => sum + Math.max(0, entry.weight), 0);
  if (entries.length === 0 || total <= 0) {
    return null;
  }
  let roll = rng() * total;
  for (const entry of entries) {
    roll -= Math.max(0, entry.weight);
    if (roll <= 0) {
      return entry.value;
    }
  }
  return entries[entries.length - 1]?.value ?? null;
}
