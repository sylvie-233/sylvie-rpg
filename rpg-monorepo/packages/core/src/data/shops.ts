import type { ShopDef } from '@sylvie/types';

export const SHOPS: Record<string, ShopDef> = {
  village_shop: {
    id: 'village_shop',
    name: '月见道具店',
    itemIds: [
      'herb',
      'potion',
      'ether',
      'antidote',
      'phoenix',
      'bomb',
      'cloth-robe',
      'leather-armor',
      'wooden-sword',
      'oak-staff',
    ],
  },
  blacksmith_shop: {
    id: 'blacksmith_shop',
    name: '铁匠铺',
    itemIds: [
      'iron-sword',
      'silver-sword',
      'knight-lance',
      'iron-armor',
      'knight-plate',
      'power-ring',
      'guard-ring',
      'speed-boots',
    ],
  },
};

export function getShop(id: string): ShopDef | undefined {
  return SHOPS[id];
}
