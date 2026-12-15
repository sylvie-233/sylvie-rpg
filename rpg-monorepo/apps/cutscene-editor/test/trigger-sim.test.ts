import { describe, expect, it } from 'vitest';

import type { CutsceneDef, CutsceneTriggerDef } from '@sylvie/types';

import {
  collectTriggerSimInputs,
  createEmptyTriggerSimState,
  createSatisfiedTriggerSimState,
  describeTriggerSignal,
  simulateCutsceneTriggers,
  triggerSimStatusLabel,
  updateTriggerSimAchievement,
  updateTriggerSimFlag,
  updateTriggerSimMap,
} from '../src/lib/trigger-sim';

function cutscene(
  triggers: CutsceneTriggerDef[],
  overrides: Partial<CutsceneDef> = {},
): CutsceneDef {
  return {
    id: 'demo',
    title: '示例演出',
    triggers,
    once: true,
    skippable: true,
    steps: [{ type: 'wait', duration: 0 }],
    ...overrides,
  };
}

describe('触发器试算输入收集与状态辅助', () => {
  it('收集去重后的旗帜期望、成就、地图与手动触发器数量', () => {
    const def = cutscene([
      { type: 'flag', flag: 'gate_open' },
      { type: 'flag', flag: ' gate_open ', value: false },
      { type: 'flag', flag: 'gate_closed', value: false },
      { type: 'achievement', achievementId: 'a1' },
      { type: 'achievement', achievementId: 'a1' },
      { type: 'enter-map', mapId: 'cave' },
      { type: 'manual' },
      { type: 'manual' },
    ]);
    expect(collectTriggerSimInputs(def)).toEqual({
      flags: [
        { id: 'gate_open', expectedValues: [true, false] },
        { id: 'gate_closed', expectedValues: [false] },
      ],
      achievements: ['a1'],
      maps: ['cave'],
      manualCount: 2,
    });
    expect(createEmptyTriggerSimState()).toEqual({
      flags: {},
      achievements: {},
      mapId: null,
    });
  });

  it('更新辅助函数保持不可变，并支持取消成就与清空地图', () => {
    const initial = createEmptyTriggerSimState();
    const withFlag = updateTriggerSimFlag(initial, 'gate_open', true);
    expect(initial.flags).toEqual({});
    expect(updateTriggerSimFlag(withFlag, 'gate_open', false).flags).toEqual({
      gate_open: false,
    });
    expect(updateTriggerSimFlag(withFlag, '   ', true)).toBe(withFlag);

    const unlocked = updateTriggerSimAchievement(initial, 'a1', true);
    expect(unlocked.achievements).toEqual({ a1: true });
    expect(updateTriggerSimAchievement(unlocked, 'a1', false).achievements).toEqual(
      {},
    );

    const mapped = updateTriggerSimMap(initial, 'cave');
    expect(mapped.mapId).toBe('cave');
    expect(updateTriggerSimMap(mapped, '  ').mapId).toBeNull();
  });

  it('全部满足覆盖期望值、成就解锁与首张地图；冲突旗帜后者生效', () => {
    const def = cutscene([
      { type: 'flag', flag: 'open' },
      { type: 'flag', flag: 'closed', value: false },
      { type: 'achievement', achievementId: 'a1' },
      { type: 'enter-map', mapId: 'cave' },
      { type: 'enter-map', mapId: 'forest' },
      { type: 'manual' },
    ]);
    const satisfied = createSatisfiedTriggerSimState(def);
    expect(satisfied).toEqual({
      flags: { open: true, closed: false },
      achievements: { a1: true },
      mapId: 'cave',
    });
  });
});

describe('触发器试算语义', () => {
  it('flag 触发器按期望值判断当前状态与信号，默认无触发器不触发', () => {
    const def = cutscene([
      { type: 'flag', flag: 'treant_defeated' },
      { type: 'flag', flag: 'door_closed', value: false },
    ]);
    const empty = simulateCutsceneTriggers(def, createEmptyTriggerSimState());
    expect(empty.status).toBe('not-triggered');
    expect(empty.wouldTrigger).toBe(false);
    expect(empty.triggers[0]).toMatchObject({
      stateMet: false,
      signalMatched: false,
    });
    // 期望 false 的旗帜默认就是 false：当前状态满足但没有变化事件
    expect(empty.triggers[1]).toMatchObject({
      stateMet: true,
      signalMatched: false,
    });
    expect(empty.onceNote).toContain('没有产生变化信号');

    const satisfied = simulateCutsceneTriggers(
      def,
      createSatisfiedTriggerSimState(def),
    );
    expect(satisfied.status).toBe('triggered');
    expect(satisfied.wouldTrigger).toBe(true);
    expect(satisfied.once).toBe(true);
    expect(satisfied.signals).toEqual([
      { type: 'flag', flag: 'treant_defeated', value: true },
      { type: 'flag', flag: 'door_closed', value: false },
    ]);
    expect(satisfied.triggers.map((item) => item.signalMatched)).toEqual([
      true,
      true,
    ]);
    expect(satisfied.triggers[0]?.detail).toContain('当前 true · 期望 true');
    expect(triggerSimStatusLabel(satisfied)).toBe('会触发（若未播放过）');
  });

  it('显式设置 false 会生成 false 变化信号并命中期望 false 的触发器', () => {
    const def = cutscene([{ type: 'flag', flag: 'door_closed', value: false }]);
    const state = updateTriggerSimFlag(
      createEmptyTriggerSimState(),
      'door_closed',
      false,
    );
    const result = simulateCutsceneTriggers(def, state);
    expect(result.signals).toEqual([
      { type: 'flag', flag: 'door_closed', value: false },
    ]);
    expect(result.status).toBe('triggered');
    expect(result.triggers[0]?.signalMatched).toBe(true);
  });

  it('成就解锁与进入地图分别生成对应信号', () => {
    const def = cutscene([
      { type: 'achievement', achievementId: 'star_sanctum_found' },
      { type: 'enter-map', mapId: 'forest' },
    ]);
    let state = updateTriggerSimAchievement(
      createEmptyTriggerSimState(),
      'star_sanctum_found',
      true,
    );
    const achievementResult = simulateCutsceneTriggers(def, state);
    expect(achievementResult.signals).toEqual([
      { type: 'achievement', achievementId: 'star_sanctum_found' },
    ]);
    expect(achievementResult.status).toBe('triggered');
    expect(achievementResult.triggers[0]).toMatchObject({
      stateMet: true,
      signalMatched: true,
    });
    expect(achievementResult.triggers[1]).toMatchObject({
      stateMet: false,
      signalMatched: false,
    });

    state = updateTriggerSimMap(state, 'forest');
    const both = simulateCutsceneTriggers(def, state);
    expect(both.signals).toContainEqual({
      type: 'enter-map',
      mapId: 'forest',
    });
    expect(both.triggers[1]?.signalMatched).toBe(true);
  });

  it('once 与 played 状态影响最终触发结果，once=false 可重复', () => {
    const onceDef = cutscene([{ type: 'flag', flag: 'open' }]);
    const repeatDef = cutscene([{ type: 'flag', flag: 'open' }], {
      id: 'repeat',
      once: false,
    });
    const state = updateTriggerSimFlag(
      createEmptyTriggerSimState(),
      'open',
      true,
    );

    const skipped = simulateCutsceneTriggers(onceDef, state, {
      alreadyPlayed: true,
    });
    expect(skipped.status).toBe('skipped-played');
    expect(skipped.wouldTrigger).toBe(false);
    expect(skipped.skippedByOnce).toBe(true);
    expect(skipped.autoTriggered).toBe(true);
    expect(skipped.onceNote).toContain('已播放过');
    expect(triggerSimStatusLabel(skipped)).toBe('已播放过，once 跳过');

    const repeat = simulateCutsceneTriggers(repeatDef, state, {
      alreadyPlayed: true,
    });
    expect(repeat.status).toBe('triggered');
    expect(repeat.wouldTrigger).toBe(true);
    expect(repeat.once).toBe(false);
    expect(repeat.onceNote).toContain('once=false');
    expect(triggerSimStatusLabel(repeat)).toBe('会触发（可重复）');
  });

  it('手动触发器不参与自动匹配；无触发器与仅手动触发器有独立状态', () => {
    const none = simulateCutsceneTriggers(
      cutscene([]),
      createEmptyTriggerSimState(),
    );
    expect(none.status).toBe('no-triggers');
    expect(triggerSimStatusLabel(none)).toBe('无触发器');

    const manual = simulateCutsceneTriggers(
      cutscene([{ type: 'manual' }, { type: 'manual' }]),
      updateTriggerSimMap(createEmptyTriggerSimState(), 'forest'),
    );
    expect(manual.status).toBe('manual-only');
    expect(manual.signals).toEqual([]);
    expect(manual.wouldTrigger).toBe(false);
    expect(manual.triggers.every((item) => item.type === 'manual')).toBe(true);
    expect(manual.triggers[0]?.detail).toContain('手动触发器不参与自动试算');
    expect(triggerSimStatusLabel(manual)).toBe('仅手动触发');
  });

  it('忽略与当前触发器无关的状态键，并支持显式 previousState 差异对比', () => {
    const def = cutscene([{ type: 'flag', flag: 'open' }]);
    const state = {
      flags: { open: true, unrelated: true },
      achievements: { unused: true as const },
      mapId: 'plains',
    };
    const result = simulateCutsceneTriggers(def, state);
    expect(result.signals).toEqual([
      { type: 'flag', flag: 'open', value: true },
    ]);

    const previous = {
      flags: { open: true },
      achievements: {},
      mapId: null,
    };
    const unchanged = simulateCutsceneTriggers(def, state, {
      previousState: previous,
    });
    expect(unchanged.signals).toEqual([]);
    expect(unchanged.status).toBe('not-triggered');
    expect(unchanged.triggers[0]?.stateMet).toBe(true);
    expect(unchanged.triggers[0]?.signalMatched).toBe(false);

    const turnedOn = simulateCutsceneTriggers(def, state, {
      previousState: {
        flags: { open: false },
        achievements: {},
        mapId: null,
      },
    });
    expect(turnedOn.signals).toEqual([
      { type: 'flag', flag: 'open', value: true },
    ]);
  });

  it('描述变化信号文本', () => {
    expect(
      describeTriggerSignal({ type: 'flag', flag: 'open', value: false }),
    ).toBe('旗帜 open → false');
    expect(
      describeTriggerSignal({ type: 'achievement', achievementId: 'a1' }),
    ).toBe('成就解锁 a1');
    expect(
      describeTriggerSignal({ type: 'enter-map', mapId: 'forest' }),
    ).toBe('进入地图 forest');
  });
});
