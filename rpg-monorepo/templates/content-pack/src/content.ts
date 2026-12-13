import { defineDialogue } from '@sylvie/rpg-content-tools';
import type {
  CharacterDef,
  CompanionDef,
  EnemyDef,
  EquipmentSetDef,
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

const trainingSword: ItemDef = {
  id: 'training-sword',
  name: '训练剑',
  description: '新手的木制训练剑。',
  kind: 'weapon',
  icon: 'wooden-sword',
  price: 15,
  stats: { attack: 3 },
};

const trainingVest: ItemDef = {
  id: 'training-vest',
  name: '训练背心',
  description: '轻便的布制护具。',
  kind: 'armor',
  icon: 'cloth-robe',
  price: 15,
  stats: { defense: 2 },
};

const hero: CharacterDef = {
  id: 'hero',
  name: '主角',
  title: '冒险者',
  portrait: 'hero',
  sprite: 'hero',
  baseStats: STATS,
  growth: GROWTH,
  initialEquipment: {
    weapon: 'training-sword',
    armor: 'training-vest',
  },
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
  phases: [
    {
      id: 'wobble',
      name: '颤抖',
      hpBelow: 0.4,
      message: '史莱姆剧烈颤抖起来！',
    },
  ],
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

const trainingSet: EquipmentSetDef = {
  id: 'training',
  name: '训练套装',
  description: '训练剑与训练背心组成的入门套装。',
  members: ['training-sword', 'training-vest'],
  bonuses: [{ pieces: 2, label: '训练有素', stats: { attack: 2, defense: 2 } }],
};

const moonSprite: CompanionDef = {
  id: 'moon_sprite',
  name: '月光精灵',
  description: '跟随冒险者的微光精灵。',
  icon: 'moon-crystal',
  unlockFlag: 'met_villager',
  unlockHint: '与村民交谈后加入',
  stats: { maxMp: 4, magic: 1 },
  portrait: 'hero',
  favoriteItemId: 'herb',
  fieldSkill: {
    id: 'sprite_heal',
    name: '月光治愈',
    description: '回复全队 20% 最大 HP。',
    type: 'heal',
    healRatio: 0.2,
    cooldownDays: 1,
  },
  battle: {
    stats: {
      maxHp: 30,
      maxMp: 10,
      attack: 5,
      defense: 3,
      magic: 6,
      spirit: 4,
      speed: 5,
      luck: 3,
    },
    skills: ['slash'],
  },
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
  items: { herb, 'training-sword': trainingSword, 'training-vest': trainingVest },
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
      itemIds: ['herb', 'training-sword', 'training-vest'],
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
  itemSets: { training: trainingSet },
  companions: { moon_sprite: moonSprite },
  locales: [
    { id: 'zh-CN', name: '简体中文' },
    {
      id: 'en',
      name: 'English',
      messages: {
        '主角': 'Hero',
        '冒险者': 'Adventurer',
        '药草': 'Herb',
        '训练剑': 'Training Sword',
        '新的旅程': 'A New Journey',
        '与村口的村民交谈，了解这个世界。':
          'Speak with the villager at the entrance and learn about this world.',
      },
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
    saveVersion: 2,
    expCurve: { base: 24, exponent: 1.55, maxLevel: 20 },
    mainQuestId: 'main_quest',
    display: { width: 960, height: 540, tileSize: 32 },
    newGamePlus: { enemyStatsMultiplier: 1.2, expMultiplier: 1.1, goldMultiplier: 1.1 },
    difficulties: {
      story: {
        id: 'story',
        name: '故事',
        description: '敌人更弱。',
        enemyStatsMultiplier: 0.8,
      },
      normal: { id: 'normal', name: '标准', description: '推荐难度。' },
      hard: {
        id: 'hard',
        name: '困难',
        description: '敌人更强。',
        enemyStatsMultiplier: 1.2,
      },
    },
    defaultDifficultyId: 'normal',
    defaultLocaleId: 'zh-CN',
    ending: {
      title: '__DISPLAY_NAME__ · 完',
      paragraphs: ['感谢游玩。'],
    },
  },
};

export default CONTENT;
