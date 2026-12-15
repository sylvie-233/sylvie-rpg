import type { CraftingRecipeDef } from '@sylvie/types';

import recipesJson from './recipes.json';

/** 配方数据由 `recipes.json` 维护，数据表编辑器直接读写该文件 */
export const RECIPES = recipesJson as unknown as Record<string, CraftingRecipeDef>;
