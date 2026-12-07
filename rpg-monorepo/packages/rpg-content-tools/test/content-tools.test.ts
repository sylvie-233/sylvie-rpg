import { describe, expect, it } from 'vitest';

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

import {
  buildContentReferences,
  defineDialogue,
  defineQuest,
  questStage,
  referenceSetsFromIndex,
  validateContentPack,
  validateDialogueReferences,
} from '../src';
import { parseContentPack, validateContentPackShape } from '../src/schema';

const STATS: Stats = {
  maxHp: 30,
  maxMp: 10,
  attack: 10,
  defense: 5,
  magic: 5,
  spirit: 5,
  speed: 6,
  luck: 3,
};

const character: CharacterDef = {
  id: 'hero',
  name: '勇者',
  title: '勇者',
  portrait: 'hero',
  sprite: 'hero',
  baseStats: STATS,
  growth: STATS,
  initialEquipment: {},
  skills: [{ level: 1, skillId: 'slash' }],
};

const skill: SkillDef = {
  id: 'slash',
  name: '斩',
  description: '',
  mpCost: 0,
  target: 'enemy',
  kind: 'physical',
  element: 'physical',
  power: 1.5,
  icon: 'physical',
};

const item: ItemDef = {
  id: 'herb',
  name: '药草',
  description: '',
  kind: 'consumable',
  icon: 'herb',
  price: 10,
  healHp: 20,
};

const enemy: EnemyDef = {
  id: 'slime',
  name: '史莱姆',
  description: '',
  sprite: 'slime',
  stats: STATS,
  element: 'physical',
  exp: 5,
  gold: 3,
  actions: [{ skillId: 'slash', weight: 1 }],
  drops: [{ itemId: 'herb', chance: 0.5 }],
};

const quest: QuestDef = {
  id: 'quest1',
  title: '测试任务',
  summary: '',
  kind: 'main',
  stages: [
    {
      objective: '收集药草',
      requirement: { type: 'item', itemId: 'herb', count: 1, label: '药草' },
    },
  ],
  rewards: { gold: 10, items: [{ itemId: 'herb', count: 1 }] },
};

const map: MapMeta = {
  id: 'village',
  name: '测试村',
  width: 20,
  height: 20,
  safe: true,
  encounterRate: 0,
  encounters: [{ encounterId: 'slime1', weight: 1 }],
};

function makeContent(): RpgContentPack {
  const content: RpgContentPack = {
    id: 'test',
    name: '测试内容包',
    characters: { hero: character },
    skills: { slash: skill },
    items: { herb: item },
    enemies: { slime: enemy },
    encounters: {
      slime1: { id: 'slime1', enemies: ['slime'], background: 'plains' },
    },
    quests: { quest1: quest },
    dialogues: {
      hello: {
        id: 'hello',
        entry: 'start',
        speaker: 'NPC',
        nodes: {
          start: {
            text: '你好。',
            next: 'bye',
            effects: [{ type: 'giveItem', itemId: 'herb', count: 1 }],
            choices: [{ label: '离开', next: 'bye' }],
          },
          bye: { text: '再见。' },
        },
      },
    },
    shops: { shop1: { id: 'shop1', name: '商店', itemIds: ['herb'] } },
    maps: { village: map },
    achievements: [
      {
        id: 'first',
        title: '初次',
        description: '',
        condition: { type: 'quest', questId: 'quest1', status: 'completed' },
      },
    ],
    initial: {
      party: [{ characterId: 'hero', level: 1 }],
      inventory: [{ itemId: 'herb', count: 2 }],
      gold: 10,
      mapId: 'village',
      spawn: 'start',
      quests: ['quest1'],
    },
    rules: {
      maxParty: 3,
      maxLevel: 10,
      saveVersion: 1,
      expCurve: { base: 10, exponent: 1.5, maxLevel: 10 },
      mainQuestId: 'quest1',
      display: { width: 320, height: 180, tileSize: 16 },
      ending: { title: '完', paragraphs: ['感谢游玩。'] },
    },
  };
  return JSON.parse(JSON.stringify(content)) as RpgContentPack;
}

describe('内容包校验', () => {
  it('合法内容包没有 error', () => {
    const issues = validateContentPack(makeContent());
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('能发现物品、地图、对话节点、任务与成就引用错误', () => {
    const content = makeContent();
    content.initial.inventory = [{ itemId: 'missing', count: 1 }];
    content.initial.mapId = 'missing-map';
    content.dialogues.hello!.nodes.start!.next = 'missing-node';
    content.quests.quest1!.stages[0]!.requirement = {
      type: 'item',
      itemId: 'missing',
      count: 1,
      label: '缺失',
    };
    content.achievements[0]!.condition = { type: 'kill', enemyId: 'missing', count: 1 };
    content.encounters.slime1!.enemies = ['missing'];
    content.shops.shop1!.itemIds = ['missing'];

    const issues = validateContentPack(content);
    const codes = new Set(issues.map((issue) => issue.code));
    expect(codes.has('initial.item')).toBe(true);
    expect(codes.has('initial.map')).toBe(true);
    expect(codes.has('dialogue.next')).toBe(true);
    expect(codes.has('requirement.item')).toBe(true);
    expect(codes.has('achievement.enemy')).toBe(true);
    expect(codes.has('encounter.enemy')).toBe(true);
    expect(codes.has('shop.item')).toBe(true);
  });

  it('资源回调会生成 warning', () => {
    const issues = validateContentPack(makeContent(), {
      assets: {
        iconExists: () => false,
        portraitExists: () => false,
        characterSpriteExists: () => false,
        enemySpriteExists: () => false,
        mapExists: () => false,
        backgroundExists: () => false,
      },
    });
    const warnings = issues.filter((issue) => issue.severity === 'warning');
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.every((issue) => issue.code.startsWith('asset.'))).toBe(true);
  });
});

describe('线性对话 DSL', () => {
  it('自动生成 entry 与 next 链，并保留选项', () => {
    const dialogue = defineDialogue({
      id: 'guard',
      speaker: '卫兵',
      portrait: 'guard',
      lines: [
        { text: '欢迎来到测试村。' },
        {
          text: '要出村吗？',
          choices: [
            { label: '是的', next: 'line_1' },
            { label: '不是' },
          ],
        },
      ],
    });
    expect(dialogue.entry).toBe('line_1');
    expect(dialogue.speaker).toBe('卫兵');
    expect(dialogue.nodes.line_1?.next).toBe('line_2');
    expect(dialogue.nodes.line_2?.choices).toHaveLength(2);
  });
});

describe('任务 DSL', () => {
  it('字符串阶段自动转换，条件阶段保持原样', () => {
    const quest = defineQuest({
      id: 'q',
      title: '测试',
      summary: '',
      kind: 'side',
      stages: [
        '与 NPC 对话',
        questStage('收集药草', { type: 'item', itemId: 'herb', count: 3, label: '药草' }),
      ],
      rewards: { gold: 10 },
    });
    expect(quest.stages[0]).toEqual({ objective: '与 NPC 对话' });
    expect(quest.stages[1]?.requirement).toMatchObject({ itemId: 'herb', count: 3 });
  });
});

describe('编辑器共享内容引用', () => {
  it('从内容包构建引用选项与旗帜集合', () => {
    const content = makeContent();
    content.dialogues.hello!.nodes.start?.effects?.push({
      type: 'setFlag',
      flag: 'met_npc',
    });
    content.achievements.push({
      id: 'flag_achievement',
      title: '旗帜',
      description: '',
      condition: { type: 'flag', flag: 'achievement_flag' },
    });
    const references = buildContentReferences(content);
    expect(references.items).toEqual([{ id: 'herb', name: '药草' }]);
    expect(references.quests[0]).toMatchObject({ id: 'quest1', name: '测试任务' });
    expect(references.dialogues[0]).toMatchObject({ id: 'hello', detail: 'NPC' });
    expect(references.flags).toContain('met_npc');
    expect(references.flags).toContain('achievement_flag');
  });

  it('对话引用校验能发现不存在的物品/任务/地图', () => {
    const content = makeContent();
    const sets = referenceSetsFromIndex(buildContentReferences(content));
    const valid = validateDialogueReferences(content.dialogues, sets);
    expect(valid).toEqual([]);

    const broken = structuredClone(content.dialogues);
    broken.hello!.nodes.start!.effects = [
      { type: 'giveItem', itemId: 'missing-item', count: 1 },
      { type: 'startQuest', questId: 'missing-quest' },
      { type: 'warp', mapId: 'missing-map', spawn: 'x' },
    ];
    const issues = validateDialogueReferences(broken, sets);
    expect(issues.filter((issue) => issue.severity === 'error')).toHaveLength(3);
    expect(issues.map((issue) => issue.message).join(' ')).toContain('missing-item');
  });
});

describe('JSON Schema 内容校验', () => {
  it('合法内容包通过 JSON Schema 与引用校验', () => {
    const content = makeContent();
    expect(validateContentPackShape(content)).toEqual({ valid: true, issues: [] });
    const parsed = parseContentPack(content);
    expect(parsed.content).not.toBeNull();
    expect(parsed.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('缺失字段会被 JSON Schema 拦截', () => {
    const parsed = parseContentPack({ id: 'broken' });
    expect(parsed.content).toBeNull();
    expect(parsed.issues.some((issue) => issue.code === 'schema')).toBe(true);
  });
});
