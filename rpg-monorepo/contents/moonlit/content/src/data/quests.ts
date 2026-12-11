import { defineQuest, questStage } from '@sylvie/rpg-content-tools';
import type { QuestDef } from '@sylvie/types';

export const QUESTS: Record<string, QuestDef> = {
  main_moon: defineQuest({
    id: 'main_moon',
    title: '月之泪',
    summary: '风见村的守护水晶「月之泪」黯淡了。循着村长的指引，查明异变的原因。',
    kind: 'main',
    stages: [
      '与村长交谈',
      '前往塞琳的家，邀请她同行',
      '穿过清风平原，前往月影森林',
      '击败森林守护者，取得古老钥匙',
      '深入幽晶洞窟，击败晶石魔像',
      '返回风见村，向村长报告',
    ],
    rewards: {
      gold: 800,
      exp: 500,
      items: [{ itemId: 'elixir', count: 2 }],
    },
  }),
  eclipse_moon: defineQuest({
    id: 'eclipse_moon',
    title: '蚀月之章',
    summary:
      '月之泪恢复后，星落湖畔出现了一道不属于这个时代的裂痕。循着陌生的星光，查明蚀月遗迹的真相。',
    kind: 'main',
    stages: [
      '与村长交谈',
      '前往清风平原东侧的星落湖畔，与星见者交谈并取得星见石',
      '进入蚀月遗迹，击败蚀月守卫',
      '返回风见村向村长报告',
    ],
    rewards: {
      gold: 1200,
      exp: 900,
      items: [
        { itemId: 'starlight-blade', count: 1 },
        { itemId: 'eclipse-armor', count: 1 },
      ],
    },
  }),
  herb_quest: defineQuest({
    id: 'herb_quest',
    title: '月光下的药草',
    summary:
      '草药师需要 3 株月见草来配制药物。月见草生长在月影森林，毒蘑菇身上也常能找到。',
    kind: 'side',
    stages: [
      questStage('采集 3 株月见草并交给草药师', {
        type: 'item',
        itemId: 'forest-herb',
        count: 3,
        label: '月见草',
      }),
    ],
    rewards: {
      gold: 120,
      exp: 60,
      items: [{ itemId: 'potion', count: 2 }],
    },
  }),
  cat_quest: defineQuest({
    id: 'cat_quest',
    title: '迷路的小猫',
    summary: '村口的小女孩在找她的猫。有人说在清风平原东侧的岩石堆附近见过一只橘猫。',
    kind: 'side',
    stages: [
      questStage('在清风平原找到小猫并带回去', {
        type: 'flag',
        flag: 'cat_found',
        label: '找到小猫',
      }),
    ],
    rewards: {
      gold: 100,
      exp: 50,
      items: [{ itemId: 'lucky-charm', count: 1 }],
    },
  }),
  ore_quest: defineQuest({
    id: 'ore_quest',
    title: '铁匠的委托',
    summary: '铁匠需要一块幽晶洞窟的铁矿石。洞窟深处似乎有岩石魔像出没。',
    kind: 'side',
    stages: [
      questStage('在幽晶洞窟找到铁矿石并交给铁匠', {
        type: 'item',
        itemId: 'iron-ore',
        count: 1,
        label: '铁矿石',
      }),
    ],
    rewards: {
      gold: 250,
      exp: 120,
      items: [{ itemId: 'iron-armor', count: 1 }],
    },
  }),
  wolf_hunt: defineQuest({
    id: 'wolf_hunt',
    title: '狼群讨伐',
    summary: '平原上的野狼越来越猖獗，猎人请求你讨伐 3 只野狼。',
    kind: 'side',
    stages: [
      questStage('讨伐 3 只野狼', {
        type: 'kill',
        enemyId: 'wolf',
        count: 3,
        label: '讨伐野狼',
      }),
    ],
    rewards: {
      gold: 150,
      exp: 80,
      items: [{ itemId: 'potion', count: 2 }],
    },
  }),
};
