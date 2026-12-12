import type { CraftingRecipeDef } from '@sylvie/types';

/** 合成逻辑的宿主注入点，便于复用背包/货币实现。 */
export interface CraftingContext {
  countItem(itemId: string): number;
  /** 可选：排除已装备物品的可用数量；强化源装备时应提供 */
  freeCount?(itemId: string): number;
  addItem(itemId: string, count: number): boolean;
  removeItem(itemId: string, count: number): boolean;
  getGold(): number;
  spendGold(amount: number): boolean;
  addGold(amount: number): void;
}

export interface CraftingRequirement {
  itemId: string;
  required: number;
  owned: number;
}

export interface CraftingCheck {
  ok: boolean;
  missingMaterials: CraftingRequirement[];
  missingGold: number;
  /** 按当前材料与金币最多可制作次数 */
  maxCrafts: number;
}

export type CraftingFailure = 'materials' | 'gold' | 'output';

export interface CraftingResult {
  ok: boolean;
  failure?: CraftingFailure;
  check: CraftingCheck;
}

export interface RecipeUnlockContext {
  hasFlag(flag: string): boolean;
  leaderLevel: number;
}

/** 返回未解锁原因；已解锁返回 null */
export function recipeUnlockHint(
  recipe: CraftingRecipeDef,
  context: RecipeUnlockContext,
): string | null {
  if (recipe.unlockFlag && !context.hasFlag(recipe.unlockFlag)) {
    return recipe.unlockHint ?? '完成对应剧情后解锁';
  }
  if (recipe.unlockLevel !== undefined && context.leaderLevel < recipe.unlockLevel) {
    return recipe.unlockHint ?? `队长等级达到 Lv.${recipe.unlockLevel} 后解锁`;
  }
  return null;
}

export function checkCrafting(
  recipe: CraftingRecipeDef,
  context: CraftingContext,
): CraftingCheck {
  const missingMaterials: CraftingRequirement[] = [];
  let materialLimit = 99;
  for (const material of recipe.materials) {
    const owned = context.countItem(material.itemId);
    const required = Math.max(1, Math.round(material.count));
    if (owned < required) {
      missingMaterials.push({
        itemId: material.itemId,
        required,
        owned,
      });
    }
    materialLimit = Math.min(materialLimit, Math.floor(owned / required));
  }

  const goldCost = Math.max(0, recipe.gold ?? 0);
  const gold = context.getGold();
  const goldLimit = goldCost > 0 ? Math.floor(gold / goldCost) : materialLimit;
  const maxCrafts = Math.max(0, Math.min(materialLimit, goldLimit));

  return {
    ok: missingMaterials.length === 0 && gold >= goldCost,
    missingMaterials,
    missingGold: Math.max(0, goldCost - gold),
    maxCrafts,
  };
}

/**
 * 制作一次配方。先校验再扣除材料/金币，最后产出。
 * 材料/金币不足时不产生任何副作用。
 */
export function craftRecipe(
  recipe: CraftingRecipeDef,
  context: CraftingContext,
): CraftingResult {
  const check = checkCrafting(recipe, context);
  if (!check.ok) {
    if (check.missingMaterials.length > 0) {
      return { ok: false, failure: 'materials', check };
    }
    return { ok: false, failure: 'gold', check };
  }

  const goldCost = Math.max(0, recipe.gold ?? 0);
  if (goldCost > 0 && !context.spendGold(goldCost)) {
    return { ok: false, failure: 'gold', check };
  }

  const removed: { itemId: string; count: number }[] = [];
  for (const material of recipe.materials) {
    const count = Math.max(1, Math.round(material.count));
    if (!context.removeItem(material.itemId, count)) {
      for (const entry of removed) {
        context.addItem(entry.itemId, entry.count);
      }
      if (goldCost > 0) {
        context.addGold(goldCost);
      }
      return { ok: false, failure: 'materials', check };
    }
    removed.push({ itemId: material.itemId, count });
  }

  if (!context.addItem(recipe.output.itemId, Math.max(1, Math.round(recipe.output.count)))) {
    for (const entry of removed) {
      context.addItem(entry.itemId, entry.count);
    }
    if (goldCost > 0) {
      context.addGold(goldCost);
    }
    return { ok: false, failure: 'output', check };
  }

  return { ok: true, check };
}
