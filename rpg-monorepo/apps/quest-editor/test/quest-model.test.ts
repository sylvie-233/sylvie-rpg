import { describe, expect, it } from 'vitest';

import type { AchievementDef, DialogueDef } from '@sylvie/types';

import {
  createQuest,
  duplicateStage,
  makeRequirement,
  moveStage,
  normalizeQuest,
  reorderStage,
  requirementKind,
  validateQuest,
  validateQuestMap,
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
});
