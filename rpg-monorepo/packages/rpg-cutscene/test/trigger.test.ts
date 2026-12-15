import { describe, expect, it } from 'vitest';

import type { CutsceneDef } from '@sylvie/types';

import type {
  CutsceneTriggerSignal,
  CutsceneTriggerState,
} from '../src/trigger';
import {
  collectTriggeredCutscenes,
  diffCutsceneSignals,
  matchCutsceneTrigger,
} from '../src/trigger';

function makeCutscene(overrides: Partial<CutsceneDef> & { id: string }): CutsceneDef {
  return {
    triggers: [],
    steps: [{ type: 'wait', duration: 0 }],
    ...overrides,
  };
}

describe('diffCutsceneSignals', () => {
  it('无基线时把全部旗帜、成就与所在地图视为信号', () => {
    const signals = diffCutsceneSignals(null, {
      flags: { intro_seen: true, gate_closed: false },
      achievements: { first_step: { unlockedAt: 100 } },
      mapId: 'plains',
    });

    expect(signals).toEqual([
      { type: 'flag', flag: 'intro_seen', value: true },
      { type: 'flag', flag: 'gate_closed', value: false },
      { type: 'achievement', achievementId: 'first_step' },
      { type: 'enter-map', mapId: 'plains' },
    ]);
  });

  it('无基线且地图为空时不生成 enter-map', () => {
    expect(
      diffCutsceneSignals(null, {
        flags: {},
        achievements: {},
        mapId: null,
      }),
    ).toEqual([]);
    expect(diffCutsceneSignals(null, { flags: {}, achievements: {} })).toEqual([]);
  });

  it('比较旗帜并集、成就新增与地图切换', () => {
    const previous: CutsceneTriggerState = {
      flags: {
        kept_true: true,
        kept_false: false,
        becomes_true: false,
        becomes_false: true,
        removed_true: true,
      },
      achievements: { old_achievement: { unlockedAt: 1 } },
      mapId: 'plains',
    };
    const next: CutsceneTriggerState = {
      flags: {
        kept_true: true,
        kept_false: false,
        becomes_true: true,
        becomes_false: false,
        added_true: true,
        added_false: false,
      },
      achievements: {
        old_achievement: { unlockedAt: 1 },
        new_achievement: { unlockedAt: 2 },
      },
      mapId: 'forest',
    };

    expect(diffCutsceneSignals(previous, next)).toEqual([
      { type: 'flag', flag: 'becomes_true', value: true },
      { type: 'flag', flag: 'becomes_false', value: false },
      { type: 'flag', flag: 'removed_true', value: false },
      { type: 'flag', flag: 'added_true', value: true },
      { type: 'achievement', achievementId: 'new_achievement' },
      { type: 'enter-map', mapId: 'forest' },
    ]);
  });

  it('未变化的状态不生成信号，地图清空不生成 enter-map', () => {
    const previous: CutsceneTriggerState = {
      flags: { open: true },
      achievements: { a1: { unlockedAt: 1 } },
      mapId: 'plains',
    };
    expect(diffCutsceneSignals(previous, previous)).toEqual([]);
    expect(
      diffCutsceneSignals(previous, {
        flags: { open: true },
        achievements: { a1: { unlockedAt: 1 } },
        mapId: null,
      }),
    ).toEqual([]);
  });

  it('地图从空值进入有效地图时生成 enter-map', () => {
    expect(
      diffCutsceneSignals(
        { flags: {}, achievements: {}, mapId: null },
        { flags: {}, achievements: {}, mapId: 'cave' },
      ),
    ).toEqual([{ type: 'enter-map', mapId: 'cave' }]);
  });
});

describe('matchCutsceneTrigger', () => {
  const flagSignal: CutsceneTriggerSignal = {
    type: 'flag',
    flag: 'gate_open',
    value: true,
  };
  const closedSignal: CutsceneTriggerSignal = {
    type: 'flag',
    flag: 'gate_open',
    value: false,
  };
  const achievementSignal: CutsceneTriggerSignal = {
    type: 'achievement',
    achievementId: 'a1',
  };
  const enterMapSignal: CutsceneTriggerSignal = {
    type: 'enter-map',
    mapId: 'cave',
  };

  it('flag 缺省期望 true，显式 false 只匹配 false 信号', () => {
    expect(matchCutsceneTrigger({ type: 'flag', flag: 'gate_open' }, flagSignal)).toBe(true);
    expect(
      matchCutsceneTrigger(
        { type: 'flag', flag: 'gate_open', value: true },
        flagSignal,
      ),
    ).toBe(true);
    expect(
      matchCutsceneTrigger(
        { type: 'flag', flag: 'gate_open', value: false },
        flagSignal,
      ),
    ).toBe(false);
    expect(
      matchCutsceneTrigger(
        { type: 'flag', flag: 'gate_open', value: false },
        closedSignal,
      ),
    ).toBe(true);
    expect(matchCutsceneTrigger({ type: 'flag', flag: 'gate_open' }, closedSignal)).toBe(
      false,
    );
    expect(matchCutsceneTrigger({ type: 'flag', flag: 'other' }, flagSignal)).toBe(false);
  });

  it('achievement 与 enter-map 精确匹配', () => {
    expect(
      matchCutsceneTrigger(
        { type: 'achievement', achievementId: 'a1' },
        achievementSignal,
      ),
    ).toBe(true);
    expect(
      matchCutsceneTrigger(
        { type: 'achievement', achievementId: 'a2' },
        achievementSignal,
      ),
    ).toBe(false);
    expect(matchCutsceneTrigger({ type: 'enter-map', mapId: 'cave' }, enterMapSignal)).toBe(
      true,
    );
    expect(
      matchCutsceneTrigger({ type: 'enter-map', mapId: 'cave' }, flagSignal),
    ).toBe(false);
    expect(
      matchCutsceneTrigger({ type: 'achievement', achievementId: 'a1' }, enterMapSignal),
    ).toBe(false);
  });

  it('manual 不自动匹配任何信号', () => {
    const manual = { type: 'manual' } as const;
    expect(matchCutsceneTrigger(manual, flagSignal)).toBe(false);
    expect(matchCutsceneTrigger(manual, achievementSignal)).toBe(false);
    expect(matchCutsceneTrigger(manual, enterMapSignal)).toBe(false);
  });
});

describe('collectTriggeredCutscenes', () => {
  const defs: Record<string, CutsceneDef> = {
    first: makeCutscene({
      id: 'first',
      triggers: [
        { type: 'flag', flag: 'gate_open' },
        { type: 'flag', flag: 'gate_open' },
      ],
    }),
    manual_only: makeCutscene({
      id: 'manual_only',
      triggers: [{ type: 'manual' }],
    }),
    second: makeCutscene({
      id: 'second',
      triggers: [
        { type: 'achievement', achievementId: 'a1' },
        { type: 'enter-map', mapId: 'cave' },
      ],
    }),
    mixed: makeCutscene({
      id: 'mixed',
      triggers: [
        { type: 'manual' },
        { type: 'flag', flag: 'gate_closed', value: false },
      ],
    }),
    closed: makeCutscene({
      id: 'closed',
      triggers: [{ type: 'flag', flag: 'gate_closed' }],
    }),
    no_triggers: makeCutscene({ id: 'no_triggers', triggers: undefined }),
  };
  const signals: CutsceneTriggerSignal[] = [
    { type: 'flag', flag: 'gate_open', value: true },
    { type: 'achievement', achievementId: 'a1' },
    { type: 'enter-map', mapId: 'cave' },
    { type: 'flag', flag: 'gate_closed', value: false },
  ];

  it('按定义键顺序收集并忽略 manual 与未命中定义', () => {
    expect(collectTriggeredCutscenes(defs, signals, undefined)).toEqual([
      'first',
      'second',
      'mixed',
    ]);
  });

  it('没有定义或触发条件为空时返回空数组', () => {
    expect(collectTriggeredCutscenes(undefined, signals, undefined)).toEqual([]);
    expect(collectTriggeredCutscenes(defs, [], undefined)).toEqual([]);
    expect(
      collectTriggeredCutscenes(
        { manual_only: makeCutscene({ id: 'manual_only', triggers: [{ type: 'manual' }] }) },
        signals,
        undefined,
      ),
    ).toEqual([]);
  });

  it('多条信号命中同一演出时只收集一次', () => {
    const duplicated: CutsceneTriggerSignal[] = [
      { type: 'flag', flag: 'gate_open', value: true },
      { type: 'flag', flag: 'gate_open', value: true },
    ];
    expect(
      collectTriggeredCutscenes({ first: defs.first as CutsceneDef }, duplicated, undefined),
    ).toEqual(['first']);
  });

  it('默认 once 跳过已播放演出，支持对象、Set 与数组', () => {
    const onceDefs: Record<string, CutsceneDef> = {
      a: makeCutscene({ id: 'a', triggers: [{ type: 'flag', flag: 'open' }] }),
      b: makeCutscene({ id: 'b', triggers: [{ type: 'flag', flag: 'open' }] }),
      c: makeCutscene({ id: 'c', triggers: [{ type: 'flag', flag: 'open' }] }),
    };
    const flagSignals: CutsceneTriggerSignal[] = [
      { type: 'flag', flag: 'open', value: true },
    ];

    expect(
      collectTriggeredCutscenes(onceDefs, flagSignals, { a: { playedAt: 1 } }),
    ).toEqual(['b', 'c']);
    expect(collectTriggeredCutscenes(onceDefs, flagSignals, new Set(['b']))).toEqual([
      'a',
      'c',
    ]);
    expect(collectTriggeredCutscenes(onceDefs, flagSignals, ['a', 'b'])).toEqual(['c']);
    expect(collectTriggeredCutscenes(onceDefs, flagSignals, [])).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('once 为 false 时即使已播放仍可再次触发', () => {
    const repeat = makeCutscene({
      id: 'repeat',
      once: false,
      triggers: [{ type: 'flag', flag: 'open' }],
    });
    const repeatDefs: Record<string, CutsceneDef> = { repeat };
    const flagSignals: CutsceneTriggerSignal[] = [
      { type: 'flag', flag: 'open', value: true },
    ];

    expect(
      collectTriggeredCutscenes(repeatDefs, flagSignals, {
        repeat: { playedAt: 1 },
      }),
    ).toEqual(['repeat']);
    expect(
      collectTriggeredCutscenes(repeatDefs, flagSignals, new Set(['repeat'])),
    ).toEqual(['repeat']);
    expect(collectTriggeredCutscenes(repeatDefs, flagSignals, ['repeat'])).toEqual([
      'repeat',
    ]);
  });
});
