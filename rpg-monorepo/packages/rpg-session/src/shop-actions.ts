import type { GameState, RpgContentPack } from '@sylvie/types';
import {
  findShopEntry,
  resolveShopStock,
  shopBuyPrice,
  shopSellPrice,
  shopStockKey,
  shopStockOf,
  takeShopStock,
} from '@sylvie/rpg-items';

import { addItem, countItem, freeCount, removeItem } from './adapters/inventory';

export type SessionNotify = (
  text: string,
  tone?: 'info' | 'success' | 'warning',
) => void;

export interface ShopActionInput {
  content: RpgContentPack;
  state: GameState;
  shopId: string;
  notify: SessionNotify;
}

/** 初始化/刷新商店库存，返回当前库存状态 */
export function ensureShopStock(
  content: RpgContentPack,
  state: GameState,
  shopId: string,
) {
  const shop = content.shops[shopId];
  if (!shop) {
    return undefined;
  }
  const stocks = state.shopStocks ?? (state.shopStocks = {});
  const key = shopStockKey(shop);
  const stock = resolveShopStock(shop, stocks[key], state.time.day);
  stocks[key] = stock;
  return stock;
}

export function buyFromShop(
  input: ShopActionInput & { itemId: string; count: number },
): boolean {
  const { content, state, shopId, itemId, notify } = input;
  const shop = content.shops[shopId];
  const item = content.items[itemId];
  if (!shop || !item) {
    return false;
  }
  const entry = findShopEntry(shop, itemId);
  if (!entry) {
    return false;
  }
  const amount = Math.max(1, Math.min(99, Math.floor(input.count)));
  const stock = ensureShopStock(content, state, shopId);
  const available = shopStockOf(shop, stock, itemId);
  if (available !== null && amount > available) {
    notify(`「${item.name}」库存不足。`, 'warning');
    return false;
  }
  const total = shopBuyPrice(shop, item, entry) * amount;
  if (shop.currencyItemId) {
    const currency = content.items[shop.currencyItemId];
    if (!currency) {
      return false;
    }
    if (countItem(state, currency.id) < total) {
      notify(`「${currency.name}」不足。`, 'warning');
      return false;
    }
    removeItem(state, currency.id, total);
  } else {
    if (state.gold < total) {
      notify('金币不足。', 'warning');
      return false;
    }
    state.gold -= total;
  }
  addItem(state, content, itemId, amount);
  const nextStock = takeShopStock(shop, stock, itemId, amount);
  if (nextStock && state.shopStocks) {
    state.shopStocks[shopStockKey(shop)] = nextStock;
  }
  notify(`购买了「${item.name}」×${amount}。`, 'success');
  return true;
}

export function sellToShop(
  input: ShopActionInput & { itemId: string; count: number },
): boolean {
  const { content, state, shopId, itemId, notify } = input;
  const shop = content.shops[shopId];
  const item = content.items[itemId];
  if (!shop || !item || item.sellable === false || item.price <= 0) {
    notify('该物品无法出售。', 'warning');
    return false;
  }
  const amount = Math.max(1, Math.min(99, Math.floor(input.count)));
  if (freeCount(state, itemId) < amount) {
    notify('没有可出售的数量（装备中的物品不可出售）。', 'warning');
    return false;
  }
  if (!removeItem(state, itemId, amount)) {
    return false;
  }
  const income = shopSellPrice(shop, item) * amount;
  state.gold += income;
  notify(`出售了「${item.name}」×${amount}，获得 ${income} 金币。`, 'success');
  return true;
}
