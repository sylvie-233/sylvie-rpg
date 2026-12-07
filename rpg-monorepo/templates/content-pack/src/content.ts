import { defineDialogue } from '@sylvie/rpg-content-tools';
import type {
  CharacterDef,
  EnemyDef,
  ItemDef,
  MapMeta,
  QuestDef,
  RpgContentPack,
  SkillDef,
  Stats,
} from '@sylvie/types';

const STATS: Stats = {
  maxHp: 40,
  maxMp: 10,
  attack: 10,
  defense: 5,
  magic: 5,
  spirit: 5,
  speed: 6,
  luck: 3,
};

const GROWTH: Stats = {
  maxHp: 10,
  maxMp: 2,
  attack: 2,
  defense: 1,
  magic: 1,
  spirit: 1,
  speed: 1,
  luck: 0.5,
};

const hero: CharacterDef = {
  id: 'hero',
  name: '主角',
  title: '冒险者',
  portrait: 'hero',
  sprite: 'hero',
  baseStats: STATS,
  growth: GROWTH,
  initialEquipment: {},
  skills: [{ level: 1, skillId: 'slash' }],
};

const slash: SkillDef = {
  id: 'slash',
  name: '斩击',
  description: '对单个敌人造成物理伤害。',
  mpCost: 0,
  target: 'enemy',
  kind: 'physical',
  element: 'physical',
  power: 1.5,
  icon: 'physical',
};

const herb: ItemDef = {
  id: 'herb',
  name: '药草',
  description: '回复 50 点 HP。',
  kind: 'consumable',
  icon: 'herb',
  price: 20,
  healHp: 50,
  usableInBattle: true,
  usableInField: true,
};

const slime: EnemyDef = {
  id: 'slime',
  name: '史莱姆',
  description: '最初的敌人。',
  sprite: 'slime',
  stats: { ...STATS, maxHp: 24, attack: 6, speed: 3 },
  element: 'physical',
  exp: 8,
  gold: 5,
  actions: [],
  drops: [{ itemId: 'herb', chance: 0.2 }],
};

const quest: QuestDef = {
  id: 'main_quest',
  title: '新的旅程',
  summary: '与村口的村民交谈，了解这个世界。',
  kind: 'main',
  stages: [{ objective: '与村民交谈' }],
  rewards: { gold: 50, exp: 20, items: [{ itemId: 'herb', count: 1 }] },
};

const village: MapMeta = {
  id: 'village',
  name: '起始村庄',
  width: 20,
  height: 20,
  safe: true,
  encounterRate: 0,
  encounters: [],
};

const intro = defineDialogue({
  id: 'villager_intro',
  speaker: '村民',
  lines: [
    { text: '欢迎来到这个世界。' },
    {
      text: '先去村子周围看看吧。',
      effects: [
        { type: 'setFlag', flag: 'met_villager' },
        { type: 'advanceQuest', questId: 'main_quest' },
      ],
    },
  ],
});

/**
 * 新项目的内容包入口。
 * 替换这里的数据与 metadata，即可复用 @sylvie/rpg-session。
 */
export const CONTENT: RpgContentPack = {
  id: '__ID__',
  name: '__DISPLAY_NAME__',
  characters: { hero },
  skills: { slash },
  items: { herb },
  enemies: { slime },
  encounters: {
    slime1: { id: 'slime1', enemies: ['slime'], background: 'plains' },
  },
  quests: { main_quest: quest },
  dialogues: { villager_intro: intro },
  shops: {
    shop1: {
      id: 'shop1',
      name: '杂货店',
      itemIds: ['herb'],
    },
  },
  maps: { village },
  achievements: [
    {
      id: 'first_talk',
      title: '初次交谈',
      description: '与村民交谈。',
      condition: { type: 'flag', flag: 'met_villager' },
    },
  ],
  initial: {
    party: [{ characterId: 'hero', level: 1 }],
    inventory: [{ itemId: 'herb', count: 3 }],
    gold: 50,
    mapId: 'village',
    spawn: 'start',
    quests: ['main_quest'],
    intro: '旅程开始了。',
  },
  rules: {
    maxParty: 3,
    maxLevel: 20,
    saveVersion: 1,
    expCurve: { base: 24, exponent: 1.55, maxLevel: 20 },
    mainQuestId: 'main_quest',
    display: { width: 960, height: 540, tileSize: 32 },
    ending: {
      title: '__DISPLAY_NAME__ · 完',
      paragraphs: ['感谢游玩。'],
    },
  },
};

export default CONTENT;
