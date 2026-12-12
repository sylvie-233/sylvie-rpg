import { describe, expect, it } from 'vitest';

import type { CompanionDef } from '@sylvie/types';

import {
  activeCompanionDef,
  buildCompanionViews,
  companionStatBonuses,
  companionUnlockHint,
  isCompanionUnlocked,
  normalizeCompanionState,
  setActiveCompanion,
} from '../src/companions';
import type { CompanionUnlockContext } from '../src/companions';

const DEFS: Record<string, CompanionDef> = {
  luna: {
    id: 'luna',
    name: '月灵',
    description: '',
    icon: 'moon-crystal',
    unlockFlag: 'met_elder',
    unlockHint: '与村长交谈后加入',
    stats: { maxMp: 10, magic: 2 },
  },
  cat: {
    id: 'cat',
    name: '星见猫',
    description: '',
    icon: 'cat-bell',
    unlockQuestId: 'cat_quest',
    stats: { speed: 4 },
  },
  free: { id: 'free', name: '初始伙伴', description: '', icon: 'herb' },
  item: {
    id: 'item',
    name: '道具伙伴',
    description: '',
    icon: 'ancient-key',
    unlockItemId: 'ancient-key',
  },
};

function context(overrides: Partial<CompanionUnlockContext> = {}): CompanionUnlockContext {
  return {
    hasFlag: () => false,
    isQuestCompleted: () => false,
    countItem: () => 0,
    ...overrides,
  };
}

describe('伙伴解锁', () => {
  it('支持无条件、旗帜、任务与物品解锁', () => {
    expect(isCompanionUnlocked(DEFS.free!, context())).toBe(true);
    expect(isCompanionUnlocked(DEFS.luna!, context())).toBe(false);
    expect(isCompanionUnlocked(DEFS.luna!, context({ hasFlag: (flag) => flag === 'met_elder' }))).toBe(
      true,
    );
    expect(
      isCompanionUnlocked(DEFS.cat!, context({ isQuestCompleted: (id) => id === 'cat_quest' })),
    ).toBe(true);
    expect(isCompanionUnlocked(DEFS.item!, context({ countItem: () => 1 }))).toBe(true);
  });

  it('多个条件必须同时满足', () => {
    const both: CompanionDef = { ...DEFS.luna!, unlockQuestId: 'cat_quest' };
    expect(isCompanionUnlocked(both, context({ hasFlag: () => true }))).toBe(false);
    expect(
      isCompanionUnlocked(
        both,
        context({ hasFlag: () => true, isQuestCompleted: () => true }),
      ),
    ).toBe(true);
  });

  it('生成解锁提示', () => {
    expect(companionUnlockHint(DEFS.luna!)).toBe('与村长交谈后加入');
    expect(companionUnlockHint(DEFS.cat!)).toBe('解锁条件：完成任务 cat_quest');
    expect(companionUnlockHint(DEFS.free!)).toBe('初始伙伴');
  });
});

describe('伙伴视图与状态', () => {
  it('保留未解锁伙伴并标记同行状态', () => {
    const views = buildCompanionViews(
      DEFS,
      { activeId: 'luna' },
      context({ hasFlag: () => true }),
    );
    expect(views.map((view) => view.id)).toEqual(['luna', 'cat', 'free', 'item']);
    expect(views[0]).toMatchObject({
      unlocked: true,
      active: true,
      stats: { maxMp: 10, magic: 2 },
    });
    expect(views[1]).toMatchObject({ unlocked: false, active: false });
    expect(views[1]?.unlockHint).toContain('cat_quest');
  });

  it('同行伙伴未解锁时返回 undefined', () => {
    expect(activeCompanionDef(DEFS, { activeId: 'luna' }, context())).toBeUndefined();
    expect(
      activeCompanionDef(
        DEFS,
        { activeId: 'luna' },
        context({ hasFlag: () => true }),
      )?.id,
    ).toBe('luna');
    expect(activeCompanionDef(DEFS, {}, context())).toBeUndefined();
    expect(activeCompanionDef(DEFS, { activeId: 'missing' }, context())).toBeUndefined();
  });

  it('规范化旧存档并输出属性光环', () => {
    expect(normalizeCompanionState(undefined)).toEqual({});
    expect(normalizeCompanionState({ activeId: '  luna ' })).toEqual({ activeId: 'luna' });
    expect(normalizeCompanionState({ activeId: '' })).toEqual({});
    expect(companionStatBonuses(DEFS.luna)).toEqual([{ maxMp: 10, magic: 2 }]);
    expect(companionStatBonuses(DEFS.free)).toEqual([]);
    expect(setActiveCompanion({}, 'luna')).toEqual({ activeId: 'luna' });
    expect(setActiveCompanion({ activeId: 'luna' }, undefined)).toEqual({
      activeId: undefined,
    });
  });
});
