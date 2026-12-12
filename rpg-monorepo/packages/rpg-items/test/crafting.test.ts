import { describe, expect, it } from 'vitest';

import type { CraftingRecipeDef } from '@sylvie/types';

import { checkCrafting, craftRecipe, recipeUnlockHint } from '../src/crafting';
import type { CraftingContext } from '../src/crafting';

function createContext(initial: Record<string, number>, gold = 0): CraftingContext {
  const items = { ...initial };
  return {
    countItem: (itemId) => items[itemId] ?? 0,
    addItem: (itemId, count) => {
      items[itemId] = (items[itemId] ?? 0) + count;
      return true;
    },
    removeItem: (itemId, count) => {
      if ((items[itemId] ?? 0) < count) {
        return false;
      }
      items[itemId] = (items[itemId] ?? 0) - count;
      return true;
    },
    getGold: () => gold,
    spendGold: (amount) => {
      if (gold < amount) {
        return false;
      }
      gold -= amount;
      return true;
    },
    addGold: (amount) => {
      gold += amount;
    },
  };
}

const POTION: CraftingRecipeDef = {
  id: 'potion',
  name: '回复药',
  description: '',
  output: { itemId: 'potion', count: 1 },
  materials: [{ itemId: 'herb', count: 2 }],
  gold: 10,
};

describe('合成 / 锻造', () => {
  it('计算材料缺口与最大制作次数', () => {
    const context = createContext({ herb: 4 }, 15);
    expect(checkCrafting(POTION, context)).toMatchObject({
      ok: true,
      missingMaterials: [],
      missingGold: 0,
      maxCrafts: 1,
    });

    const missing = checkCrafting(POTION, createContext({ herb: 1 }, 5));
    expect(missing.ok).toBe(false);
    expect(missing.missingMaterials[0]).toEqual({
      itemId: 'herb',
      required: 2,
      owned: 1,
    });
    expect(missing.missingGold).toBe(5);
  });

  it('成功制作会扣除材料与金币并产出成品', () => {
    const context = createContext({ herb: 4 }, 20);
    const result = craftRecipe(POTION, context);
    expect(result.ok).toBe(true);
    expect(context.countItem('herb')).toBe(2);
    expect(context.countItem('potion')).toBe(1);
    expect(context.getGold()).toBe(10);
  });

  it('配方按旗帜与队长等级解锁', () => {
    const flagged: CraftingRecipeDef = {
      ...POTION,
      unlockFlag: 'flag_a',
      unlockHint: '剧情解锁',
    };
    expect(
      recipeUnlockHint(flagged, { hasFlag: () => false, leaderLevel: 10 }),
    ).toBe('剧情解锁');
    expect(
      recipeUnlockHint(flagged, { hasFlag: () => true, leaderLevel: 1 }),
    ).toBeNull();

    const leveled: CraftingRecipeDef = { ...POTION, unlockLevel: 4 };
    expect(
      recipeUnlockHint(leveled, { hasFlag: () => true, leaderLevel: 3 }),
    ).toBe('队长等级达到 Lv.4 后解锁');
    expect(
      recipeUnlockHint(leveled, { hasFlag: () => true, leaderLevel: 4 }),
    ).toBeNull();
  });

  it('材料/金币不足时不会产生副作用', () => {
    const context = createContext({ herb: 1 }, 20);
    const result = craftRecipe(POTION, context);
    expect(result.ok).toBe(false);
    expect(result.failure).toBe('materials');
    expect(context.countItem('herb')).toBe(1);
    expect(context.getGold()).toBe(20);

    const poor = createContext({ herb: 10 }, 9);
    const poorResult = craftRecipe(POTION, poor);
    expect(poorResult.failure).toBe('gold');
    expect(poor.countItem('herb')).toBe(10);
    expect(poor.getGold()).toBe(9);
  });
});
