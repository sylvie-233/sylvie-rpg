import { describe, expect, it } from 'vitest';

import type { EnhancementDef } from '@sylvie/types';

import { applyEnhancement, checkEnhancement } from '../src/enhancement';
import type { CraftingContext } from '../src/crafting';

function createContext(
  items: Record<string, number>,
  gold: number,
): { context: CraftingContext; items: Record<string, number>; gold: () => number } {
  const counts = { ...items };
  let coins = gold;
  return {
    items: counts,
    gold: () => coins,
    context: {
      countItem: (itemId) => counts[itemId] ?? 0,
      addItem: (itemId, count) => {
        counts[itemId] = (counts[itemId] ?? 0) + count;
        return true;
      },
      removeItem: (itemId, count) => {
        if ((counts[itemId] ?? 0) < count) {
          return false;
        }
        counts[itemId] = (counts[itemId] ?? 0) - count;
        return true;
      },
      getGold: () => coins,
      spendGold: (amount) => {
        if (coins < amount) {
          return false;
        }
        coins -= amount;
        return true;
      },
      addGold: (amount) => {
        coins += amount;
      },
    },
  };
}

const def: EnhancementDef = {
  id: 'iron',
  name: '铁剑锻造',
  description: '',
  sourceItemId: 'wooden-sword',
  resultItemId: 'iron-sword',
  materials: [{ itemId: 'iron-ore', count: 2 }],
  gold: 50,
};

describe('装备强化', () => {
  it('检查源装备、材料与金币', () => {
    const empty = createContext({}, 0);
    expect(checkEnhancement(def, empty.context)).toMatchObject({
      ok: false,
      failure: 'source',
      maxTimes: 0,
    });

    const noMaterial = createContext({ 'wooden-sword': 1 }, 100);
    expect(checkEnhancement(def, noMaterial.context).failure).toBe('materials');

    const noGold = createContext({ 'wooden-sword': 1, 'iron-ore': 2 }, 10);
    expect(checkEnhancement(def, noGold.context).failure).toBe('gold');
  });

  it('按最少资源计算可强化次数', () => {
    const state = createContext({ 'wooden-sword': 3, 'iron-ore': 4 }, 120);
    expect(checkEnhancement(def, state.context)).toMatchObject({
      ok: true,
      maxTimes: 2,
    });
  });

  it('强化成功时扣装备/材料/金币并产出结果', () => {
    const state = createContext({ 'wooden-sword': 1, 'iron-ore': 3 }, 100);
    expect(applyEnhancement(def, state.context)).toBe(true);
    expect(state.items['wooden-sword']).toBe(0);
    expect(state.items['iron-ore']).toBe(1);
    expect(state.items['iron-sword']).toBe(1);
    expect(state.gold()).toBe(50);
  });

  it('条件不足时强化失败且不产生副作用', () => {
    const state = createContext({ 'wooden-sword': 1, 'iron-ore': 1 }, 100);
    expect(applyEnhancement(def, state.context)).toBe(false);
    expect(state.items['wooden-sword']).toBe(1);
    expect(state.items['iron-ore']).toBe(1);
    expect(state.gold()).toBe(100);
  });
});
