import { describe, expect, it } from 'vitest';

import type { CompanionDef } from '@sylvie/types';

import {
  activeCompanionDef,
  addCompanionAffection,
  buildCompanionViews,
  canUseCompanionFieldSkill,
  companionFieldCooldown,
  companionAffection,
  companionAuraMultiplier,
  companionStatBonuses,
  companionUnlockHint,
  isCompanionUnlocked,
  markCompanionFieldSkillUsed,
  normalizeCompanionState,
  scaleCompanionStats,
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


describe('伙伴好感', () => {
  it('好感提升光环倍率并限制在 0-100', () => {
    expect(companionAuraMultiplier(0)).toBe(1);
    expect(companionAuraMultiplier(50)).toBe(1.25);
    expect(companionAuraMultiplier(100)).toBe(1.5);
    expect(companionAuraMultiplier(999)).toBe(1.5);
    expect(scaleCompanionStats({ maxMp: 12, magic: 3 }, 100)).toEqual({
      maxMp: 18,
      magic: 5,
    });
    expect(scaleCompanionStats(undefined, 50)).toEqual({});
  });

  it('增加好感并保留同行状态', () => {
    const state = addCompanionAffection({ activeId: 'luna' }, 'luna', 30);
    expect(state.activeId).toBe('luna');
    expect(companionAffection(state, 'luna')).toBe(30);
    expect(addCompanionAffection(state, 'luna', 90)).toEqual({
      activeId: 'luna',
      affection: { luna: 100 },
    });
    expect(companionAffection(undefined, 'luna')).toBe(0);
  });

  it('视图输出好感与偏好物品，旧存档补全好感', () => {
    const views = buildCompanionViews(
      { ...DEFS, luna: { ...DEFS.luna!, favoriteItemId: 'ether' } },
      { activeId: 'luna', affection: { luna: 42 } },
      context({ hasFlag: () => true }),
    );
    expect(views[0]).toMatchObject({
      affection: 42,
      maxAffection: 100,
      favoriteItemId: 'ether',
    });
    expect(normalizeCompanionState({ activeId: 'luna', affection: { luna: 30 } })).toEqual({
      activeId: 'luna',
      affection: { luna: 30 },
    });
  });
});


describe('伙伴主动技能', () => {
  it('按游戏天数计算冷却并标记使用', () => {
    const def: CompanionDef = {
      ...DEFS.luna!,
      fieldSkill: {
        id: 'blessing',
        name: '祝福',
        description: '',
        type: 'heal',
        healRatio: 0.3,
        cooldownDays: 2,
      },
    };
    expect(companionFieldCooldown(def, undefined, 1)).toBe(0);
    expect(canUseCompanionFieldSkill(def, undefined, 1)).toBe(true);

    const used = markCompanionFieldSkillUsed({ activeId: 'luna' }, 'luna', 1);
    expect(used.lastUsed).toEqual({ luna: 1 });
    expect(companionFieldCooldown(def, used, 1)).toBe(2);
    expect(companionFieldCooldown(def, used, 2)).toBe(1);
    expect(companionFieldCooldown(def, used, 3)).toBe(0);
    expect(canUseCompanionFieldSkill(def, used, 2)).toBe(false);
    expect(canUseCompanionFieldSkill(DEFS.free!, used, 9)).toBe(false);
  });

  it('视图输出技能与当前冷却，旧档补全 lastUsed', () => {
    const withSkill: CompanionDef = {
      ...DEFS.luna!,
      fieldSkill: {
        id: 'blessing',
        name: '祝福',
        description: '',
        type: 'heal',
        healRatio: 0.3,
        cooldownDays: 1,
      },
    };
    const views = buildCompanionViews(
      { luna: withSkill },
      { activeId: 'luna', lastUsed: { luna: 1 } },
      context({ hasFlag: () => true }),
      1,
    );
    expect(views[0]?.fieldSkill?.id).toBe('blessing');
    expect(views[0]?.fieldCooldown).toBe(1);
    expect(normalizeCompanionState({ lastUsed: { luna: 2.8 } }).lastUsed).toEqual({
      luna: 2,
    });
  });
});
