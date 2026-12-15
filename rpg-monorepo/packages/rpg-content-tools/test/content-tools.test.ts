import { describe, expect, it } from 'vitest';

import type {
  CharacterDef,
  DialogueCondition,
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
  collectContentAssets,
  contentAssetPath,
  isPlaceholderAsset,
  defineDialogue,
  defineQuest,
  questStage,
  referenceSetsFromIndex,
  validateContentPack,
  validateDialogueReferences,
} from '../src';
import { createPlaceholderPng } from '../src/png';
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

  it('能发现伙伴解锁与属性错误', () => {
    const content = makeContent();
    content.companions = {
      bad: {
        id: 'bad',
        name: '',
        description: '',
        icon: '',
        unlockQuestId: 'missing',
        unlockItemId: 'missing',
        favoriteItemId: 'missing',
        stats: { attack: -1 },
        portrait: 'missing',
        fieldSkill: {
          id: '',
          name: '',
          description: '',
          type: 'heal',
          healRatio: 2,
          cooldownDays: 0,
        },
        battle: {
          stats: {
            maxHp: 0,
            maxMp: 0,
            attack: 0,
            defense: 0,
            magic: 0,
            spirit: 0,
            speed: 0,
            luck: 0,
          },
          skills: ['missing'],
        },
      },
    };
    const codes = new Set(
      validateContentPack(content, { assets: { portraitExists: () => false } }).map(
        (issue) => issue.code,
      ),
    );
    expect(codes.has('companion.name')).toBe(true);
    expect(codes.has('companion.description')).toBe(true);
    expect(codes.has('companion.icon')).toBe(true);
    expect(codes.has('companion.quest')).toBe(true);
    expect(codes.has('companion.item')).toBe(true);
    expect(codes.has('companion.stat')).toBe(true);
    expect(codes.has('companion.favorite')).toBe(true);
    expect(codes.has('companion.fieldSkill.id')).toBe(true);
    expect(codes.has('companion.fieldSkill.heal')).toBe(true);
    expect(codes.has('companion.fieldSkill.cooldown')).toBe(true);
    expect(codes.has('companion.battle.skill')).toBe(true);
    expect(codes.has('asset.portrait')).toBe(true);
  });

  it('能发现敌人阶段 ID、阈值与技能错误', () => {
    const content = makeContent();
    content.enemies.slime!.phases = [
      { id: '', hpBelow: 1.5, actions: [{ skillId: 'missing', weight: 0 }] },
    ];
    const codes = new Set(validateContentPack(content).map((issue) => issue.code));
    expect(codes.has('enemy.phase.id')).toBe(true);
    expect(codes.has('enemy.phase.hp')).toBe(true);
    expect(codes.has('enemy.phase.skill')).toBe(true);
    expect(codes.has('enemy.phase.weight')).toBe(true);

    content.enemies.slime!.phases = [
      { id: 'low', hpBelow: 0.3 },
      { id: 'high', hpBelow: 0.6 },
    ];
    expect(
      validateContentPack(content).some((issue) => issue.code === 'enemy.phase.order'),
    ).toBe(true);
  });

  it('能发现套装成员、档位与属性错误', () => {
    const content = makeContent();
    content.itemSets = {
      bad: {
        id: 'bad',
        name: '',
        members: ['missing', 'herb'],
        bonuses: [{ pieces: 3, stats: { defense: -1 } }],
      },
    };
    const codes = new Set(validateContentPack(content).map((issue) => issue.code));
    expect(codes.has('itemSet.name')).toBe(true);
    expect(codes.has('itemSet.member')).toBe(true);
    expect(codes.has('itemSet.member.kind')).toBe(true);
    expect(codes.has('itemSet.tier.pieces')).toBe(true);
    expect(codes.has('itemSet.tier.stat')).toBe(true);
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

  it('递归校验对话条件 anyOf 的引用、空数组与空子条件', () => {
    const content = makeContent();
    content.dialogues.hello!.nodes.start!.condition = {
      anyOf: [
        { itemId: 'missing-item' },
        {
          anyOf: [
            { questId: 'missing-quest' },
            { killEnemyId: 'missing-enemy' },
            { affinityMemberId: 'missing-character' },
          ],
        },
      ],
    };
    content.dialogues.hello!.nodes.bye = {
      text: '再见。',
      condition: { anyOf: [] },
    };
    content.dialogues.hello!.nodes.start!.choices = [
      { label: '空子条件', condition: { anyOf: [{}] } },
    ];
    const issues = validateContentPack(content);
    const errors = issues.filter((issue) => issue.severity === 'error');
    const warnings = issues.filter((issue) => issue.severity === 'warning');
    expect(errors.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'condition.item',
        'condition.quest',
        'condition.enemy',
        'condition.affinity',
      ]),
    );
    expect(errors.some((issue) => issue.path.includes('.anyOf[1].anyOf[0]'))).toBe(true);
    expect(warnings.some((issue) => issue.code === 'condition.anyOf.empty')).toBe(true);
    expect(warnings.some((issue) => issue.code === 'condition.anyOf.emptyChild')).toBe(true);
  });

  it('对话条件 anyOf 校验非数组与最大嵌套深度', () => {
    const nonArray = makeContent();
    nonArray.dialogues.hello!.nodes.start!.condition = {
      anyOf: 'invalid',
    } as unknown as DialogueCondition;
    const nonArrayIssues = validateContentPack(nonArray);
    expect(nonArrayIssues.some((issue) => issue.code === 'condition.anyOf.type')).toBe(true);

    const wrap = (depth: number): DialogueCondition => {
      let condition: DialogueCondition = { flag: 'leaf' };
      for (let index = 0; index < depth; index += 1) {
        condition = { anyOf: [condition] };
      }
      return condition;
    };
    const withinDepth = makeContent();
    withinDepth.dialogues.hello!.nodes.start!.condition = wrap(4);
    expect(
      validateContentPack(withinDepth).some((issue) => issue.code === 'condition.anyOf.depth'),
    ).toBe(false);

    const tooDeep = makeContent();
    tooDeep.dialogues.hello!.nodes.start!.condition = wrap(5);
    const depthIssues = validateContentPack(tooDeep);
    expect(depthIssues.some((issue) => issue.code === 'condition.anyOf.depth')).toBe(true);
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

describe('小游戏内容校验', () => {
  it('校验小游戏定义、引用、旗帜收集与对话 startMiniGame', () => {
    const content = makeContent();
    content.miniGames = {
      demo: {
        id: 'demo',
        name: '小游戏',
        description: '测试定义',
        kind: 'custom',
        config: { level: 1 },
        requiresFlag: 'game_flag',
        cost: { gold: 5, itemId: 'herb', count: 1 },
      },
    };
    content.dialogues.hello!.nodes.start!.effects = [
      { type: 'startMiniGame', miniGameId: 'demo' },
    ];
    expect(
      validateContentPack(content).filter((issue) => issue.severity === 'error'),
    ).toEqual([]);
    const references = buildContentReferences(content);
    expect(references.miniGames).toEqual([
      { id: 'demo', name: '小游戏', detail: '类型：custom' },
    ]);
    expect(references.flags).toContain('game_flag');
    expect(
      validateDialogueReferences(
        content.dialogues,
        referenceSetsFromIndex(references),
      ),
    ).toEqual([]);

    const broken = structuredClone(content.dialogues);
    broken.hello!.nodes.start!.effects = [
      { type: 'startMiniGame', miniGameId: 'missing-game' },
    ];
    const issues = validateDialogueReferences(
      broken,
      referenceSetsFromIndex(references),
    );
    expect(issues.some((issue) => issue.message.includes('missing-game'))).toBe(true);
  });

  it('校验 openCustomScreen 效果的 screenId 必填', () => {
    const content = makeContent();
    content.dialogues.hello!.nodes.start!.effects = [
      { type: 'openCustomScreen', screenId: '' },
    ];
    const issues = validateContentPack(content);
    expect(issues.some((issue) => issue.code === 'effect.customScreen')).toBe(true);
    const sets = referenceSetsFromIndex(buildContentReferences(content));
    const dialogueIssues = validateDialogueReferences(content.dialogues, sets);
    expect(
      dialogueIssues.some((issue) => issue.message.includes('自定义界面 ID')),
    ).toBe(true);
  });

  it('报告小游戏字段与插件配置错误', () => {
    const content = makeContent();
    content.miniGames = {
      bad: {
        id: 'other',
        name: '',
        kind: 'custom',
        config: { wrong: true },
        requiresFlag: '',
        cost: { gold: -1, itemId: 'missing', count: 0 },
      },
    };
    content.dialogues.hello!.nodes.start!.effects = [
      { type: 'startMiniGame', miniGameId: 'missing-game' },
    ];
    const issues = validateContentPack(content, {
      miniGameConfigValidators: {
        custom: () => [
          { severity: 'error', path: 'level', message: '缺少等级' },
          { severity: 'warning', path: '', message: '配置提示' },
        ],
      },
    });
    const paths = issues.map((issue) => issue.path);
    expect(paths).toContain('miniGames.bad.id');
    expect(paths).toContain('miniGames.bad.name');
    expect(paths).toContain('miniGames.bad.requiresFlag');
    expect(paths).toContain('miniGames.bad.cost.gold');
    expect(paths).toContain('miniGames.bad.cost.itemId');
    expect(paths).toContain('miniGames.bad.cost.count');
    expect(paths).toContain('miniGames.bad.config.level');
    expect(paths).toContain('miniGames.bad.config');
    expect(paths).toContain('dialogues.hello.nodes.start.effects[0]');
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

  it('JSON Schema 接受递归 anyOf 条件并拒绝非数组', () => {
    const content = makeContent();
    content.dialogues.hello!.nodes.start!.condition = {
      flag: 'gate',
      anyOf: [
        { itemId: 'herb', minItem: 1 },
        { anyOf: [{ minGold: 10 }, { affinityMemberId: 'hero', minAffinity: 3 }] },
      ],
    };
    expect(validateContentPackShape(content)).toEqual({ valid: true, issues: [] });

    const broken = structuredClone(content) as unknown as {
      dialogues: Record<string, { nodes: Record<string, { condition?: unknown }> }>;
    };
    broken.dialogues.hello!.nodes.start!.condition = { anyOf: 'invalid' };
    expect(validateContentPackShape(broken).valid).toBe(false);
  });
});


describe('资源清单与占位图', () => {
  it('收集图标、立绘、角色、敌人、背景与地图并去重来源', () => {
    const content = makeContent();
    content.items.herb2 = { ...content.items.herb!, id: 'herb2', name: '药草 2' };
    content.dialogues.hello!.nodes.start!.portrait = 'guard';
    content.statusEffects = {
      poison: { id: 'poison', name: '中毒', description: '', icon: 'poison', duration: 3 },
    };
    content.skillTrees = {
      hero: {
        id: 'hero',
        name: '勇者',
        nodes: {
          power: {
            id: 'power',
            name: '力量',
            description: '',
            icon: 'power',
            cost: 1,
            maxRank: 1,
          },
        },
      },
    };

    const assets = collectContentAssets(content);
    const herb = assets.filter((asset) => asset.kind === 'icon' && asset.name === 'herb');
    expect(herb).toHaveLength(1);
    expect(herb[0]?.path).toBe('moonlit/ui/assets/icons/herb.png');
    expect(herb[0]?.sources).toEqual(
      expect.arrayContaining(['items.herb.icon', 'items.herb2.icon']),
    );

    expect(assets.some((asset) => asset.kind === 'icon' && asset.name === 'poison')).toBe(true);
    expect(assets.some((asset) => asset.kind === 'icon' && asset.name === 'power')).toBe(true);
    expect(
      assets.find((asset) => asset.kind === 'portrait' && asset.name === 'guard')?.sources,
    ).toEqual(expect.arrayContaining(['dialogues.hello.nodes.start.portrait']));
    expect(
      assets.find((asset) => asset.kind === 'enemy-sprite' && asset.name === 'slime')?.path,
    ).toBe('moonlit/game/assets/enemies/slime.png');
    expect(
      assets.find((asset) => asset.kind === 'background' && asset.name === 'plains')?.path,
    ).toBe('moonlit/game/assets/backgrounds/plains.png');
    expect(
      assets.find((asset) => asset.kind === 'map' && asset.name === 'village')?.path,
    ).toBe('moonlit/game/assets/maps/village.json');
  });

  it('区分可生成占位图的图片资源与地图 JSON', () => {
    expect(contentAssetPath('icon', 'herb')).toBe('moonlit/ui/assets/icons/herb.png');
    expect(contentAssetPath('map', 'village')).toBe('moonlit/game/assets/maps/village.json');
    expect(contentAssetPath('icon', 'herb', 'my-rpg')).toBe('my-rpg/ui/assets/icons/herb.png');
    expect(
      collectContentAssets(makeContent(), { game: 'my-rpg' }).find(
        (asset) => asset.kind === 'icon' && asset.name === 'herb',
      )?.path,
    ).toBe('my-rpg/ui/assets/icons/herb.png');
    expect(isPlaceholderAsset('icon')).toBe(true);
    expect(isPlaceholderAsset('map')).toBe(false);
  });

  it('生成带正确尺寸与签名的 PNG 占位图', () => {
    const icon = createPlaceholderPng('icon', 'missing-icon');
    expect(icon.subarray(0, 8)).toEqual(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );
    expect(icon.readUInt32BE(16)).toBe(32);
    expect(icon.readUInt32BE(20)).toBe(32);
    expect(icon.equals(createPlaceholderPng('icon', 'missing-icon'))).toBe(true);

    const background = createPlaceholderPng('background', 'missing-bg');
    expect(background.readUInt32BE(16)).toBe(960);
    expect(background.readUInt32BE(20)).toBe(540);
  });
});

describe('遭遇胜利效果与成就资源校验', () => {
  it('遭遇 victoryEffects 的无效引用会被校验出来', () => {
    const content = makeContent();
    content.encounters.boss = {
      id: 'boss',
      enemies: ['slime'],
      background: 'cave',
      victoryEffects: [
        { type: 'completeQuest', questId: 'missing_quest' },
        { type: 'giveItem', itemId: 'missing_item', count: 1 },
      ],
    };
    const issues = validateContentPack(content);
    expect(
      issues.some(
        (issue) =>
          issue.severity === 'error' &&
          issue.path === 'encounters.boss.victoryEffects[0]' &&
          issue.message.includes('missing_quest'),
      ),
    ).toBe(true);
    expect(
      issues.some(
        (issue) =>
          issue.severity === 'error' &&
          issue.path === 'encounters.boss.victoryEffects[1]' &&
          issue.message.includes('missing_item'),
      ),
    ).toBe(true);
  });

  it('成就图标进入资源清单并参与资源校验', () => {
    const content = makeContent();
    content.achievements[0] = {
      ...content.achievements[0]!,
      icon: 'badge',
    };
    const collected = collectContentAssets(content);
    expect(
      collected.find((asset) => asset.kind === 'icon' && asset.name === 'badge')?.sources,
    ).toEqual(['achievements.first.icon']);

    const issues = validateContentPack(content, {
      assets: { iconExists: () => false },
    });
    expect(
      issues.some(
        (issue) =>
          issue.severity === 'warning' &&
          issue.path === 'achievements[0].icon' &&
          issue.message.includes('badge'),
      ),
    ).toBe(true);
  });
});

describe('剧情演出内容校验', () => {
  it('校验触发器引用、步骤字段与媒体资源', () => {
    const content = makeContent();
    content.cutscenes = {
      broken: {
        id: 'broken',
        triggers: [
          { type: 'achievement', achievementId: 'missing_achievement' },
          { type: 'enter-map', mapId: 'missing_map' },
        ],
        steps: [
          { type: 'video', src: 'missing-video' },
          { type: 'command', command: '' },
          { type: 'wait', duration: -1 },
        ],
      },
    };
    const issues = validateContentPack(content, {
      assets: { cutsceneVideoExists: () => false },
    });
    const codes = new Set(issues.map((issue) => issue.code));
    expect(codes.has('cutscene.trigger.achievement')).toBe(true);
    expect(codes.has('cutscene.trigger.map')).toBe(true);
    expect(codes.has('asset.video')).toBe(true);
    expect(codes.has('cutscene.command')).toBe(true);
    expect(codes.has('cutscene.wait')).toBe(true);
  });

  it('合法的剧情演出没有错误', () => {
    const content = makeContent();
    content.cutscenes = {
      intro: {
        id: 'intro',
        title: '开场',
        triggers: [{ type: 'flag', flag: 'met_npc' }],
        steps: [
          { type: 'image', src: 'intro', caption: '开场', duration: 1200 },
          { type: 'command', command: 'camera.shake', args: { duration: 300 } },
        ],
      },
    };
    const issues = validateContentPack(content, {
      assets: {
        cutsceneImageExists: (name) => name === 'intro',
        cutsceneVideoExists: () => true,
      },
    });
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('playCutscene 效果引用不存在的演出时会报错', () => {
    const content = makeContent();
    content.dialogues.hello!.nodes.start!.effects = [
      { type: 'playCutscene', cutsceneId: 'missing_cutscene' },
    ];
    const issues = validateContentPack(content);
    expect(
      issues.some(
        (issue) =>
          issue.severity === 'error' &&
          issue.code === 'effect.cutscene' &&
          issue.path.includes('effects[0]'),
      ),
    ).toBe(true);
  });
});
