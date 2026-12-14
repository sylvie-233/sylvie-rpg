import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { AchievementCondition, AchievementDef } from '@sylvie/types';

import {
  cloneSimState,
  collectSimInputs,
  createEmptySimState,
  createSatisfiedSimState,
  evaluateAchievementCondition,
  evaluateConditionDetail,
} from '../src/lib/achievement-simulator';
import type { AchievementSimState } from '../src/lib/achievement-simulator';

function state(overrides: Partial<AchievementSimState> = {}): AchievementSimState {
  return {
    ...createEmptySimState(),
    ...overrides,
  };
}

const achievementsPath = fileURLToPath(
  new URL('../../../contents/moonlit/content/src/data/achievements.json', import.meta.url),
);
const achievements = JSON.parse(
  readFileSync(achievementsPath, 'utf8'),
) as AchievementDef[];

describe('旗帜条件', () => {
  it('默认要求旗帜已设置，value=false 要求旗帜未设置', () => {
    const setFlag: AchievementCondition = { type: 'flag', flag: 'met_elder' };
    const unsetFlag: AchievementCondition = {
      type: 'flag',
      flag: 'met_elder',
      value: false,
    };
    expect(evaluateAchievementCondition(setFlag, state())).toBe(false);
    expect(evaluateAchievementCondition(setFlag, state({ flags: { met_elder: false } }))).toBe(false);
    expect(evaluateAchievementCondition(setFlag, state({ flags: { met_elder: true } }))).toBe(true);
    expect(evaluateAchievementCondition(unsetFlag, state())).toBe(true);
    expect(evaluateAchievementCondition(unsetFlag, state({ flags: { met_elder: false } }))).toBe(true);
    expect(evaluateAchievementCondition(unsetFlag, state({ flags: { met_elder: true } }))).toBe(false);
  });
});

describe('数量条件', () => {
  it('击杀与持有物品以大于等于目标数量为满足', () => {
    const kill: AchievementCondition = { type: 'kill', enemyId: 'wolf', count: 3 };
    expect(evaluateAchievementCondition(kill, state())).toBe(false);
    expect(evaluateAchievementCondition(kill, state({ kills: { wolf: 2 } }))).toBe(false);
    expect(evaluateAchievementCondition(kill, state({ kills: { wolf: 3 } }))).toBe(true);
    expect(evaluateAchievementCondition(kill, state({ kills: { wolf: 5 } }))).toBe(true);

    const item: AchievementCondition = { type: 'item', itemId: 'herb', count: 2 };
    expect(evaluateAchievementCondition(item, state())).toBe(false);
    expect(evaluateAchievementCondition(item, state({ items: { herb: 1 } }))).toBe(false);
    expect(evaluateAchievementCondition(item, state({ items: { herb: 2 } }))).toBe(true);
    expect(evaluateAchievementCondition(item, state({ items: { herb: 4 } }))).toBe(true);
  });
});

describe('任务条件', () => {
  const anyQuest: AchievementCondition = { type: 'quest', questId: 'main_moon' };
  const activeQuest: AchievementCondition = {
    type: 'quest',
    questId: 'main_moon',
    status: 'active',
  };
  const completedQuest: AchievementCondition = {
    type: 'quest',
    questId: 'main_moon',
    status: 'completed',
  };

  it('缺省 status 表示任意状态，但任务必须已经开始', () => {
    expect(evaluateAchievementCondition(anyQuest, state())).toBe(false);
    expect(evaluateAchievementCondition(anyQuest, state({ quests: { main_moon: undefined } }))).toBe(false);
    expect(evaluateAchievementCondition(anyQuest, state({ quests: { main_moon: 'active' } }))).toBe(true);
    expect(evaluateAchievementCondition(anyQuest, state({ quests: { main_moon: 'completed' } }))).toBe(true);
    expect(evaluateAchievementCondition(activeQuest, state())).toBe(false);
    expect(evaluateAchievementCondition(activeQuest, state({ quests: { main_moon: 'active' } }))).toBe(true);
    expect(evaluateAchievementCondition(activeQuest, state({ quests: { main_moon: 'completed' } }))).toBe(false);
    expect(evaluateAchievementCondition(completedQuest, state())).toBe(false);
    expect(evaluateAchievementCondition(completedQuest, state({ quests: { main_moon: 'active' } }))).toBe(false);
    expect(evaluateAchievementCondition(completedQuest, state({ quests: { main_moon: 'completed' } }))).toBe(true);
  });
});

describe('组合与自定义条件', () => {
  it('支持 all / any 嵌套、空组与 custom', () => {
    const custom: AchievementCondition = { type: 'custom', key: 'secret' };
    expect(evaluateAchievementCondition(custom, state())).toBe(false);
    expect(evaluateAchievementCondition(custom, state({ custom: { secret: true } }))).toBe(true);

    const emptyAll: AchievementCondition = { type: 'all', conditions: [] };
    const emptyAny: AchievementCondition = { type: 'any', conditions: [] };
    expect(evaluateAchievementCondition(emptyAll, state())).toBe(true);
    expect(evaluateAchievementCondition(emptyAny, state())).toBe(false);

    const nested: AchievementCondition = {
      type: 'all',
      conditions: [
        { type: 'flag', flag: 'met_elder' },
        {
          type: 'any',
          conditions: [
            { type: 'kill', enemyId: 'wolf', count: 2 },
            { type: 'item', itemId: 'herb', count: 1 },
          ],
        },
      ],
    };
    expect(
      evaluateAchievementCondition(
        nested,
        state({ flags: { met_elder: true }, kills: { wolf: 1 }, items: { herb: 1 } }),
      ),
    ).toBe(true);
    expect(
      evaluateAchievementCondition(
        nested,
        state({ flags: { met_elder: false }, kills: { wolf: 1 }, items: { herb: 1 } }),
      ),
    ).toBe(false);
    expect(
      evaluateAchievementCondition(
        nested,
        state({ flags: { met_elder: true }, kills: { wolf: 2 }, items: {} }),
      ),
    ).toBe(true);
  });

  it('逐叶子详情与整体结果一致并给出当前值、目标值与差距', () => {
    const condition: AchievementCondition = {
      type: 'all',
      conditions: [
        { type: 'flag', flag: 'met_elder', value: false },
        {
          type: 'any',
          conditions: [
            { type: 'quest', questId: 'main_moon' },
            { type: 'kill', enemyId: 'wolf', count: 3 },
          ],
        },
        { type: 'custom', key: 'secret' },
      ],
    };
    const detail = evaluateConditionDetail(
      condition,
      state({
        flags: { met_elder: true },
        quests: {},
        kills: { wolf: 2 },
        custom: {},
      }),
    );
    expect(detail.met).toBe(evaluateAchievementCondition(condition, state({
      flags: { met_elder: true },
      quests: {},
      kills: { wolf: 2 },
      custom: {},
    })));
    expect(detail.met).toBe(false);
    expect(detail.total).toBe(4);
    expect(detail.satisfied).toBe(0);
    expect(detail.leaves.map((leaf) => leaf.path)).toEqual(['0', '1.0', '1.1', '2']);
    expect(detail.leaves[0]).toMatchObject({
      met: false,
      current: true,
      target: false,
      gap: '需要未设置',
    });
    expect(detail.leaves[1]).toMatchObject({
      met: false,
      current: 'not_started',
      target: 'any',
      gap: '任务尚未开始',
    });
    expect(detail.leaves[2]).toMatchObject({
      met: false,
      current: 2,
      target: 3,
      gap: '还差 1 个',
    });
    expect(detail.leaves[3]).toMatchObject({
      met: false,
      current: false,
      target: true,
    });
    expect(detail.root.kind).toBe('group');

    const metDetail = evaluateConditionDetail(
      condition,
      state({
        flags: { met_elder: false },
        quests: { main_moon: 'active' },
        kills: { wolf: 3 },
        custom: { secret: true },
      }),
    );
    expect(metDetail.met).toBe(true);
    expect(metDetail.satisfied).toBe(4);
    expect(metDetail.leaves[1]).toMatchObject({
      met: true,
      current: 'active',
      target: 'any',
      gap: '已满足',
    });
  });

  it('收集输入项并构造全部满足状态', () => {
    const condition: AchievementCondition = {
      type: 'all',
      conditions: [
        { type: 'flag', flag: 'a', value: false },
        { type: 'flag', flag: 'a' },
        { type: 'item', itemId: 'herb', count: 2 },
        { type: 'item', itemId: 'herb', count: 4 },
        { type: 'kill', enemyId: 'wolf', count: 1 },
        { type: 'quest', questId: 'main_moon' },
        { type: 'quest', questId: 'main_moon', status: 'active' },
        { type: 'quest', questId: 'cat_quest', status: 'completed' },
        { type: 'custom', key: 'secret' },
      ],
    };
    const inputs = collectSimInputs(condition);
    expect(inputs.flags).toEqual(['a']);
    expect(inputs.items).toEqual([{ id: 'herb', requiredCount: 4 }]);
    expect(inputs.kills).toEqual([{ id: 'wolf', requiredCount: 1 }]);
    expect(inputs.quests).toEqual([
      { id: 'main_moon', requiredStatuses: ['any', 'active'] },
      { id: 'cat_quest', requiredStatuses: ['completed'] },
    ]);
    expect(inputs.custom).toEqual(['secret']);

    const satisfied = createSatisfiedSimState(condition);
    expect(satisfied.items.herb).toBe(4);
    expect(satisfied.kills.wolf).toBe(1);
    expect(satisfied.quests.cat_quest).toBe('completed');
    expect(satisfied.custom.secret).toBe(true);
    // 冲突的旗帜要求（未设置 vs 已设置）无法同时满足，最后写入生效
    expect(satisfied.flags.a).toBe(true);

    const single: AchievementCondition = {
      type: 'all',
      conditions: [
        { type: 'flag', flag: 'unset_me', value: false },
        { type: 'item', itemId: 'herb', count: 2 },
        {
          type: 'any',
          conditions: [
            { type: 'quest', questId: 'main_moon' },
            { type: 'kill', enemyId: 'wolf', count: 2 },
          ],
        },
      ],
    };
    const singleState = createSatisfiedSimState(single);
    expect(singleState.flags.unset_me).toBe(false);
    expect(evaluateAchievementCondition(single, singleState)).toBe(true);
    expect(evaluateConditionDetail(single, singleState).satisfied).toBe(4);

    const cloned = cloneSimState(singleState);
    cloned.flags.unset_me = true;
    expect(singleState.flags.unset_me).toBe(false);
  });
});

describe('当前 achievements.json 的嵌套条件', () => {
  it('能解析并试算双主线与四支线等嵌套 AND 条件', () => {
    const sideQuests = achievements.find((entry) => entry.id === 'side_quests');
    const twoChapters = achievements.find((entry) => entry.id === 'two_chapters');
    expect(sideQuests?.condition.type).toBe('all');
    expect(twoChapters?.condition.type).toBe('all');

    const sideState = state({
      quests: {
        herb_quest: 'completed',
        cat_quest: 'completed',
        ore_quest: 'completed',
      },
    });
    expect(evaluateAchievementCondition(sideQuests!.condition, sideState)).toBe(false);
    const detail = evaluateConditionDetail(sideQuests!.condition, sideState);
    expect(detail.met).toBe(false);
    expect(detail.satisfied).toBe(3);
    expect(detail.total).toBe(4);
    expect(detail.leaves.at(-1)).toMatchObject({
      met: false,
      current: 'not_started',
      target: 'completed',
      gap: '任务尚未开始',
    });

    const fullState = state({
      quests: {
        herb_quest: 'completed',
        cat_quest: 'completed',
        ore_quest: 'completed',
        wolf_hunt: 'completed',
        main_moon: 'completed',
        eclipse_moon: 'completed',
      },
    });
    expect(evaluateAchievementCondition(sideQuests!.condition, fullState)).toBe(true);
    expect(evaluateAchievementCondition(twoChapters!.condition, fullState)).toBe(true);
    const twoDetail = evaluateConditionDetail(twoChapters!.condition, fullState);
    expect(twoDetail.total).toBe(2);
    expect(twoDetail.satisfied).toBe(2);
  });

  it('当前所有成就都能被安全试算，且「全部满足」可满足全部叶子', () => {
    const empty = createEmptySimState();
    for (const def of achievements) {
      expect(() => evaluateAchievementCondition(def.condition, empty)).not.toThrow();
      const satisfied = createSatisfiedSimState(def.condition);
      expect(evaluateAchievementCondition(def.condition, satisfied)).toBe(true);
      const detail = evaluateConditionDetail(def.condition, satisfied);
      expect(detail.met).toBe(evaluateAchievementCondition(def.condition, satisfied));
      expect(detail.satisfied).toBe(detail.total);
    }
  });
});
