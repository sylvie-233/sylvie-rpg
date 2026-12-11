import type { ShopDef } from '@sylvie/types';

export const SHOPS: Record<string, ShopDef> = {
  village_shop: {
    id: 'village_shop',
    name: '月见道具店',
    restock: 'daily',
    items: [
      { itemId: 'herb', stock: 20 },
      { itemId: 'potion', stock: 10 },
      { itemId: 'ether', stock: 8 },
      { itemId: 'antidote', stock: 10 },
      { itemId: 'phoenix', stock: 3 },
      { itemId: 'bomb', stock: 5 },
      { itemId: 'cloth-robe', stock: 5 },
      { itemId: 'leather-armor', stock: 5 },
      { itemId: 'wooden-sword', stock: 5 },
      { itemId: 'oak-staff', stock: 5 },
    ],
  },
  blacksmith_shop: {
    id: 'blacksmith_shop',
    name: '铁匠铺',
    // 铁匠铺装备更贵，但出售价格与其它商店一致
    buyMultiplier: 1.1,
    sellMultiplier: 0.5,
    items: [
      { itemId: 'iron-sword', stock: 5 },
      { itemId: 'silver-sword', stock: 3 },
      { itemId: 'knight-lance', stock: 3 },
      { itemId: 'iron-armor', stock: 5 },
      { itemId: 'knight-plate', stock: 3 },
      { itemId: 'power-ring' },
      { itemId: 'guard-ring' },
      { itemId: 'speed-boots' },
    ],
  },
};

export function getShop(id: string): ShopDef | undefined {
  return SHOPS[id];
}
