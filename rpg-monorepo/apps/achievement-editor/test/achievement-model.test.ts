import { describe, expect, it } from 'vitest';

import type {
  AchievementCondition,
  AchievementDef,
  EncounterDef,
} from '@sylvie/types';

import {
  achievementsByEnemy,
  buildEnemyVictoryFlags,
  conditionDepth,
  countLeaves,
  createAchievement,
  createCondition,
  describeCondition,
  normalizeAchievement,
  normalizeAchievements,
  normalizeCondition,
  reorderAchievements,
  safeNormalizeAchievements,
  validateAchievements,
} from '../src/lib/achievement-model';
import type { AchievementReferences } from '../src/lib/achievement-model';

const references: AchievementReferences = {
  quests: [{ id: 'main_moon', name: '月之泪' }],
  items: [{ id: 'herb', name: '药草' }],
  enemies: [{ id: 'wolf', name: '野狼' }],
  skills: [{ id: 'fire', name: '火球术' }],
  flags: ['met_elder'],
};

function achievement(
  id: string,
  condition: AchievementCondition,
  overrides: Partial<AchievementDef> = {},
): AchievementDef {
  return {
    id,
    title: `成就 ${id}`,
    description: '描述',
    condition,
    ...overrides,
  };
}

describe('默认值与规范化', () => {
  it('为各条件类型生成可编辑的默认结构', () => {
    expect(createCondition('flag')).toEqual({ type: 'flag', flag: '' });
    expect(createCondition('kill')).toEqual({ type: 'kill', enemyId: '', count: 1 });
    expect(createCondition('quest')).toEqual({
      type: 'quest',
      questId: '',
      status: 'completed',
    });
    expect(createCondition('all')).toEqual({ type: 'all', conditions: [] });
    expect(createAchievement('a').id).toBe('a');
  });

  it('规范化点数、图标与分类并校验非法点数', () => {
    const normalized = normalizeAchievement({
      id: ' star ',
      title: ' 星之回响 ',
      description: ' 描述 ',
      points: 12.9,
      icon: ' moon-crystal ',
      category: ' 主线 ',
      condition: { type: 'flag', flag: 'star' },
    });
    expect(normalized.points).toBe(12);
    expect(normalized.icon).toBe('moon-crystal');
    expect(normalized.category).toBe('主线');

    const zero = normalizeAchievement({
      ...achievement('zero', { type: 'flag', flag: 'zero' }),
      points: 0,
      icon: '  ',
    });
    expect(zero.points).toBeUndefined();
    expect(zero.icon).toBeUndefined();

    const issues = validateAchievements(
      [{ ...achievement('bad', { type: 'flag', flag: 'bad' }), points: 1.5 }],
      references,
    );
    expect(issues.some((issue) => issue.includes('点数'))).toBe(true);
    expect(createAchievement('a').points).toBe(10);
  });

  it('修剪文本、限制数量并只保留显式 hidden', () => {
    const normalized = normalizeAchievement({
      id: ' wolf_hunter ',
      title: ' 平原猎手 ',
      description: ' 讨伐野狼 ',
      hidden: false,
      condition: { type: 'kill', enemyId: ' wolf ', count: 0 },
    });
    expect(normalized).toEqual({
      id: 'wolf_hunter',
      title: '平原猎手',
      description: '讨伐野狼',
      condition: { type: 'kill', enemyId: 'wolf', count: 1 },
    });

    const hidden = normalizeAchievements([
      achievement('secret', { type: 'flag', flag: 'x' }, { hidden: true }),
    ]);
    expect(hidden[0]?.hidden).toBe(true);
  });
});

describe('旗帜与任务状态语义', () => {
  it('保留 flag.value=false 并在规范化、描述、校验与摘要中正确往返', () => {
    const raw = { type: 'flag', flag: ' met_elder ', value: false } as const;
    const normalized = normalizeCondition(raw);
    expect(normalized).toEqual({ type: 'flag', flag: 'met_elder', value: false });
    expect(normalizeAchievement(achievement('unset', raw)).condition).toEqual(normalized);
    expect(describeCondition(normalized, references)).toBe('旗帜 met_elder 未设置');
    expect(describeCondition({ type: 'flag', flag: 'met_elder' }, references)).toBe(
      '旗帜 met_elder 已设置',
    );
    expect(validateAchievements([achievement('unset', normalized)], references)).toEqual([]);
    expect(
      validateAchievements(
        [
          achievement('bad_flag_value', {
            type: 'flag',
            flag: 'met_elder',
            value: 'false' as never,
          }),
        ],
        references,
      ).some((issue) => issue.includes('布尔值')),
    ).toBe(true);
  });

  it('任务任意状态映射 undefined，不把缺省状态当成已完成', () => {
    const anyStatus = normalizeCondition({ type: 'quest', questId: ' main_moon ' });
    expect(anyStatus).toEqual({ type: 'quest', questId: 'main_moon' });
    expect(describeCondition(anyStatus, references)).toBe('任务「月之泪」任意状态');
    expect(validateAchievements([achievement('q_any', anyStatus)], references)).toEqual([]);

    const active = normalizeCondition({ type: 'quest', questId: 'main_moon', status: 'active' });
    expect(active).toEqual({ type: 'quest', questId: 'main_moon', status: 'active' });
    expect(describeCondition(active, references)).toBe('任务「月之泪」进行中');
    expect(normalizeCondition({ type: 'quest', questId: 'main_moon', status: 'completed' })).toEqual({
      type: 'quest',
      questId: 'main_moon',
      status: 'completed',
    });
    expect(describeCondition({ type: 'quest', questId: 'main_moon', status: 'completed' }, references)).toBe(
      '任务「月之泪」已完成',
    );
    expect(
      validateAchievements(
        [
          achievement('q_bad', {
            type: 'quest',
            questId: 'main_moon',
            status: 'paused' as never,
          }),
        ],
        references,
      ).some((issue) => issue.includes('任务状态')),
    ).toBe(true);
  });
});

describe('校验', () => {
  it('发现重复 ID、空标题/描述与无效引用', () => {
    const issues = validateAchievements(
      [
        achievement('dup', { type: 'kill', enemyId: 'missing', count: 2 }, { title: '' }),
        achievement('dup', { type: 'item', itemId: 'missing', count: 0 }, { description: '' }),
        achievement('quest_goal', { type: 'quest', questId: 'missing' }),
      ],
      references,
    );
    expect(issues.some((issue) => issue.includes('缺少标题'))).toBe(true);
    expect(issues.some((issue) => issue.includes('缺少描述'))).toBe(true);
    expect(issues.some((issue) => issue.includes('ID 重复：dup'))).toBe(true);
    expect(issues.some((issue) => issue.includes('不存在的敌人：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('不存在的物品：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('不存在的任务：missing'))).toBe(true);
  });

  it('校验空 AND/OR 组、空旗帜与嵌套深度', () => {
    const emptyGroup = validateAchievements(
      [achievement('group', { type: 'all', conditions: [] })],
      references,
    );
    expect(emptyGroup.some((issue) => issue.includes('至少需要一个子条件'))).toBe(true);

    const emptyFlag = validateAchievements(
      [achievement('flag', { type: 'flag', flag: '  ' })],
      references,
    );
    expect(emptyFlag.some((issue) => issue.includes('旗帜不能为空'))).toBe(true);

    let deep: AchievementCondition = { type: 'flag', flag: 'ok' };
    for (let index = 0; index < 5; index += 1) {
      deep = { type: 'all', conditions: [deep] };
    }
    const depthIssues = validateAchievements([achievement('deep', deep)], references);
    expect(depthIssues.some((issue) => issue.includes('嵌套超过'))).toBe(true);
  });

  it('接受合法的嵌套条件', () => {
    const issues = validateAchievements(
      [
        achievement('all_side', {
          type: 'all',
          conditions: [
            { type: 'quest', questId: 'main_moon', status: 'completed' },
            { type: 'any', conditions: [
              { type: 'kill', enemyId: 'wolf', count: 3 },
              { type: 'item', itemId: 'herb', count: 1 },
            ] },
          ],
        }),
      ],
      references,
    );
    expect(issues).toEqual([]);
  });
});

describe('安全解析与形状容错', () => {
  it('对 null、缺字段与畸形条件树返回可读 issues 而不抛错', () => {
    const badInput: unknown[] = [
      null,
      { id: 42, title: null, description: [], condition: null },
      {
        id: 'bad_cond',
        title: '坏条件',
        description: '描述',
        condition: { type: 'all', conditions: 'x' },
      },
      {
        id: 'bad_child',
        title: '坏子条件',
        description: '描述',
        condition: {
          type: 'any',
          conditions: [null, { type: 'nope' }],
        },
      },
    ];
    const parsed = safeNormalizeAchievements(badInput);
    expect(parsed.achievements).toHaveLength(3);
    expect(parsed.achievements[0]?.condition).toEqual({ type: 'flag', flag: '' });
    expect(parsed.issues.some((issue) => issue.includes('第 1 项成就'))).toBe(true);
    expect(parsed.issues.some((issue) => issue.includes('缺少解锁条件'))).toBe(true);
    expect(parsed.issues.some((issue) => issue.includes('子条件必须是数组'))).toBe(true);
    expect(parsed.issues.some((issue) => issue.includes('未知的条件类型'))).toBe(true);

    const issues = validateAchievements(badInput, references);
    expect(issues.some((issue) => issue.includes('第 1 项成就格式无效'))).toBe(true);
    expect(issues.some((issue) => issue.includes('缺少 ID'))).toBe(true);
    expect(issues.some((issue) => issue.includes('缺少解锁条件'))).toBe(true);
    expect(issues.some((issue) => issue.includes('子条件必须是数组'))).toBe(true);
    expect(issues.some((issue) => issue.includes('使用了未知的条件类型'))).toBe(true);
    expect(issues.some((issue) => issue.includes('格式无效'))).toBe(true);

    expect(safeNormalizeAchievements('not-array')).toEqual({
      achievements: [],
      issues: ['成就数据必须是数组'],
    });
    expect(validateAchievements(null, references)).toEqual(['成就数据必须是数组']);
    expect(() =>
      describeCondition({ type: 'all', conditions: null } as never, references),
    ).not.toThrow();
    expect(conditionDepth({ type: 'all', conditions: null } as never)).toBe(1);
    expect(countLeaves(null)).toBe(1);
  });
});

describe('条件摘要与统计', () => {
  it('解析引用名称并统计叶子与深度', () => {
    const condition: AchievementCondition = {
      type: 'all',
      conditions: [
        { type: 'kill', enemyId: 'wolf', count: 3 },
        { type: 'any', conditions: [
          { type: 'quest', questId: 'main_moon', status: 'completed' },
          { type: 'item', itemId: 'herb', count: 2 },
        ] },
      ],
    };
    expect(describeCondition(condition, references)).toBe('全部满足（2 项）');
    expect(describeCondition(condition.conditions[0] as AchievementCondition, references)).toBe(
      '击杀 野狼 ×3',
    );
    expect(
      describeCondition(
        (condition.conditions[1] as Extract<AchievementCondition, { type: 'any' }>)
          .conditions[0] as AchievementCondition,
        references,
      ),
    ).toBe('任务「月之泪」已完成');
    expect(countLeaves(condition)).toBe(3);
    expect(conditionDepth(condition)).toBe(3);
  });

  it('按敌人汇总嵌套的击杀条件', () => {
    const first = achievement('first', {
      type: 'all',
      conditions: [
        { type: 'kill', enemyId: 'wolf', count: 1 },
        { type: 'any', conditions: [{ type: 'kill', enemyId: 'wolf', count: 2 }] },
      ],
    });
    const second = achievement('second', { type: 'kill', enemyId: 'wolf', count: 3 });
    const index = achievementsByEnemy([first, second]);
    expect(index.get('wolf')).toEqual([first, second]);
  });

  it('通过遭遇胜利旗帜把旗帜成就关联到对应敌人', () => {
    const encounter: EncounterDef = {
      id: 'boss_treant',
      enemies: ['treant'],
      background: 'forest',
      boss: true,
      victoryFlag: 'treant_defeated',
      victoryEffects: [
        { type: 'setFlag', flag: 'treant_defeated' },
        { type: 'setFlag', flag: 'golem_defeated' },
      ],
    };
    const flags = buildEnemyVictoryFlags({ boss_treant: encounter });
    expect(flags).toEqual({
      treant: ['golem_defeated', 'treant_defeated'],
    });
    const flagged = achievement('treant_defeated', {
      type: 'flag',
      flag: 'treant_defeated',
    });
    const nested = achievement('nested', {
      type: 'all',
      conditions: [
        { type: 'quest', questId: 'main_moon', status: 'completed' },
        { type: 'flag', flag: 'golem_defeated' },
      ],
    });
    const kill = achievement('wolf_kill', { type: 'kill', enemyId: 'wolf', count: 1 });
    const index = achievementsByEnemy([flagged, nested, kill], flags);
    expect(index.get('treant')).toEqual([flagged, nested]);
    expect(index.get('wolf')).toEqual([kill]);

    const both = achievement('both', {
      type: 'all',
      conditions: [
        { type: 'kill', enemyId: 'treant', count: 1 },
        { type: 'flag', flag: 'treant_defeated' },
      ],
    });
    expect(achievementsByEnemy([both], flags).get('treant')).toEqual([both]);
    expect(
      buildEnemyVictoryFlags({
        empty: {
          id: 'empty',
          enemies: ['wolf'],
          background: 'plains',
          victoryEffects: [{ type: 'notify', text: '无旗帜' }],
        },
      }),
    ).toEqual({});
  });

  it('校验图标资源并支持拖拽重排', () => {
    const withResource = { ...references, icons: ['moon-crystal', 'quest'] };
    expect(
      validateAchievements(
        [{ ...achievement('icon', { type: 'flag', flag: 'x' }), icon: 'moon-crystal' }],
        withResource,
      ),
    ).toEqual([]);
    const issues = validateAchievements(
      [{ ...achievement('icon', { type: 'flag', flag: 'x' }), icon: 'missing-icon' }],
      withResource,
    );
    expect(issues.some((issue) => issue.includes('图标资源不存在：missing-icon'))).toBe(true);
    const list = [
      achievement('a', { type: 'flag', flag: 'a' }),
      achievement('b', { type: 'flag', flag: 'b' }),
      achievement('c', { type: 'flag', flag: 'c' }),
    ];
    expect(reorderAchievements(list, 0, 2).map((item) => item.id)).toEqual(['b', 'c', 'a']);
    expect(reorderAchievements(list, 0, 0)).toBe(list);
    expect(reorderAchievements(list, -1, 1)).toBe(list);
  });
});
