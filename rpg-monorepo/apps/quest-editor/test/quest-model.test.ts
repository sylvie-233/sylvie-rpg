import { describe, expect, it } from 'vitest';

import type { AchievementDef, DialogueDef } from '@sylvie/types';

import {
  augmentQuestReferences,
  createQuest,
  defaultRequirementLabel,
  duplicateStage,
  makeRequirement,
  moveStage,
  normalizeQuest,
  normalizeRequirement,
  parseQuestImport,
  reorderStage,
  requirementDisplayLabel,
  requirementKind,
  validateQuest,
  validateQuestIssues,
  validateQuestMap,
  validateQuestMapIssues,
} from '../src/lib/quest-model';
import { buildQuestFlowIndex } from '../src/lib/quest-model';
import type { QuestReferences } from '../src/lib/quest-model';

const references: QuestReferences = {
  items: [{ id: 'herb', name: '药草' }],
  enemies: [{ id: 'wolf', name: '野狼' }],
};

describe('任务编辑模型', () => {
  it('新建任务带默认阶段与奖励', () => {
    const quest = createQuest('demo');
    expect(quest).toMatchObject({
      id: 'demo',
      title: '新任务',
      kind: 'side',
      stages: [{ objective: '新阶段' }],
    });
  });

  it('保存前清理空白阶段与奖励并裁剪文本', () => {
    const quest = createQuest('demo');
    quest.title = '  测试  ';
    quest.stages = [{ objective: '  ' }, { objective: ' 目标 ' }];
    quest.rewards = { gold: -5, exp: 12.8, items: [{ itemId: ' herb ', count: 0 }] };
    const normalized = normalizeQuest(' demo ', quest);
    expect(normalized.id).toBe('demo');
    expect(normalized.title).toBe('测试');
    expect(normalized.stages).toEqual([{ objective: '目标' }]);
    expect(normalized.rewards).toEqual({ gold: 0, exp: 12, items: [{ itemId: 'herb', count: 1 }] });
  });

  it('校验任务 ID、阶段与引用', () => {
    const quest = createQuest('bad id!');
    quest.title = '';
    quest.stages = [
      {
        objective: '收集',
        requirement: { type: 'item', itemId: 'missing', count: 1, label: '材料' },
      },
      {
        objective: '讨伐',
        requirement: { type: 'kill', enemyId: 'wolf', count: 1, label: '野狼' },
      },
    ];
    quest.rewards = { items: [{ itemId: 'missing', count: 1 }] };
    const issues = validateQuest('bad id!', quest, references);
    expect(issues.some((issue) => issue.includes('ID'))).toBe(true);
    expect(issues.some((issue) => issue.includes('标题'))).toBe(true);
    expect(issues.some((issue) => issue.includes('物品不存在'))).toBe(true);
    expect(issues.some((issue) => issue.includes('奖励物品'))).toBe(true);
    expect(validateQuestMap({ ok: createQuest('ok') }, references)).toEqual([]);
  });

  it('阶段上下移动并在边界保持原样', () => {
    const stages = [{ objective: 'A' }, { objective: 'B' }, { objective: 'C' }];
    expect(moveStage(stages, 1, -1).map((stage) => stage.objective)).toEqual(['B', 'A', 'C']);
    expect(moveStage(stages, 0, -1)).toBe(stages);
    expect(moveStage(stages, 2, 1)).toBe(stages);
  });

  it('条件类型互转', () => {
    expect(requirementKind(undefined)).toBe('none');
    expect(makeRequirement('flag')).toEqual({ type: 'flag', flag: '', label: '' });
    expect(makeRequirement('item')).toEqual({
      type: 'item',
      itemId: '',
      count: 1,
      label: '',
    });
    expect(makeRequirement('none')).toBeUndefined();
  });

  it('汇总任务在对话与成就中的引用位置', () => {
    const quests = { main: createQuest('main'), side: createQuest('side') };
    const dialogues: Record<string, DialogueDef> = {
      elder: {
        id: 'elder',
        entry: 'start',
        nodes: {
          start: {
            text: 'hi',
            effects: [{ type: 'startQuest', questId: 'main' }],
            choices: [
              {
                label: 'ok',
                effects: [{ type: 'completeQuest', questId: 'side' }],
              },
            ],
          },
          route: {
            text: '',
            condition: { questId: 'main', questStatus: 'active' },
            next: 'start',
          },
        },
      },
    };
    const achievements: AchievementDef[] = [
      {
        id: 'done',
        title: '完成',
        description: '',
        condition: { type: 'all', conditions: [{ type: 'quest', questId: 'main', status: 'completed' }] },
      },
    ];
    const flow = buildQuestFlowIndex(quests, dialogues, achievements);
    expect(flow.main?.dialogues.map((link) => link.kind)).toEqual(['start', 'condition']);
    expect(flow.main?.achievements).toEqual([{ id: 'done', title: '完成' }]);
    expect(flow.side?.dialogues.map((link) => link.kind)).toEqual(['complete']);
    expect(flow.side?.achievements).toEqual([]);
  });

  it('阶段支持复制与拖拽重排', () => {
    const stages = [
      { objective: 'A', requirement: { type: 'flag' as const, flag: 'a', label: '' } },
      { objective: 'B' },
      { objective: 'C' },
    ];
    const duplicated = duplicateStage(stages, 0);
    expect(duplicated.map((stage) => stage.objective)).toEqual(['A', 'A（副本）', 'B', 'C']);
    expect(duplicated[1]?.requirement).toEqual(stages[0]?.requirement);
    expect(reorderStage(stages, 2, 0).map((stage) => stage.objective)).toEqual(['C', 'A', 'B']);
    expect(reorderStage(stages, -1, 0)).toBe(stages);
    expect(reorderStage(stages, 0, 0)).toBe(stages);
    expect(duplicateStage(stages, 9)).toBe(stages);
  });

  it('normalizeRequirement 容错非法类型与数量，不产生 NaN', () => {
    expect(normalizeRequirement(null)).toBeUndefined();
    expect(normalizeRequirement({ type: 'unknown', count: 2 })).toBeUndefined();
    expect(normalizeRequirement({ type: 'item', itemId: 123, count: 'abc', label: null })).toEqual({
      type: 'item',
      itemId: '',
      count: 1,
      label: '',
    });
    expect(normalizeRequirement({ type: 'kill', enemyId: 'wolf', count: Number.NaN })).toEqual({
      type: 'kill',
      enemyId: 'wolf',
      count: 1,
      label: '',
    });
    expect(normalizeRequirement({ type: 'item', itemId: 'herb', count: Infinity })).toEqual({
      type: 'item',
      itemId: 'herb',
      count: 1,
      label: '',
    });
    expect(normalizeRequirement({ type: 'kill', enemyId: 'wolf', count: -3 })).toEqual({
      type: 'kill',
      enemyId: 'wolf',
      count: 1,
      label: '',
    });
    expect(normalizeRequirement({ type: 'item', itemId: 'herb', count: 2.9 })).toEqual({
      type: 'item',
      itemId: 'herb',
      count: 2,
      label: '',
    });
    expect(normalizeRequirement({ type: 'flag', flag: 'met_elder', label: '见过村长' })).toEqual({
      type: 'flag',
      flag: 'met_elder',
      label: '见过村长',
    });
  });

  it('normalizeQuest 容错缺失字段、旧字段与畸形奖励', () => {
    expect(normalizeQuest('bad', null)).toEqual({
      id: 'bad',
      title: '',
      summary: '',
      kind: 'side',
      stages: [],
      rewards: { gold: 0, exp: 0, items: [] },
    });
    const normalized = normalizeQuest('legacy', {
      id: 'legacy',
      name: '旧任务',
      description: '旧简介',
      kind: 'unknown',
      stages: [
        { text: '旧目标', requirement: { type: 'weird' } },
        null,
        { objective: '  ' },
        {
          objective: '收集',
          requirement: { type: 'item', itemId: ' herb ', count: Number.NaN, label: 9 },
        },
      ],
      rewards: {
        gold: '10',
        exp: -2,
        items: [
          null,
          { itemId: ' herb ', count: Number.NaN },
          { itemId: '', count: 2 },
          { id: 'potion', count: 2.8 },
        ],
      },
    });
    expect(normalized.id).toBe('legacy');
    expect(normalized.title).toBe('旧任务');
    expect(normalized.summary).toBe('旧简介');
    expect(normalized.kind).toBe('side');
    expect(normalized.stages).toEqual([
      { objective: '旧目标' },
      { objective: '收集', requirement: { type: 'item', itemId: 'herb', count: 1, label: '' } },
    ]);
    expect(normalized.rewards).toEqual({
      gold: 0,
      exp: 0,
      items: [
        { itemId: 'herb', count: 1 },
        { itemId: 'potion', count: 2 },
      ],
    });
    expect(Number.isFinite(normalized.rewards?.gold)).toBe(true);
    expect(Number.isFinite(normalized.rewards?.exp)).toBe(true);
  });

  it('parseQuestImport 容错包装对象、数组、旧格式与畸形条目', () => {
    const wrapped = parseQuestImport({
      version: 1,
      quests: {
        main: {
          id: 'other',
          title: '主线',
          description: '旧简介',
          stages: [{ text: '旧目标' }],
        },
        broken: { title: '无阶段', stages: 'oops' },
        badEntry: 'not-an-object',
        invalidCondition: {
          title: '未知条件',
          stages: [
            { objective: '目标', requirement: { type: 'mystery' } },
            {
              objective: '数量非法',
              requirement: { type: 'item', itemId: 'herb', count: -2 },
            },
          ],
          rewards: { gold: -1, exp: 'x', items: [{ itemId: 'herb', count: 0 }] },
        },
      },
    });
    expect(wrapped.warnings.some((item) => item.includes('包装对象'))).toBe(true);
    expect(wrapped.issues.some((item) => item.includes('badEntry'))).toBe(true);
    expect(wrapped.quests.main?.title).toBe('主线');
    expect(wrapped.quests.main?.summary).toBe('旧简介');
    expect(wrapped.quests.main?.stages[0]?.objective).toBe('旧目标');
    expect(wrapped.warnings.some((item) => item.includes('id 字段'))).toBe(true);
    expect(wrapped.warnings.some((item) => item.includes('旧字段 description'))).toBe(true);
    expect(wrapped.warnings.some((item) => item.includes('旧字段 text'))).toBe(true);
    expect(wrapped.quests.broken?.stages).toEqual([]);
    expect(wrapped.quests.invalidCondition?.stages[0]?.requirement).toBeUndefined();
    expect(wrapped.quests.invalidCondition?.stages[1]?.requirement).toEqual({
      type: 'item',
      itemId: 'herb',
      count: 1,
      label: '',
    });
    expect(wrapped.warnings.some((item) => item.includes('数量非法'))).toBe(true);
    expect(wrapped.warnings.some((item) => item.includes('条件类型未知'))).toBe(true);

    const fromArray = parseQuestImport([
      { id: 'a', title: 'A', stages: [{ objective: '一' }] },
      { title: '缺少 ID' },
      { id: 'a', title: '重复', stages: [{ objective: '二' }] },
      null,
    ]);
    expect(Object.keys(fromArray.quests)).toEqual(['a']);
    expect(fromArray.issues.some((item) => item.includes('缺少任务 ID'))).toBe(true);
    expect(fromArray.issues.some((item) => item.includes('重复'))).toBe(true);
    expect(fromArray.issues.some((item) => item.includes('不是任务对象'))).toBe(true);

    expect(parseQuestImport([]).issues).toContain('任务 JSON 为空，没有可导入的任务');
    expect(parseQuestImport('oops').issues.length).toBeGreaterThan(0);
  });

  it('validateQuestIssues 校验数量、类型、奖励与空 label 警告', () => {
    const quest = createQuest('check');
    quest.stages = [
      {
        objective: '阶段一',
        requirement: { type: 'item', itemId: 'herb', count: 0, label: '' },
      },
      {
        objective: '阶段二',
        requirement: { type: 'kill', enemyId: 'wolf', count: 1.5, label: ' ' },
      },
      {
        objective: '阶段三',
        requirement: { type: 'flag', flag: 'unknown_flag', label: '旗帜' },
      },
      {
        objective: '阶段四',
        requirement: { type: 'weird' as unknown as 'flag', flag: 'x', label: 'x' },
      },
    ];
    quest.rewards = {
      gold: -1,
      exp: 1.5,
      items: [{ itemId: 'herb', count: 0 }],
    };
    const issues = validateQuestIssues('check', quest, {
      items: [{ id: 'herb', name: '药草' }],
      enemies: [{ id: 'wolf', name: '野狼' }],
      flags: ['known_flag'],
    });
    const messages = issues.map((issue) => issue.message);
    expect(messages.some((item) => item.includes('数量必须是有限正整数'))).toBe(true);
    expect(messages.some((item) => item.includes('条件类型无效'))).toBe(true);
    expect(messages.some((item) => item.includes('金币奖励'))).toBe(true);
    expect(messages.some((item) => item.includes('经验奖励'))).toBe(true);
    expect(messages.some((item) => item.includes('奖励物品 1 数量'))).toBe(true);
    expect(messages.some((item) => item.includes('条件说明（label）为空'))).toBe(true);
    const warning = issues.find((issue) => issue.message.includes('未知旗帜'));
    expect(warning?.severity).toBe('warning');
  });

  it('未知旗帜为 warning，任务完成旗帜与已知旗帜不告警', () => {
    const quest = createQuest('flag_ok');
    quest.stages = [
      {
        objective: '一',
        requirement: { type: 'flag', flag: 'known_flag', label: '已知' },
      },
      {
        objective: '二',
        requirement: { type: 'flag', flag: 'quest_completed:other', label: '前置' },
      },
    ];
    const base: QuestReferences = {
      items: [],
      enemies: [],
      flags: ['known_flag'],
    };
    const issues = validateQuestMapIssues(
      { flag_ok: quest, other: createQuest('other') },
      base,
    );
    expect(issues.some((issue) => issue.message.includes('未知旗帜'))).toBe(false);
    const augmented = augmentQuestReferences(base, { other: createQuest('other') });
    expect(augmented.flags).toContain('quest_completed:other');
    expect(augmented.flags).not.toContain('quest_completed:missing');
    const unknownIssues = validateQuestIssues(
      'flag_ok',
      {
        ...quest,
        stages: [
          {
            objective: '一',
            requirement: { type: 'flag', flag: 'mystery_flag', label: '未知' },
          },
        ],
      },
      base,
    );
    expect(unknownIssues.find((issue) => issue.message.includes('未知旗帜'))?.severity).toBe(
      'warning',
    );
  });

  it('条件说明与预览标签解析真实物品/敌人名并回退', () => {
    const itemRequirement = {
      type: 'item' as const,
      itemId: 'herb',
      count: 2,
      label: '',
    };
    const killRequirement = {
      type: 'kill' as const,
      enemyId: 'wolf',
      count: 3,
      label: '清除野狼',
    };
    const flagRequirement = {
      type: 'flag' as const,
      flag: 'met_elder',
      label: '',
    };
    expect(defaultRequirementLabel(itemRequirement, references)).toBe('药草');
    expect(requirementDisplayLabel(itemRequirement, references)).toBe('药草');
    expect(defaultRequirementLabel(killRequirement, references)).toBe('野狼');
    expect(requirementDisplayLabel(killRequirement, references)).toBe('清除野狼');
    expect(requirementDisplayLabel(flagRequirement, references)).toBe('met_elder');
    expect(
      requirementDisplayLabel(
        { type: 'item', itemId: 'missing', count: 1, label: '' },
        references,
      ),
    ).toBe('missing');
    expect(
      requirementDisplayLabel(
        { type: 'item', itemId: '', count: 1, label: '' },
        references,
      ),
    ).toBe('未选择物品');
    expect(
      requirementDisplayLabel(
        { type: 'kill', enemyId: '', count: 1, label: '' },
        references,
      ),
    ).toBe('未选择敌人');
  });
});

describe('任务阶段地图标记', () => {
  it('规范化保留合法标记并过滤缺失 mapId 的标记', () => {
    const normalized = normalizeQuest('marker_quest', {
      id: 'marker_quest',
      title: '带标记任务',
      kind: 'side',
      stages: [
        {
          objective: '前往村庄',
          marker: { mapId: 'village', x: 4.6, y: 7.2, label: ' 村口 ' },
        },
        { objective: '空标记', marker: { x: 1, y: 1 } },
      ],
      rewards: { gold: 0, exp: 0, items: [] },
    });
    expect(normalized.stages[0]?.marker).toEqual({
      mapId: 'village',
      x: 5,
      y: 7,
      label: '村口',
    });
    expect(normalized.stages[1]?.marker).toBeUndefined();
  });

  it('校验地图引用与坐标范围', () => {
    const base = createQuest('marker_check');
    base.stages = [
      {
        objective: '目标',
        marker: { mapId: 'village', x: 2, y: 2 },
      },
    ];
    const refs = {
      items: [],
      enemies: [],
      flags: [],
      maps: [{ id: 'village', name: '村庄', width: 6, height: 5 }],
    };
    expect(validateQuest('marker_check', base, refs)).toEqual([]);
    base.stages = [
      { objective: '目标', marker: { mapId: 'missing', x: 2, y: 2 } },
      { objective: '越界', marker: { mapId: 'village', x: 6, y: 5 } },
    ];
    const issues = validateQuest('marker_check', base, refs);
    expect(issues.some((issue) => issue.includes('地图标记引用了不存在的地图：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('地图标记坐标超出地图 village 范围'))).toBe(true);
  });
});
