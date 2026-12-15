import { describe, expect, it } from 'vitest';

import {
  analyzeConditionProvenance,
  buildAchievementProvenance,
  collectConditionLeaves,
  cutscenesForAchievement,
  extractMapObjectSources,
  serializeAchievementProvenance,
} from '../src/lib/achievement-provenance';
import type {
  AchievementProvenanceInput,
  ProvenanceSource,
} from '../src/lib/achievement-provenance';
import {
  ACHIEVEMENT_EDITOR_URL,
  CUTSCENE_EDITOR_URL,
  DATA_EDITOR_URL,
  DIALOGUE_EDITOR_URL,
  MAP_EDITOR_URL,
  QUEST_EDITOR_URL,
} from '../src/lib/editor-links';

const fixtures: AchievementProvenanceInput = {
  dialogues: {
    intro: {
      id: 'intro',
      entry: 'start',
      nodes: {
        start: {
          text: '你好',
          condition: {
            flag: 'met_npc',
            itemId: 'herb',
            minItem: 2,
            killEnemyId: 'slime',
            minKills: 1,
            anyOf: [{ notFlag: 'locked_out' }],
          },
          effects: [
            { type: 'setFlag', flag: 'met_npc' },
            { type: 'giveItem', itemId: 'herb', count: 2 },
            { type: 'startQuest', questId: 'q1' },
            { type: 'startBattle', encounterId: 'enc_boss' },
          ],
          choices: [
            {
              label: '接受委托',
              condition: { questId: 'q1', questStatus: 'active' },
              effects: [
                { type: 'setFlag', flag: 'accepted' },
                { type: 'advanceQuest', questId: 'q1' },
                { type: 'giveItem', itemId: 'choice-item', count: 1 },
              ],
            },
          ],
        },
      },
    },
  },
  quests: {
    q1: {
      id: 'q1',
      title: '任务一',
      stages: [
        {
          objective: '完成目标',
          requirement: { type: 'flag', flag: 'met_npc', label: '条件' },
        },
        {
          objective: '交付药草',
          requirement: { type: 'item', itemId: 'herb', count: 2, label: '药草' },
        },
        {
          objective: '讨伐史莱姆',
          requirement: { type: 'kill', enemyId: 'slime', count: 2, label: '讨伐' },
        },
      ],
      rewards: { items: [{ itemId: 'reward-item', count: 2 }] },
    },
  },
  achievements: [
    {
      id: 'a1',
      title: '成就一',
      description: '',
      condition: {
        type: 'all',
        conditions: [
          { type: 'flag', flag: 'met_npc' },
          { type: 'quest', questId: 'q1', status: 'completed' },
        ],
      },
    },
  ],
  enemies: {
    slime: {
      id: 'slime',
      name: '史莱姆',
      drops: [{ itemId: 'herb', chance: 0.5 }],
    },
  },
  items: {
    herb: { id: 'herb', name: '药草' },
  },
  shops: {
    shop1: {
      id: 'shop1',
      name: '杂货店',
      items: [{ itemId: 'herb', stock: 5 }],
    },
  },
  recipes: {
    recipe1: {
      id: 'recipe1',
      name: '回复药配方',
      output: { itemId: 'potion', count: 1 },
      materials: [],
      unlockFlag: 'accepted',
    },
  },
  encounters: {
    enc_boss: {
      id: 'enc_boss',
      enemies: ['slime'],
      background: 'cave',
      boss: true,
      victoryFlag: 'slime_down',
      victoryEffects: [
        { type: 'setFlag', flag: 'slime_down' },
        { type: 'giveItem', itemId: 'trophy', count: 1 },
        { type: 'completeQuest', questId: 'q1' },
      ],
    },
  },
  puzzles: {
    p1: {
      id: 'p1',
      name: '月蚀机关',
      switches: [],
      description: '',
      solvedFlag: 'puzzle_done',
      rewards: { items: [{ itemId: 'elixir', count: 1 }] },
    },
  },
  companions: {
    c1: {
      id: 'c1',
      name: '星猫',
      icon: 'cat',
      unlockFlag: 'met_npc',
      unlockItemId: 'herb',
      favoriteItemId: 'herb',
      unlockQuestId: 'q1',
    },
  },
  cutscenes: {
    cs1: {
      id: 'cs1',
      title: '古树倒下',
      description: '测试演出',
      triggers: [
        { type: 'flag', flag: 'slime_down' },
        { type: 'achievement', achievementId: 'a1' },
      ],
      steps: [
        {
          type: 'text',
          text: '演出文本',
          effects: [
            { type: 'setFlag', flag: 'cs_flag' },
            { type: 'giveItem', itemId: 'cs-item', count: 1 },
            { type: 'startQuest', questId: 'q1' },
            { type: 'startBattle', encounterId: 'enc_boss' },
          ],
        },
      ],
    },
  },
  maps: [
    {
      id: 'map1',
      name: '地图一',
      width: 10,
      height: 10,
      safe: false,
      encounterRate: 1,
      encounters: [{ encounterId: 'enc_boss', weight: 1 }],
    },
  ],
  mapObjects: [
    {
      mapId: 'map1',
      objectName: 'chest_1',
      type: 'chest',
      properties: { itemId: 'chest-item', count: 2 },
    },
    {
      mapId: 'map1',
      objectName: 'npc_1',
      type: 'npc',
      properties: { hideFlag: 'slime_down' },
    },
    {
      mapId: 'map1',
      objectName: 'to_2',
      type: 'transition',
      properties: { requiresFlag: 'accepted' },
    },
  ],
  initial: {
    party: [],
    inventory: [{ itemId: 'herb', count: 3 }],
    gold: 0,
    mapId: 'map1',
    spawn: 'start',
    quests: ['q1'],
    flags: { start_flag: true, false_flag: false },
  },
  mainQuestId: 'q1',
};

function sourcesOf(
  index: Map<string, ProvenanceSource[]>,
  id: string,
): ProvenanceSource[] {
  return index.get(id) ?? [];
}

function producersOf(sources: ProvenanceSource[]): ProvenanceSource[] {
  return sources.filter((source) => source.role !== 'consumer');
}

function consumersOf(sources: ProvenanceSource[]): ProvenanceSource[] {
  return sources.filter((source) => source.role === 'consumer');
}

describe('achievement-provenance', () => {
  it('聚合旗帜生产者、消费位置与多种来源类型', () => {
    const provenance = buildAchievementProvenance(fixtures);

    const metNpc = sourcesOf(provenance.flagSources, 'met_npc');
    const metProducers = producersOf(metNpc);
    expect(metProducers).toHaveLength(1);
    expect(metProducers[0]).toMatchObject({
      kind: 'dialogue',
      detail: '设置旗帜 met_npc',
      href: `${DIALOGUE_EDITOR_URL}/?dialogue=intro&node=start`,
      location: { dialogueId: 'intro', nodeId: 'start', flag: 'met_npc' },
    });
    const metConsumers = consumersOf(metNpc);
    expect(metConsumers.some((source) => source.kind === 'quest' && source.location?.questId === 'q1')).toBe(true);
    expect(metConsumers.some((source) => source.kind === 'achievement' && source.location?.achievementId === 'a1')).toBe(true);
    expect(metConsumers.some((source) => source.kind === 'companion' && source.location?.companionId === 'c1')).toBe(true);
    expect(metConsumers.some((source) => source.kind === 'dialogue' && source.detail?.includes('节点条件'))).toBe(true);
    expect(metConsumers.some((source) => source.detail?.includes('locked_out'))).toBe(false);
    expect(sourcesOf(provenance.flagSources, 'locked_out')).toHaveLength(1);

    const slimeDown = sourcesOf(provenance.flagSources, 'slime_down');
    const slimeProducers = producersOf(slimeDown);
    expect(slimeProducers).toHaveLength(1);
    expect(slimeProducers[0]).toMatchObject({
      kind: 'encounter',
      label: '遭遇「enc_boss」胜利',
      location: { encounterId: 'enc_boss', flag: 'slime_down' },
    });
    const slimeConsumers = consumersOf(slimeDown);
    expect(slimeConsumers.some((source) => source.kind === 'cutscene' && source.href === `${CUTSCENE_EDITOR_URL}/?id=cs1`)).toBe(true);
    expect(slimeConsumers.some((source) => source.kind === 'map' && source.href === `${MAP_EDITOR_URL}/?map=map1&object=npc_1`)).toBe(true);

    const accepted = sourcesOf(provenance.flagSources, 'accepted');
    expect(producersOf(accepted)[0]).toMatchObject({
      kind: 'dialogue',
      label: '对话「intro」节点 start · 选项「接受委托」',
      location: { dialogueId: 'intro', nodeId: 'start', choiceIndex: 0, flag: 'accepted' },
    });
    const acceptedConsumers = consumersOf(accepted);
    expect(acceptedConsumers.some((source) => source.kind === 'recipe' && source.href === `${DATA_EDITOR_URL}/?kind=recipes&id=recipe1`)).toBe(true);
    expect(acceptedConsumers.some((source) => source.kind === 'map' && source.href === `${MAP_EDITOR_URL}/?map=map1&object=to_2`)).toBe(true);

    const startFlag = sourcesOf(provenance.flagSources, 'start_flag');
    expect(producersOf(startFlag)).toEqual([
      expect.objectContaining({ kind: 'initial', detail: '初始已设置旗帜 start_flag' }),
    ]);
    expect(sourcesOf(provenance.flagSources, 'false_flag')).toHaveLength(0);
    expect(producersOf(sourcesOf(provenance.flagSources, 'puzzle_done'))[0]?.kind).toBe('puzzle');
    expect(producersOf(sourcesOf(provenance.flagSources, 'cs_flag'))[0]).toMatchObject({
      kind: 'cutscene',
      href: `${CUTSCENE_EDITOR_URL}/?id=cs1`,
      location: { cutsceneId: 'cs1', stepIndex: 0, flag: 'cs_flag' },
    });
  });

  it('聚合物品获取来源、敌人出现遭遇、任务启动来源与成就触发演出', () => {
    const provenance = buildAchievementProvenance(fixtures);

    const herb = sourcesOf(provenance.itemSources, 'herb');
    const herbProducers = producersOf(herb);
    expect(herbProducers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'initial',
          detail: '初始携带 药草（herb） ×3',
        }),
        expect.objectContaining({
          kind: 'dialogue',
          location: { dialogueId: 'intro', nodeId: 'start', itemId: 'herb' },
        }),
        expect.objectContaining({
          kind: 'enemy',
          label: '敌人「史莱姆」掉落',
          href: `${DATA_EDITOR_URL}/?kind=enemies&id=slime`,
          location: { enemyId: 'slime', itemId: 'herb' },
        }),
        expect.objectContaining({
          kind: 'shop',
          label: '商店「杂货店」',
          href: `${DATA_EDITOR_URL}/?kind=shops&id=shop1`,
          location: { shopId: 'shop1', itemId: 'herb' },
        }),
      ]),
    );
    const herbConsumers = consumersOf(herb);
    expect(herbConsumers.some((source) => source.kind === 'companion' && source.location?.companionId === 'c1')).toBe(true);
    expect(
      herbConsumers.some(
        (source) =>
          source.kind === 'quest' &&
          source.location?.questId === 'q1' &&
          source.detail?.includes('阶段目标'),
      ),
    ).toBe(true);
    expect(
      herbConsumers.some(
        (source) =>
          source.kind === 'dialogue' &&
          source.location?.dialogueId === 'intro' &&
          source.detail?.includes('节点条件'),
      ),
    ).toBe(true);
    expect(producersOf(sourcesOf(provenance.itemSources, 'potion'))[0]).toMatchObject({
      kind: 'recipe',
      href: `${DATA_EDITOR_URL}/?kind=recipes&id=recipe1`,
      location: { recipeId: 'recipe1', itemId: 'potion' },
    });
    expect(producersOf(sourcesOf(provenance.itemSources, 'reward-item'))[0]).toMatchObject({
      kind: 'quest',
      href: `${QUEST_EDITOR_URL}/?id=q1`,
      location: { questId: 'q1', itemId: 'reward-item' },
    });
    expect(producersOf(sourcesOf(provenance.itemSources, 'chest-item'))[0]).toMatchObject({
      kind: 'map',
      href: `${MAP_EDITOR_URL}/?map=map1&object=chest_1`,
      location: { mapId: 'map1', objectName: 'chest_1', itemId: 'chest-item' },
    });
    expect(producersOf(sourcesOf(provenance.itemSources, 'elixir'))[0]?.kind).toBe('puzzle');
    expect(producersOf(sourcesOf(provenance.itemSources, 'trophy'))[0]?.kind).toBe('encounter');

    const slimeEnemies = sourcesOf(provenance.enemySources, 'slime');
    expect(slimeEnemies.map((source) => source.kind)).toEqual(
      expect.arrayContaining(['encounter', 'dialogue', 'cutscene', 'map']),
    );
    expect(
      slimeEnemies.find(
        (source) => source.kind === 'dialogue' && source.role !== 'consumer',
      ),
    ).toMatchObject({
      href: `${DIALOGUE_EDITOR_URL}/?dialogue=intro&node=start`,
      detail: '触发战斗 enc_boss',
      location: { enemyId: 'slime', encounterId: 'enc_boss' },
    });
    const slimeConsumers = consumersOf(slimeEnemies);
    expect(
      slimeConsumers.some(
        (source) =>
          source.kind === 'dialogue' &&
          source.location?.nodeId === 'start' &&
          source.detail?.includes('需要击杀'),
      ),
    ).toBe(true);
    expect(
      slimeConsumers.some(
        (source) =>
          source.kind === 'quest' &&
          source.location?.questId === 'q1' &&
          source.detail?.includes('阶段目标'),
      ),
    ).toBe(true);
    expect(slimeEnemies.find((source) => source.kind === 'cutscene')).toMatchObject({
      href: `${CUTSCENE_EDITOR_URL}/?id=cs1`,
      detail: '触发战斗 enc_boss',
      location: { cutsceneId: 'cs1', stepIndex: 0, enemyId: 'slime' },
    });
    expect(slimeEnemies.find((source) => source.kind === 'map')).toMatchObject({
      label: '地图「地图一」遭遇表',
      href: `${MAP_EDITOR_URL}/?map=map1`,
      location: { mapId: 'map1', encounterId: 'enc_boss', enemyId: 'slime' },
    });

    const q1 = sourcesOf(provenance.questSources, 'q1');
    const q1Producers = producersOf(q1);
    expect(q1Producers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'initial', label: '初始任务 · initial.quests' }),
        expect.objectContaining({ kind: 'initial', label: '规则 · mainQuestId' }),
        expect.objectContaining({
          kind: 'dialogue',
          detail: '开始任务 任务一（q1）',
          href: `${DIALOGUE_EDITOR_URL}/?dialogue=intro&node=start`,
        }),
        expect.objectContaining({
          kind: 'dialogue',
          detail: '推进任务 任务一（q1）',
        }),
        expect.objectContaining({
          kind: 'encounter',
          detail: '胜利后完成任务 任务一（q1）',
        }),
        expect.objectContaining({
          kind: 'cutscene',
          detail: '开始任务 任务一（q1）',
          location: { cutsceneId: 'cs1', stepIndex: 0, questId: 'q1' },
        }),
      ]),
    );
    const q1Consumers = consumersOf(q1);
    expect(q1Consumers.some((source) => source.kind === 'achievement' && source.location?.achievementId === 'a1')).toBe(true);
    expect(q1Consumers.some((source) => source.kind === 'companion' && source.location?.companionId === 'c1')).toBe(true);
    expect(q1Consumers.some((source) => source.kind === 'dialogue' && source.location?.choiceIndex === 0)).toBe(true);

    const triggered = provenance.cutscenesByAchievement.get('a1') ?? [];
    expect(triggered).toHaveLength(1);
    expect(triggered[0]).toMatchObject({ id: 'cs1', title: '古树倒下' });
    expect(cutscenesForAchievement(provenance, 'a1').map((cutscene) => cutscene.id)).toEqual(['cs1']);
    expect(cutscenesForAchievement(provenance, 'missing')).toEqual([]);

    const serialized = serializeAchievementProvenance(provenance);
    expect(serialized.cutscenesByAchievement.a1?.[0]?.id).toBe('cs1');
    expect(cutscenesForAchievement(serialized, 'a1')).toHaveLength(1);
    expect(serialized.flagSources.met_npc?.length).toBe(
      sourcesOf(provenance.flagSources, 'met_npc').length,
    );
  });

  it('从 Tiled JSON 提取地图对象并容错畸形输入', () => {
    const objects = extractMapObjectSources(
      {
        layers: [
          { type: 'tilelayer' },
          {
            type: 'objectgroup',
            objects: [
              {
                name: 'chest_1',
                type: 'chest',
                properties: [
                  { name: 'itemId', value: 'herb' },
                  { name: 'count', value: 2 },
                ],
              },
              {
                name: 'npc_1',
                type: 'npc',
                properties: [{ name: 'hideFlag', value: 'met_npc' }],
              },
              { type: 'transition', properties: { requiresFlag: 'accepted' } },
            ],
          },
        ],
      },
      'map1',
      '地图一',
    );
    expect(objects).toEqual([
      {
        mapId: 'map1',
        mapName: '地图一',
        objectName: 'chest_1',
        type: 'chest',
        properties: { itemId: 'herb', count: 2 },
      },
      {
        mapId: 'map1',
        mapName: '地图一',
        objectName: 'npc_1',
        type: 'npc',
        properties: { hideFlag: 'met_npc' },
      },
      {
        mapId: 'map1',
        mapName: '地图一',
        objectName: 'transition_3',
        type: 'transition',
        properties: { requiresFlag: 'accepted' },
      },
    ]);
    expect(extractMapObjectSources(null, 'map1')).toEqual([]);
    expect(extractMapObjectSources({ layers: 'bad' }, 'map1')).toEqual([]);

    const empty = buildAchievementProvenance({});
    expect(empty.flagSources.size).toBe(0);
    expect(empty.itemSources.size).toBe(0);
    expect(empty.enemySources.size).toBe(0);
    expect(empty.questSources.size).toBe(0);
    expect(empty.cutscenesByAchievement.size).toBe(0);
  });

  it('递归分析叶子来源并在缺失时给出不阻止保存的 warning', () => {
    const provenance = buildAchievementProvenance(fixtures);
    const condition = {
      type: 'all',
      conditions: [
        { type: 'flag', flag: 'met_npc' },
        { type: 'flag', flag: 'missing_flag' },
        { type: 'flag', flag: 'never_set', value: false },
        { type: 'item', itemId: 'herb', count: 1 },
        { type: 'item', itemId: 'ghost-item', count: 1 },
        { type: 'kill', enemyId: 'slime', count: 1 },
        { type: 'kill', enemyId: 'ghost-enemy', count: 1 },
        { type: 'quest', questId: 'q1', status: 'completed' },
        { type: 'quest', questId: 'ghost-quest', status: 'active' },
        { type: 'custom', key: 'runtime_key' },
        { type: 'flag', flag: '' },
      ],
    };
    const analysis = analyzeConditionProvenance(condition, provenance, {
      questIds: ['q1'],
    });

    expect(analysis.leaves.map((leaf) => leaf.path)).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
    ]);
    expect(analysis.leaves[0]).toMatchObject({
      status: 'ok',
      kind: 'flag',
      targetId: 'met_npc',
    });
    expect(analysis.leaves[0]?.sources).toHaveLength(1);
    expect(analysis.leaves[0]?.consumers.length).toBeGreaterThan(0);

    expect(analysis.leaves[1]?.status).toBe('missing');
    expect(analysis.leaves[1]?.warning).toContain('missing_flag');
    expect(analysis.leaves[1]?.warning).toContain('setFlag');
    expect(analysis.leaves[2]?.status).toBe('missing');
    expect(analysis.leaves[2]?.warning).toContain('未设置');
    expect(analysis.leaves[3]).toMatchObject({ status: 'ok', kind: 'item' });
    expect(analysis.leaves[3]?.sources.some((source) => source.role === 'consumer')).toBe(false);
    expect(analysis.leaves[3]?.consumers.some((source) => source.kind === 'companion')).toBe(true);
    expect(analysis.leaves[3]?.consumers.some((source) => source.kind === 'quest')).toBe(true);
    expect(analysis.leaves[4]?.status).toBe('missing');
    expect(analysis.leaves[5]).toMatchObject({ status: 'ok', kind: 'kill' });
    expect(analysis.leaves[5]?.sources.some((source) => source.role === 'consumer')).toBe(false);
    expect(analysis.leaves[5]?.consumers.some((source) => source.kind === 'quest')).toBe(true);
    expect(analysis.leaves[5]?.consumers.some((source) => source.kind === 'dialogue')).toBe(true);
    expect(analysis.leaves[6]?.status).toBe('missing');
    expect(analysis.leaves[7]).toMatchObject({ status: 'ok', definitionExists: true });
    expect(analysis.leaves[7]?.sources.length).toBeGreaterThan(0);
    expect(analysis.leaves[8]).toMatchObject({ status: 'missing', definitionExists: false });
    expect(analysis.leaves[8]?.warning).toContain('未在 quests.json');
    expect(analysis.leaves[9]).toMatchObject({ status: 'dynamic', kind: 'custom' });
    expect(analysis.leaves[9]?.note).toContain('自定义键');
    expect(analysis.leaves[10]).toMatchObject({ status: 'empty', kind: 'flag' });
    expect(analysis.missingCount).toBe(5);
    expect(analysis.resolvedCount).toBe(4);
    expect(analysis.dynamicCount).toBe(1);
    expect(analysis.warnings).toHaveLength(5);

    const serialized = serializeAchievementProvenance(provenance);
    const serializedAnalysis = analyzeConditionProvenance(
      { type: 'flag', flag: 'met_npc' },
      serialized,
      { questIds: new Set(['q1']) },
    );
    expect(serializedAnalysis.leaves[0]?.status).toBe('ok');
    expect(serializedAnalysis.leaves[0]?.sources).toHaveLength(1);

    expect(collectConditionLeaves({ type: 'all', conditions: [] })).toEqual([]);
    expect(
      collectConditionLeaves({
        type: 'any',
        conditions: [{ type: 'flag', flag: 'a' }, { type: 'all', conditions: [] }],
      }),
    ).toEqual([{ path: '0', condition: { type: 'flag', flag: 'a' } }]);
  });

  it('为来源生成可跳转的对应编辑器链接', () => {
    const provenance = buildAchievementProvenance(fixtures);
    const allSources: ProvenanceSource[] = [
      ...provenance.flagSources.values(),
      ...provenance.itemSources.values(),
      ...provenance.enemySources.values(),
      ...provenance.questSources.values(),
    ].flat();
    const hrefs = allSources.map((source) => source.href).filter(Boolean);
    expect(hrefs).toEqual(
      expect.arrayContaining([
        `${DIALOGUE_EDITOR_URL}/?dialogue=intro&node=start`,
        `${CUTSCENE_EDITOR_URL}/?id=cs1`,
        `${MAP_EDITOR_URL}/?map=map1&object=chest_1`,
        `${MAP_EDITOR_URL}/?map=map1&object=npc_1`,
        `${MAP_EDITOR_URL}/?map=map1`,
        `${QUEST_EDITOR_URL}/?id=q1`,
        `${DATA_EDITOR_URL}/?kind=shops&id=shop1`,
        `${DATA_EDITOR_URL}/?kind=recipes&id=recipe1`,
        `${DATA_EDITOR_URL}/?kind=enemies&id=slime`,
        `${ACHIEVEMENT_EDITOR_URL}/?id=a1`,
      ]),
    );
  });
});
