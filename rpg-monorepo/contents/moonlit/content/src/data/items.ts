import type { ItemDef } from '@sylvie/types';

import itemsJson from './items.json';

/** 物品数据由 `items.json` 维护，数据表编辑器直接读写该文件 */
export const ITEMS = itemsJson as unknown as Record<string, ItemDef>;

export function getItem(id: string): ItemDef | undefined {
  return ITEMS[id];
}

export function equipmentSlotOf(item: ItemDef): 'weapon' | 'armor' | 'accessory' | null {
  if (item.kind === 'weapon' || item.kind === 'armor' || item.kind === 'accessory') {
    return item.kind;
  }
  return null;
}
