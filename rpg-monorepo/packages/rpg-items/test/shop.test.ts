import { describe, expect, it } from 'vitest';

import type { ItemDef, ShopDef } from '@sylvie/types';

import {
  findShopEntry,
  resolveShopStock,
  shopBuyPrice,
  shopEntries,
  shopSellPrice,
  shopStockKey,
  shopStockOf,
  takeShopStock,
} from '../src/shop';

const POTION: ItemDef = {
  id: 'potion',
  name: '回复药',
  description: '',
  kind: 'consumable',
  icon: 'potion',
  price: 60,
};

const SWORD: ItemDef = {
  id: 'sword',
  name: '铁剑',
  description: '',
  kind: 'weapon',
  icon: 'iron-sword',
  price: 200,
};

describe('商店库存键', () => {
  it('优先使用共享库存组，缺省回退商店 id', () => {
    expect(shopStockKey({ id: 'a', name: 'A', stockGroup: 'market' })).toBe('market');
    expect(shopStockKey({ id: 'a', name: 'A' })).toBe('a');
    expect(shopStockKey({ id: 'a', name: 'A', stockGroup: '  ' })).toBe('a');
  });
});

describe('商店商品与价格', () => {
  it('兼容旧 itemIds 并优先使用 items', () => {
    const legacy: ShopDef = { id: 'a', name: 'A', itemIds: ['potion'] };
    expect(shopEntries(legacy)).toEqual([{ itemId: 'potion' }]);
    expect(findShopEntry(legacy, 'potion')).toEqual({ itemId: 'potion' });

    const modern: ShopDef = {
      id: 'b',
      name: 'B',
      itemIds: ['sword'],
      items: [{ itemId: 'potion', price: 50 }],
    };
    expect(shopEntries(modern)).toEqual([{ itemId: 'potion', price: 50 }]);
    expect(findShopEntry(modern, 'sword')).toBeUndefined();
  });

  it('购买价支持单项覆盖与商店倍率', () => {
    const shop: ShopDef = { id: 'a', name: 'A', buyMultiplier: 1.1 };
    expect(shopBuyPrice(shop, POTION)).toBe(66);
    expect(shopBuyPrice(shop, POTION, { itemId: 'potion', price: 100 })).toBe(110);
    expect(shopBuyPrice({ ...shop, buyMultiplier: 0.5 }, POTION)).toBe(30);
  });

  it('出售价默认半价并支持倍率', () => {
    expect(shopSellPrice({ id: 'a', name: 'A' }, SWORD)).toBe(100);
    expect(shopSellPrice({ id: 'a', name: 'A', sellMultiplier: 0.25 }, SWORD)).toBe(50);
    expect(shopSellPrice({ id: 'a', name: 'A' }, POTION)).toBe(30);
  });
});

describe('商店库存与补货', () => {
  const shop: ShopDef = {
    id: 'shop',
    name: '道具店',
    restock: 'daily',
    items: [
      { itemId: 'potion', stock: 10 },
      { itemId: 'sword' },
    ],
  };

  it('初始化库存并只记录限购商品', () => {
    const stock = resolveShopStock(shop, undefined, 2);
    expect(stock).toEqual({ day: 2, remaining: { potion: 10 } });
    expect(shopStockOf(shop, stock, 'potion')).toBe(10);
    expect(shopStockOf(shop, stock, 'sword')).toBeNull();
  });

  it('扣减库存且不会低于 0', () => {
    const stock = resolveShopStock(shop, undefined, 1);
    const after = takeShopStock(shop, stock, 'potion', 4);
    expect(shopStockOf(shop, after, 'potion')).toBe(6);
    const empty = takeShopStock(shop, after, 'potion', 99);
    expect(shopStockOf(shop, empty, 'potion')).toBe(0);
  });

  it('每日商店跨天补货，非每日商店保持剩余数量', () => {
    const dayOne = resolveShopStock(shop, undefined, 1);
    const dayTwo = resolveShopStock(shop, dayOne, 2);
    expect(dayTwo.remaining.potion).toBe(10);

    const fixed: ShopDef = { ...shop, restock: 'never' };
    const fixedDayOne = resolveShopStock(fixed, undefined, 1);
    const spent = takeShopStock(fixed, fixedDayOne, 'potion', 7);
    const fixedDayTwo = resolveShopStock(fixed, spent, 2);
    expect(fixedDayTwo.remaining.potion).toBe(3);
  });

  it('不限购商品不产生库存记录', () => {
    const stock = resolveShopStock(shop, undefined, 1);
    expect(takeShopStock(shop, stock, 'sword', 5)).toBe(stock);
    expect(stock.remaining.sword).toBeUndefined();
  });
});
