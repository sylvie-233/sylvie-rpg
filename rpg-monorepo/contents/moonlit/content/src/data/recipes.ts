import type { CraftingRecipeDef } from '@sylvie/types';

export const RECIPES: Record<string, CraftingRecipeDef> = {
  potion: {
    id: 'potion',
    name: '回复药',
    description: '将两份药草熬煮成回复药。',
    category: '药剂',
    output: { itemId: 'potion', count: 1 },
    materials: [{ itemId: 'herb', count: 2 }],
    gold: 10,
  },
  antidote: {
    id: 'antidote',
    name: '解毒草',
    description: '用药草和月见草调制的解毒药。',
    category: '药剂',
    output: { itemId: 'antidote', count: 1 },
    materials: [
      { itemId: 'herb', count: 1 },
      { itemId: 'forest-herb', count: 1 },
    ],
    gold: 8,
    unlockLevel: 2,
    unlockHint: '队长达到 Lv.2 后解锁',
  },
  ether: {
    id: 'ether',
    name: '魔力药',
    description: '以晶石碎片为引，提炼恢复 MP 的魔力药。',
    category: '药剂',
    output: { itemId: 'ether', count: 1 },
    materials: [
      { itemId: 'herb', count: 2 },
      { itemId: 'crystal-shard', count: 1 },
    ],
    gold: 25,
    unlockFlag: 'treant_defeated',
    unlockHint: '击败森林守护者后解锁',
  },
  bomb: {
    id: 'bomb',
    name: '火焰瓶',
    description: '把铁矿石磨成粉末，填入易燃药剂中。',
    category: '道具',
    output: { itemId: 'bomb', count: 1 },
    materials: [
      { itemId: 'iron-ore', count: 1 },
      { itemId: 'herb', count: 2 },
    ],
    gold: 30,
    unlockLevel: 4,
    unlockHint: '队长达到 Lv.4 后解锁',
  },
};
