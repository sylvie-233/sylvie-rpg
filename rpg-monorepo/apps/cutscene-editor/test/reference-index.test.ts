import { describe, expect, it } from 'vitest';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import type {
  AchievementDef,
  CutsceneDef,
  DialogueDef,
  EncounterDef,
  MapMeta,
  PuzzleDef,
  QuestDef,
  RpgContentPack,
} from '@sylvie/types';

import {
  achievementHref,
  cutsceneHref,
  dialogueHref,
  mapHref,
  mapObjectHref,
  questHref,
  resolveEditorLinks,
  shopHref,
} from '../src/lib/editor-links';
import type { CutsceneReferences } from '../src/lib/cutscene-model';
import {
  augmentCutsceneReferences,
  buildAchievementInfoIndex,
  buildCutsceneReferenceIndex,
  buildCutsceneUsageIndex,
  buildFlagSources,
  buildTriggerProvenance,
  buildUnresolvedUsageIssues,
  collectTriggerProvenanceIssues,
  describeAchievementCondition,
  listCutsceneEntries,
  mergeLocalCutsceneFlagSources,
  mergeLocalCutsceneUsages,
  summarizeCutsceneEffects,
} from '../src/lib/reference-index';
import type { FlagSourceIndex } from '../src/lib/reference-index';

const links = resolveEditorLinks({});

function mapMeta(id: string, name: string): MapMeta {
  return {
    id,
    name,
    width: 20,
    height: 15,
    safe: false,
    encounterRate: 0,
    encounters: [],
  };
}

function makeCutscene(
  id: string,
  overrides: Partial<CutsceneDef> = {},
): CutsceneDef {
  return {
    id,
    title: id,
    triggers: [],
    once: true,
    skippable: true,
    steps: [{ type: 'wait', duration: 0 }],
    ...overrides,
  };
}

function makeContent(overrides: Partial<RpgContentPack> = {}): RpgContentPack {
  return {
    ...MOONLIT_CONTENT,
    dialogues: {},
    encounters: {},
    puzzles: {},
    quests: {},
    achievements: [],
    maps: {},
    companions: {},
    recipes: {},
    initial: { ...MOONLIT_CONTENT.initial, flags: {} },
    rules: { ...MOONLIT_CONTENT.rules, newGamePlus: undefined },
    ...overrides,
  };
}

function baseReferences(
  overrides: Partial<CutsceneReferences> = {},
): CutsceneReferences {
  return {
    flags: ['old_flag'],
    achievements: [],
    maps: [{ id: 'forest', name: '森林' }],
    speakers: [],
    characters: [{ id: 'hero', name: '艾琳' }],
    items: [{ id: 'herb', name: '药草' }],
    quests: [{ id: 'main', name: '月之泪' }],
    encounters: [{ id: 'boss', name: 'boss' }],
    shops: [{ id: 'shop', name: '月见道具店' }],
    puzzles: [{ id: 'gate', name: '月蚀符文' }],
    cutscenes: [{ id: 'target', name: '目标演出' }],
    ...overrides,
  };
}

describe('跨编辑器深链配置', () => {
  it('默认端口与环境变量覆盖（支持 NEXT_PUBLIC_* 与无前缀变量）', () => {
    const defaults = resolveEditorLinks({});
    expect(defaults).toEqual({
      map: 'http://localhost:5175',
      dialogue: 'http://localhost:5176',
      quest: 'http://localhost:5178',
      data: 'http://localhost:5179',
      achievement: 'http://localhost:5180',
      cutscene: 'http://localhost:5181',
    });

    const custom = resolveEditorLinks({
      NEXT_PUBLIC_DIALOGUE_EDITOR_URL: 'https://editors.example/dialogue/',
      NEXT_PUBLIC_MAP_EDITOR_URL: '   ',
      MAP_EDITOR_URL: 'https://editors.example/map',
      ACHIEVEMENT_EDITOR_URL: 'https://editors.example/achievement/',
    });
    expect(custom.dialogue).toBe('https://editors.example/dialogue');
    expect(custom.map).toBe('https://editors.example/map');
    expect(custom.achievement).toBe('https://editors.example/achievement');
    expect(custom.quest).toBe(defaults.quest);
  });

  it('按各编辑器查询参数生成深链', () => {
    expect(dialogueHref(links, 'elder', 'first_3')).toBe(
      'http://localhost:5176/?dialogue=elder&node=first_3',
    );
    expect(dialogueHref(links, 'elder')).toBe(
      'http://localhost:5176/?dialogue=elder',
    );
    expect(achievementHref(links, 'star_sanctum_found')).toBe(
      'http://localhost:5180/?id=star_sanctum_found',
    );
    expect(mapHref(links, 'forest')).toBe(
      'http://localhost:5175/?map=forest',
    );
    expect(mapObjectHref(links, 'forest', 'chest_1')).toBe(
      'http://localhost:5175/?map=forest&object=chest_1',
    );
    expect(questHref(links, 'main_moon')).toBe(
      'http://localhost:5178/?id=main_moon',
    );
    expect(shopHref(links, 'shop')).toBe(
      'http://localhost:5179/?kind=shops&id=shop',
    );
    expect(cutsceneHref(links, 'treant_falls')).toBe(
      'http://localhost:5181/?id=treant_falls',
    );
  });
});

describe('playCutscene 引用索引', () => {
  const dialogues: Record<string, DialogueDef> = {
    elder: {
      id: 'elder',
      entry: 'start',
      speaker: '村长',
      nodes: {
        start: {
          text: '开场说明文本',
          effects: [{ type: 'playCutscene', cutsceneId: 'intro' }],
          choices: [
            {
              label: '接受委托',
              effects: [{ type: 'playCutscene', cutsceneId: 'accepted' }],
            },
            { label: '离开' },
          ],
        },
        end: {
          speaker: '旁白',
          text: '结束',
          effects: [{ type: 'playCutscene', cutsceneId: 'intro' }],
        },
      },
    },
    other: {
      id: 'other',
      entry: 'a',
      nodes: {
        a: {
          text: '悬空引用',
          effects: [{ type: 'playCutscene', cutsceneId: 'missing_cutscene' }],
        },
      },
    },
  };
  const encounters: Record<string, EncounterDef> = {
    boss: {
      id: 'boss',
      enemies: ['slime'],
      background: 'forest',
      boss: true,
      victoryEffects: [{ type: 'playCutscene', cutsceneId: 'victory_cut' }],
    },
  };
  const cutscenes: Record<string, CutsceneDef> = {
    intro: makeCutscene('intro', { title: '开场' }),
    accepted: makeCutscene('accepted'),
    victory_cut: makeCutscene('victory_cut'),
    source: makeCutscene('source', {
      title: '来源演出',
      steps: [
        {
          type: 'text',
          text: '触发另一个演出',
          effects: [{ type: 'playCutscene', cutsceneId: 'intro' }],
        },
      ],
    }),
  };

  it('扫描对话节点/选项、其它演出步骤与遭遇胜利效果，并带上跳转链接', () => {
    const index = buildCutsceneReferenceIndex({
      content: makeContent({ dialogues, encounters }),
      cutscenes,
      links,
    });

    const intro = index.usages.intro ?? [];
    expect(intro.map((usage) => usage.kind)).toEqual([
      'dialogue-node',
      'dialogue-node',
      'cutscene-step',
    ]);
    expect(intro).toContainEqual(
      expect.objectContaining({
        kind: 'dialogue-node',
        kindLabel: '对话节点',
        dialogueId: 'elder',
        nodeId: 'start',
        href: dialogueHref(links, 'elder', 'start'),
        path: 'dialogues.elder.nodes.start.effects[0]',
      }),
    );
    expect(intro).toContainEqual(
      expect.objectContaining({
        kind: 'cutscene-step',
        label: '演出「来源演出」第 1 步',
        sourceCutsceneId: 'source',
        stepIndex: 0,
        href: cutsceneHref(links, 'source'),
        path: 'cutscenes.source.steps[0].effects[0]',
      }),
    );
    expect(intro[0]?.label).toContain('对话「村长」节点 start');
    expect(intro[0]?.detail).toContain('开场说明文本');
    expect(index.usages.accepted?.[0]).toMatchObject({
      kind: 'dialogue-choice',
      kindLabel: '对话选项',
      dialogueId: 'elder',
      nodeId: 'start',
      choiceIndex: 0,
      choiceLabel: '接受委托',
      href: dialogueHref(links, 'elder', 'start'),
      path: 'dialogues.elder.nodes.start.choices[0].effects[0]',
    });
    expect(index.usages.victory_cut?.[0]).toMatchObject({
      kind: 'encounter-victory',
      encounterId: 'boss',
      path: 'encounters.boss.victoryEffects[0]',
    });

    expect(index.issues).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        path: 'dialogues.other.nodes.a.effects[0]',
        message: 'playCutscene 引用了不存在的剧情演出：missing_cutscene',
      }),
    );
  });

  it('buildCutsceneUsageIndex 支持直接传入条目并合并多个来源', () => {
    const entries = Object.entries(cutscenes).map(([key, def]) => ({
      pathKey: key,
      def,
    }));
    const usages = buildCutsceneUsageIndex(
      makeContent({ dialogues, encounters }),
      entries,
      links,
    );
    expect(usages.intro).toHaveLength(3);
    expect(usages.accepted).toHaveLength(1);
  });
});

describe('旗帜生产来源索引', () => {
  const dialogues: Record<string, DialogueDef> = {
    elder: {
      id: 'elder',
      entry: 'route',
      speaker: '村长',
      nodes: {
        route: {
          text: '路线',
          condition: { flag: 'only_condition' },
          effects: [
            { type: 'setFlag', flag: 'node_flag' },
            { type: 'setFlag', flag: 'joined_hero' },
            { type: 'joinParty', memberId: 'hero' },
          ],
          choices: [
            {
              label: '关闭',
              effects: [{ type: 'setFlag', flag: 'choice_flag', value: false }],
            },
          ],
        },
      },
    },
  };
  const encounters: Record<string, EncounterDef> = {
    boss: {
      id: 'boss',
      enemies: ['slime'],
      background: 'forest',
      boss: true,
      victoryFlag: 'boss_flag',
      victoryEffects: [
        { type: 'setFlag', flag: 'boss_flag' },
        { type: 'setFlag', flag: 'effect_flag', value: false },
      ],
    },
  };
  const puzzles: Record<string, PuzzleDef> = {
    gate: {
      id: 'gate',
      name: '月蚀符文',
      description: '',
      switches: [],
      solvedFlag: 'puzzle_flag',
    },
  };
  const quests: Record<string, QuestDef> = {
    main: {
      id: 'main',
      title: '月之泪',
      summary: '',
      kind: 'main',
      stages: [{ objective: '找村长' }],
    },
  };
  const achievements: AchievementDef[] = [
    {
      id: 'ach',
      title: '成就一',
      description: '',
      condition: { type: 'flag', flag: 'node_flag' },
    },
  ];

  const content = makeContent({
    dialogues,
    encounters,
    puzzles,
    quests,
    achievements,
    maps: { plains: mapMeta('plains', '清风平原') },
    initial: {
      ...MOONLIT_CONTENT.initial,
      flags: { initial_flag: true, off_flag: false },
    },
    rules: {
      ...MOONLIT_CONTENT.rules,
      newGamePlus: {
        enemyStatsMultiplier: 1.25,
        expMultiplier: 1.2,
        goldMultiplier: 1.2,
      },
    },
  });
  const cutscenes: Record<string, CutsceneDef> = {
    step_source: makeCutscene('step_source', {
      title: '步骤来源',
      steps: [
        {
          type: 'text',
          text: '开启门',
          effects: [
            { type: 'setFlag', flag: 'step_flag' },
            { type: 'joinParty', memberId: 'selene' },
          ],
        },
      ],
    }),
  };
  const mapChests = [
    {
      mapId: 'plains',
      mapName: '清风平原',
      objectName: 'chest_plains_1',
      itemId: 'herb',
      count: 2,
    },
  ];

  it('汇总初始状态、对话、演出步骤、遭遇、机关、任务、规则与宝箱来源', () => {
    const sources = buildFlagSources({
      content,
      entries: listCutsceneEntries(Object.values(cutscenes)),
      links,
      mapChests,
    });

    expect(sources.node_flag?.[0]).toMatchObject({
      kind: 'dialogue',
      kindLabel: '对话',
      label: '对话「村长」节点 route',
      value: true,
      href: dialogueHref(links, 'elder', 'route'),
      path: 'dialogues.elder.nodes.route.effects[0]',
    });
    expect(sources.choice_flag?.[0]).toMatchObject({
      kind: 'dialogue',
      value: false,
    });
    // 同一节点的 setFlag 与 joinParty 合并为一条来源
    expect(sources.joined_hero).toHaveLength(1);
    expect(sources.joined_hero?.[0]?.value).toBe(true);
    expect(sources.only_condition).toBeUndefined();

    expect(sources.boss_flag).toHaveLength(1);
    expect(sources.boss_flag?.[0]).toMatchObject({
      kind: 'encounter',
      label: '遭遇「boss」胜利旗帜 / 效果',
      value: true,
    });
    expect(sources.effect_flag?.[0]).toMatchObject({
      kind: 'encounter',
      value: false,
    });
    expect(sources.puzzle_flag?.[0]).toMatchObject({
      kind: 'puzzle',
      label: '机关「月蚀符文」完成',
      value: true,
    });
    expect(sources['quest_completed:main']?.[0]).toMatchObject({
      kind: 'quest',
      href: questHref(links, 'main'),
      value: true,
    });
    expect(sources.initial_flag?.[0]).toMatchObject({
      kind: 'initial',
      value: true,
    });
    expect(sources.off_flag?.[0]).toMatchObject({
      kind: 'initial',
      value: false,
    });
    expect(sources.new_game_plus?.[0]?.kind).toBe('system');
    expect(sources.step_flag?.[0]).toMatchObject({
      kind: 'cutscene',
      label: '演出「步骤来源」第 1 步',
      stepIndex: 0,
      href: cutsceneHref(links, 'step_source'),
      value: true,
    });
    expect(sources.joined_selene?.[0]?.kind).toBe('cutscene');
    expect(sources['chest:chest_plains_1']?.[0]).toMatchObject({
      kind: 'map-chest',
      label: '地图「清风平原」宝箱 chest_plains_1',
      href: mapObjectHref(links, 'plains', 'chest_plains_1'),
      value: true,
    });
    expect(sources['chest:chest_plains_1']?.[0]?.detail).toContain('药草');
  });

  it('条件与解锁标记不计入生产来源（配方/伙伴/成就条件）', () => {
    const conditionalContent = makeContent({
      dialogues: {},
      achievements: [
        {
          id: 'need_flag',
          title: '需要旗帜',
          description: '',
          condition: { type: 'flag', flag: 'condition_only' },
        },
      ],
      companions: {
        pet: {
          id: 'pet',
          name: '宠物',
          description: '',
          icon: 'i',
          unlockFlag: 'condition_only',
        },
      },
      recipes: {
        recipe: {
          id: 'recipe',
          name: '配方',
          description: '',
          output: { itemId: 'herb', count: 1 },
          materials: [],
          unlockFlag: 'condition_only',
        },
      },
    });
    const sources = buildFlagSources({
      content: conditionalContent,
      entries: [],
      links,
    });
    expect(sources.condition_only).toBeUndefined();
  });
});

describe('触发器来源分析', () => {
  const dialogues: Record<string, DialogueDef> = {
    elder: {
      id: 'elder',
      entry: 'route',
      speaker: '村长',
      nodes: {
        route: {
          text: '路线',
          effects: [{ type: 'setFlag', flag: 'source_flag' }],
          choices: [
            {
              label: '关闭',
              effects: [{ type: 'setFlag', flag: 'false_only', value: false }],
            },
          ],
        },
      },
    },
  };
  const achievements: AchievementDef[] = [
    {
      id: 'ach',
      title: '成就一',
      description: '',
      condition: {
        type: 'all',
        conditions: [
          { type: 'flag', flag: 'source_flag' },
          { type: 'quest', questId: 'main', status: 'completed' },
        ],
      },
    },
  ];
  const content = makeContent({
    dialogues,
    achievements,
    maps: { plains: mapMeta('plains', '清风平原') },
    quests: {
      main: {
        id: 'main',
        title: '月之泪',
        summary: '',
        kind: 'main',
        stages: [{ objective: 'x' }],
      },
    },
  });
  const index = buildCutsceneReferenceIndex({
    content,
    cutscenes: {},
    links,
  });
  const context = {
    flagSources: index.flagSources,
    achievementInfo: index.achievementInfo,
    maps: [{ id: 'plains', name: '清风平原' }],
    links,
  };

  it('分析 flag/achievement/enter-map/manual 的状态、来源、依赖与问题', () => {
    const def = makeCutscene('demo', {
      triggers: [
        { type: 'flag', flag: 'source_flag' },
        { type: 'flag', flag: 'never_set' },
        { type: 'flag', flag: 'false_only' },
        { type: 'achievement', achievementId: 'ach' },
        { type: 'achievement', achievementId: 'missing_ach' },
        { type: 'enter-map', mapId: 'plains' },
        { type: 'enter-map', mapId: 'nowhere' },
        { type: 'manual' },
      ],
    });
    const provenance = buildTriggerProvenance(def, context, {
      cutsceneKey: 'demo',
    });
    expect(provenance).toHaveLength(8);

    expect(provenance[0]).toMatchObject({
      status: 'ok',
      type: 'flag',
      summary: '找到 1 处设置来源',
    });
    expect(provenance[0]?.sources[0]?.href).toBe(
      dialogueHref(links, 'elder', 'route'),
    );

    expect(provenance[1]).toMatchObject({ status: 'warning' });
    expect(provenance[1]?.issues[0]).toMatchObject({
      severity: 'warning',
      path: 'cutscenes.demo.triggers[1].flag',
    });
    expect(provenance[1]?.issues[0]?.message).toContain('未找到设置来源');

    expect(provenance[2]?.status).toBe('warning');
    expect(provenance[2]?.issues[0]?.message).toContain('期望值 true');

    expect(provenance[3]).toMatchObject({ status: 'ok' });
    expect(provenance[3]?.achievement).toMatchObject({
      id: 'ach',
      title: '成就一',
      exists: true,
      href: achievementHref(links, 'ach'),
      conditionSummary: '同时满足：旗帜 source_flag 且 任务 main 已完成',
    });
    expect(provenance[3]?.achievement?.dependencyFlags).toEqual([
      {
        flag: 'source_flag',
        sources: provenance[0]?.sources ?? [],
      },
    ]);

    expect(provenance[4]).toMatchObject({ status: 'error' });
    expect(provenance[4]?.achievement?.exists).toBe(false);
    expect(provenance[4]?.issues[0]).toMatchObject({
      severity: 'error',
      path: 'cutscenes.demo.triggers[4].achievementId',
      message: '成就触发器引用了不存在的成就：missing_ach',
    });

    expect(provenance[5]).toMatchObject({ status: 'ok' });
    expect(provenance[5]?.map).toEqual({
      id: 'plains',
      name: '清风平原',
      exists: true,
      href: mapHref(links, 'plains'),
    });

    expect(provenance[6]).toMatchObject({ status: 'error' });
    expect(provenance[6]?.map).toMatchObject({ exists: false });
    expect(provenance[6]?.issues[0]?.message).toContain(
      '地图触发器引用了不存在的地图',
    );

    expect(provenance[7]).toMatchObject({
      status: 'manual',
      summary: '手动触发，仅通过 playCutscene / 调试钩子播放',
      sources: [],
      issues: [],
    });

    const issues = collectTriggerProvenanceIssues(provenance);
    expect(issues.some((issue) => issue.severity === 'warning')).toBe(true);
    expect(issues.some((issue) => issue.severity === 'error')).toBe(true);
  });

  it('检查空旗标、空成就与空地图字段', () => {
    const def = makeCutscene('empty', {
      triggers: [
        { type: 'flag', flag: '  ', value: 'yes' as unknown as boolean },
        { type: 'achievement', achievementId: '' },
        { type: 'enter-map', mapId: ' ' },
      ],
    });
    const provenance = buildTriggerProvenance(def, context, {
      cutsceneKey: 'empty',
    });
    expect(provenance[0]?.status).toBe('error');
    expect(provenance[0]?.issues.map((issue) => issue.message)).toEqual([
      '旗帜触发器缺少 flag',
      '旗帜触发器的 value 必须是布尔值',
    ]);
    expect(provenance[1]?.issues[0]?.message).toBe('成就触发器缺少 achievementId');
    expect(provenance[2]?.issues[0]?.message).toBe('地图触发器缺少 mapId');
  });

  it('引用索引整合触发器来源问题与悬空引用的 warning', () => {
    const cutscenes = {
      demo: makeCutscene('demo', {
        triggers: [{ type: 'flag', flag: 'unproduced_flag' }],
        steps: [
          {
            type: 'text',
            text: '播放不存在',
            effects: [{ type: 'playCutscene', cutsceneId: 'ghost' }],
          },
        ],
      }),
    };
    const built = buildCutsceneReferenceIndex({
      content: makeContent(),
      cutscenes,
      links,
    });
    expect(built.triggerProvenance.demo?.[0]?.status).toBe('warning');
    expect(built.issues).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        path: 'cutscenes.demo.triggers[0].flag',
      }),
    );
    expect(built.issues).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        path: 'cutscenes.demo.steps[0].effects[0]',
        message: 'playCutscene 引用了不存在的剧情演出：ghost',
      }),
    );
  });
});

describe('成就条件摘要与信息索引', () => {
  it('递归描述 all/any 条件并收集条件旗帜', () => {
    expect(
      describeAchievementCondition({
        type: 'all',
        conditions: [
          { type: 'flag', flag: 'a', value: false },
          { type: 'any', conditions: [{ type: 'custom', key: 'k' }, { type: 'item', itemId: 'herb', count: 2 }] },
        ],
      }),
    ).toBe('同时满足：旗帜 a = false 且 任一满足：自定义条件 k 或 持有 herb ×2');

    const info = buildAchievementInfoIndex(
      [
        {
          id: 'nested',
          title: '嵌套成就',
          description: '',
          condition: {
            type: 'all',
            conditions: [
              { type: 'flag', flag: 'f1' },
              { type: 'any', conditions: [{ type: 'flag', flag: 'f2' }, { type: 'flag', flag: 'f1' }] },
            ],
          },
        },
      ],
      links,
    );
    expect(info.nested).toMatchObject({
      id: 'nested',
      title: '嵌套成就',
      flags: ['f1', 'f2'],
      href: achievementHref(links, 'nested'),
    });
  });
});

describe('步骤 effects 引用摘要', () => {
  const references = baseReferences({
    flags: ['door_open'],
    maps: [{ id: 'forest', name: '森林' }],
    items: [
      { id: 'herb', name: '药草' },
      { id: 'potion', name: '回复药' },
    ],
    cutscenes: [{ id: 'target', name: '目标演出' }],
    puzzles: [{ id: 'gate', name: '月蚀符文' }],
  });

  it('按类型聚合物品/任务/旗帜等并附带步骤序号与编辑器深链', () => {
    const def = makeCutscene('demo', {
      steps: [
        {
          type: 'text',
          text: '步骤一',
          effects: [
            { type: 'giveItem', itemId: 'herb', count: 2 },
            { type: 'takeItem', itemId: 'potion', count: 1 },
            { type: 'setFlag', flag: 'door_open' },
            { type: 'completeQuest', questId: 'main' },
            { type: 'notify', text: '完成' },
          ],
        },
        {
          type: 'text',
          text: '步骤二',
          effects: [
            { type: 'giveItem', itemId: 'herb', count: 1 },
            { type: 'warp', mapId: 'forest', spawn: 'from_plains' },
            { type: 'playCutscene', cutsceneId: 'target' },
            { type: 'joinParty', memberId: 'hero' },
            { type: 'startBattle', encounterId: 'boss' },
            { type: 'openShop', shopId: 'shop' },
            { type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'sun' },
            { type: 'giveGold', amount: 10 },
          ],
        },
        { type: 'wait', duration: 100 },
      ],
    });
    const summary = summarizeCutsceneEffects(def, { references, links });
    expect(summary.totalEffects).toBe(13);
    expect(summary.stepsWithEffects).toBe(2);

    const herb = summary.entries.find(
      (entry) => entry.kind === 'item' && entry.id === 'herb',
    );
    expect(herb).toMatchObject({
      kindLabel: '物品',
      label: '药草（herb）',
      detail: '给予 ×2 / 给予 ×1',
      stepIndexes: [0, 1],
      href: 'http://localhost:5179/?kind=items&id=herb',
    });
    expect(
      summary.entries.find((entry) => entry.kind === 'flag' && entry.id === 'door_open'),
    ).toMatchObject({ label: 'door_open', detail: '= true', stepIndexes: [0] });
    expect(
      summary.entries.find((entry) => entry.kind === 'quest' && entry.id === 'main'),
    ).toMatchObject({
      label: '月之泪（main）',
      detail: '完成任务',
      href: 'http://localhost:5178/?id=main',
    });
    expect(
      summary.entries.find((entry) => entry.kind === 'map' && entry.id === 'forest'),
    ).toMatchObject({
      label: '森林（forest）',
      detail: '出生点 from_plains',
      href: 'http://localhost:5175/?map=forest',
    });
    expect(
      summary.entries.find(
        (entry) => entry.kind === 'cutscene' && entry.id === 'target',
      ),
    ).toMatchObject({
      label: '目标演出（target）',
      href: 'http://localhost:5181/?id=target',
    });
    expect(
      summary.entries.find(
        (entry) => entry.kind === 'puzzle' && entry.id === 'gate:sun',
      ),
    ).toMatchObject({
      label: '机关「月蚀符文」/ 开关 sun',
      detail: '切换开关 sun',
    });
    expect(summary.entries).toHaveLength(10);
    expect(summary.otherEffects).toEqual([
      { type: 'giveGold', label: '给予金币', count: 1, stepIndexes: [1] },
      { type: 'notify', label: '提示消息', count: 1, stepIndexes: [0] },
    ]);
  });

  it('空演出返回空摘要', () => {
    expect(summarizeCutsceneEffects(undefined, { references, links })).toEqual({
      entries: [],
      otherEffects: [],
      totalEffects: 0,
      stepsWithEffects: 0,
    });
    expect(
      summarizeCutsceneEffects(makeCutscene('empty'), { references, links }),
    ).toMatchObject({ entries: [], totalEffects: 0 });
  });
});

describe('本地编辑状态合并与引用校验', () => {
  const localCutscenes = [
    makeCutscene('demo', {
      title: '示例演出',
      steps: [
        {
          type: 'text',
          text: '本地步骤',
          effects: [
            { type: 'setFlag', flag: 'new_flag' },
            { type: 'joinParty', memberId: 'hero' },
            { type: 'playCutscene', cutsceneId: 'target' },
          ],
        },
      ],
    }),
  ];

  it('augmentCutsceneReferences 补充本地步骤旗帜并更新演出选项', () => {
    const augmented = augmentCutsceneReferences(baseReferences(), localCutscenes);
    expect(augmented.flags).toEqual(['joined_hero', 'new_flag', 'old_flag']);
    expect(augmented.cutscenes).toEqual([{ id: 'demo', name: '示例演出' }]);
    expect(augmented.items).toEqual(baseReferences().items);
  });

  it('合并本地步骤旗帜来源并移除过期演出来源', () => {
    const dialogueSource = {
      kind: 'dialogue' as const,
      kindLabel: '对话',
      label: '对话「村长」节点 route',
      value: true,
      href: 'http://localhost:5176/?dialogue=elder&node=route',
      path: 'dialogues.elder.nodes.route.effects[0]',
    };
    const staleSource = {
      kind: 'cutscene' as const,
      kindLabel: '演出步骤',
      label: '演出「旧演出」第 1 步',
      value: true,
      path: 'cutscenes.old.steps[0].effects[0]',
    };
    const base: FlagSourceIndex = {
      keep: [dialogueSource],
      stale: [staleSource],
      both: [dialogueSource, staleSource],
    };
    const merged = mergeLocalCutsceneFlagSources(base, localCutscenes, links);
    expect(merged.keep).toEqual([dialogueSource]);
    expect(merged.stale).toBeUndefined();
    // 旧演出来源被移除，仅保留对话来源
    expect(merged.both).toEqual([dialogueSource]);
    expect(merged.new_flag?.[0]).toMatchObject({
      kind: 'cutscene',
      label: '演出「示例演出」第 1 步',
      path: 'cutscenes.demo.steps[0].effects[0]',
      value: true,
    });
  });

  it('合并本地演出步骤引用，保留对话引用并移除旧步骤引用', () => {
    const dialogueUsage = {
      kind: 'dialogue-node' as const,
      kindLabel: '对话节点',
      label: '对话「村长」节点 route',
      dialogueId: 'elder',
      nodeId: 'route',
      path: 'dialogues.elder.nodes.route.effects[0]',
      editor: 'dialogue' as const,
      href: 'http://localhost:5176/?dialogue=elder&node=route',
    };
    const staleUsage = {
      kind: 'cutscene-step' as const,
      kindLabel: '演出步骤',
      label: '演出「旧演出」第 1 步',
      sourceCutsceneId: 'old',
      stepIndex: 0,
      path: 'cutscenes.old.steps[0].effects[0]',
    };
    const base = {
      intro: [dialogueUsage],
      old_target: [staleUsage],
    };
    const merged = mergeLocalCutsceneUsages(base, localCutscenes, links);
    expect(merged.intro).toEqual([dialogueUsage]);
    expect(merged.old_target).toBeUndefined();
    expect(merged.target?.[0]).toMatchObject({
      kind: 'cutscene-step',
      label: '演出「示例演出」第 1 步',
      sourceCutsceneId: 'demo',
      href: cutsceneHref(links, 'demo'),
    });
  });

  it('buildUnresolvedUsageIssues 只报告未知演出目标的引用', () => {
    const usage = {
      kind: 'dialogue-node' as const,
      kindLabel: '对话节点',
      label: '对话',
      dialogueId: 'elder',
      nodeId: 'route',
      path: 'dialogues.elder.nodes.route.effects[0]',
    };
    const issues = buildUnresolvedUsageIssues(
      { known: [usage], missing: [usage] },
      ['known'],
    );
    expect(issues).toEqual([
      {
        severity: 'warning',
        path: usage.path,
        message: 'playCutscene 引用了不存在的剧情演出：missing',
      },
    ]);
  });
});
