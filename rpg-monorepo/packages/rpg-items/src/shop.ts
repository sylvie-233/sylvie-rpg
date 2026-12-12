import type { ItemDef, ShopDef, ShopEntry, ShopStockState } from '@sylvie/types';

/** 兼容旧版 itemIds 与新版 items */
/** 库存键：配置 stockGroup 时跨商店共享库存 */
export function shopStockKey(shop: ShopDef): string {
  return shop.stockGroup?.trim() || shop.id;
}

export function shopEntries(shop: ShopDef): ShopEntry[] {
  if (shop.items && shop.items.length > 0) {
    return shop.items;
  }
  return (shop.itemIds ?? []).map((itemId) => ({ itemId }));
}

export function findShopEntry(shop: ShopDef, itemId: string): ShopEntry | undefined {
  return shopEntries(shop).find((entry) => entry.itemId === itemId);
}

export function shopBuyPrice(shop: ShopDef, item: ItemDef, entry?: ShopEntry): number {
  const base = entry?.price ?? item.price;
  return Math.max(1, Math.round(base * (shop.buyMultiplier ?? 1)));
}

export function shopSellPrice(shop: ShopDef, item: ItemDef): number {
  return Math.max(1, Math.floor(item.price * (shop.sellMultiplier ?? 0.5)));
}

/**
 * 初始化/刷新库存。
 * daily 商店在跨天后恢复配置库存；never 商店只在首次创建时初始化。
 */
export function resolveShopStock(
  shop: ShopDef,
  current: ShopStockState | undefined,
  day: number,
): ShopStockState {
  const today = Math.max(1, Math.floor(day));
  if (current && !(shop.restock === 'daily' && current.day !== today)) {
    return current;
  }
  const remaining: Record<string, number> = {};
  for (const entry of shopEntries(shop)) {
    if (entry.stock !== undefined) {
      remaining[entry.itemId] = Math.max(0, Math.floor(entry.stock));
    }
  }
  return { day: today, remaining };
}

/** 返回剩余库存；null 表示该商品不限购 */
export function shopStockOf(
  shop: ShopDef,
  stock: ShopStockState | undefined,
  itemId: string,
): number | null {
  const entry = findShopEntry(shop, itemId);
  if (!entry || entry.stock === undefined) {
    return null;
  }
  return stock?.remaining[itemId] ?? Math.max(0, Math.floor(entry.stock));
}

/** 扣减库存并返回新状态；不限购商品原样返回 */
export function takeShopStock(
  shop: ShopDef,
  stock: ShopStockState | undefined,
  itemId: string,
  count: number,
): ShopStockState | undefined {
  const available = shopStockOf(shop, stock, itemId);
  if (available === null || !stock) {
    return stock;
  }
  const amount = Math.max(0, Math.floor(count));
  return {
    ...stock,
    remaining: {
      ...stock.remaining,
      [itemId]: Math.max(0, available - amount),
    },
  };
}
