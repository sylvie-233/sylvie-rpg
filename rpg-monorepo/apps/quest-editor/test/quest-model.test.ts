import { describe, expect, it } from 'vitest';

import {
  createQuest,
  makeRequirement,
  moveStage,
  normalizeQuest,
  requirementKind,
  validateQuest,
  validateQuestMap,
} from '../src/lib/quest-model';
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
});
