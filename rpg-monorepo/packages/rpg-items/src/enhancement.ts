import type { EnhancementDef } from '@sylvie/types';

import type { CraftingContext, CraftingRequirement } from './crafting';

export type EnhancementFailure = 'source' | 'materials' | 'gold';

export interface EnhancementCheck {
  ok: boolean;
  failure?: EnhancementFailure;
  sourceOwned: number;
  missingMaterials: CraftingRequirement[];
  missingGold: number;
  /** 按当前源装备、材料与金币最多可升级次数 */
  maxTimes: number;
}

/** 检查装备升级：消耗 1 件源装备、材料与金币 */
export function checkEnhancement(
  def: EnhancementDef,
  context: CraftingContext,
): EnhancementCheck {
  const sourceOwned = context.freeCount
    ? context.freeCount(def.sourceItemId)
    : context.countItem(def.sourceItemId);
  const missingMaterials: CraftingRequirement[] = [];
  let limit = sourceOwned;
  for (const material of def.materials) {
    const owned = context.countItem(material.itemId);
    const required = Math.max(1, Math.round(material.count));
    if (owned < required) {
      missingMaterials.push({ itemId: material.itemId, required, owned });
    }
    limit = Math.min(limit, Math.floor(owned / required));
  }
  const goldCost = Math.max(0, def.gold ?? 0);
  const gold = context.getGold();
  if (goldCost > 0) {
    limit = Math.min(limit, Math.floor(gold / goldCost));
  }
  const missingGold = Math.max(0, goldCost - gold);
  const failure: EnhancementFailure | undefined =
    sourceOwned < 1
      ? 'source'
      : missingMaterials.length > 0
        ? 'materials'
        : missingGold > 0
          ? 'gold'
          : undefined;
  return {
    ok: failure === undefined,
    failure,
    sourceOwned,
    missingMaterials,
    missingGold,
    maxTimes: Math.max(0, limit),
  };
}

/** 执行装备升级；失败时不会产生任何扣减 */
export function applyEnhancement(
  def: EnhancementDef,
  context: CraftingContext,
): boolean {
  const check = checkEnhancement(def, context);
  if (!check.ok) {
    return false;
  }
  if (!context.removeItem(def.sourceItemId, 1)) {
    return false;
  }
  for (const material of def.materials) {
    if (!context.removeItem(material.itemId, Math.max(1, Math.round(material.count)))) {
      return false;
    }
  }
  const goldCost = Math.max(0, def.gold ?? 0);
  if (goldCost > 0 && !context.spendGold(goldCost)) {
    return false;
  }
  context.addItem(def.resultItemId, 1);
  return true;
}
