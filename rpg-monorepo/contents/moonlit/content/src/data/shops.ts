import type { ShopDef } from '@sylvie/types';

import shopsJson from './shops.json';

/** 商店数据由 `shops.json` 维护，数据表编辑器直接读写该文件 */
export const SHOPS = shopsJson as unknown as Record<string, ShopDef>;

export function getShop(id: string): ShopDef | undefined {
  return SHOPS[id];
}
