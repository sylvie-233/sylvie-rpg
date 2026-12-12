import { describe, expect, it } from 'vitest';

import type { SkillTreeDef } from '@sylvie/types';

import {
  canUnlockSkillNode,
  createSkillTreeState,
  respecSkillTree,
  skillTreeGrantedSkills,
  skillTreeRank,
  skillTreeSpentPoints,
  skillTreeStatBonuses,
  unlockSkillNode,
} from '../src';

const TREE: SkillTreeDef = {
  id: 'hero',
  name: '测试天赋',
  nodes: {
    basics: {
      id: 'basics',
      name: '基础',
      description: '',
      icon: 'physical',
      cost: 1,
      maxRank: 2,
      statsPerRank: { attack: 2 },
    },
    advanced: {
      id: 'advanced',
      name: '进阶',
      description: '',
      icon: 'buff',
      cost: 2,
      maxRank: 1,
      requires: [{ nodeId: 'basics', rank: 2 }],
      statsPerRank: { defense: 3 },
      grantSkillId: 'guard',
    },
  },
};

describe('通用天赋树', () => {
  it('按点数、等级与前置条件解锁', () => {
    const empty = createSkillTreeState(2);
    expect(canUnlockSkillNode(TREE, empty, 'advanced')).toEqual({
      ok: false,
      reason: 'requires',
    });

    const first = unlockSkillNode(TREE, empty, 'basics');
    expect(first.ok).toBe(true);
    expect(skillTreeRank(first.state, 'basics')).toBe(1);
    expect(first.state.points).toBe(1);

    const second = unlockSkillNode(TREE, first.state, 'basics');
    expect(second.state.points).toBe(0);
    expect(skillTreeRank(second.state, 'basics')).toBe(2);
    expect(canUnlockSkillNode(TREE, second.state, 'advanced')).toEqual({
      ok: false,
      reason: 'points',
    });
    expect(canUnlockSkillNode(TREE, second.state, 'basics').reason).toBe('max');
  });

  it('汇总属性、技能与投入点数', () => {
    const state = createSkillTreeState(5);
    const first = unlockSkillNode(TREE, state, 'basics').state;
    const second = unlockSkillNode(TREE, first, 'basics').state;
    const advanced = unlockSkillNode(TREE, second, 'advanced').state;

    expect(skillTreeStatBonuses(TREE, advanced)).toEqual({
      attack: 4,
      defense: 3,
    });
    expect(skillTreeGrantedSkills(TREE, advanced)).toEqual(['guard']);
    expect(skillTreeSpentPoints(TREE, advanced)).toBe(4);
    expect(advanced.points).toBe(1);
  });

  it('重置天赋会返还全部点数', () => {
    const state = createSkillTreeState(3);
    const spent = unlockSkillNode(
      TREE,
      unlockSkillNode(TREE, state, 'basics').state,
      'basics',
    ).state;
    const reset = respecSkillTree(TREE, spent);
    expect(reset).toEqual({ points: 3, ranks: {} });
  });
});
