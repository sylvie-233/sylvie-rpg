import { describe, expect, it } from 'vitest';

import { MiniGameRuntime } from '@sylvie/rpg-minigame';

import {
  DICE_MINI_GAME_PLUGIN,
  normalizeDiceConfig,
  validateDiceConfig,
} from '../src';
import type { DiceAction, DiceState, DiceViewState } from '../src';

function createRuntime(config: Record<string, unknown>, rolls: number[]) {
  let index = 0;
  return new MiniGameRuntime<ReturnType<typeof normalizeDiceConfig>, DiceState, DiceAction, DiceViewState>(
    DICE_MINI_GAME_PLUGIN,
    {
      id: 'lucky_dice',
      name: '测试骰子',
      kind: 'dice',
      config,
    },
    {
      rng: () => rolls[index++] ?? 0.5,
    },
  );
}

describe('dice 插件配置', () => {
  it('归一化与校验合法/非法配置', () => {
    expect(normalizeDiceConfig({})).toEqual({ rounds: 3, diceSides: 6, payout: 25 });
    expect(normalizeDiceConfig({ rounds: 99, diceSides: 1, payout: -5 })).toEqual({
      rounds: 10,
      diceSides: 2,
      payout: 1,
    });
    expect(validateDiceConfig({ rounds: 3, diceSides: 6, payout: 25 })).toEqual([]);
    expect(validateDiceConfig('bad')).not.toEqual([]);
    const issues = validateDiceConfig({ rounds: 0, diceSides: 30, payout: 0 });
    expect(issues.map((issue) => issue.path)).toEqual(['rounds', 'diceSides', 'payout']);
  });
});

describe('dice 小游戏状态机', () => {
  it('多回合猜大小累计胜负并在结束发放金币', () => {
    // 骰子 6 面：0.99 -> 6，0.1 -> 1，0.6 -> 4
    const runtime = createRuntime({ rounds: 3, diceSides: 6, payout: 25 }, [0.99, 0.1, 0.6]);
    runtime.dispatch({ type: 'guess', choice: 'high' });
    expect(runtime.getView().lastRoll).toBe(6);
    expect(runtime.getView().lastWin).toBe(true);
    expect(runtime.getView().wins).toBe(1);
    runtime.dispatch({ type: 'guess', choice: 'high' });
    expect(runtime.getView().lastRoll).toBe(1);
    expect(runtime.getView().lastWin).toBe(false);
    expect(runtime.getView().phase).toBe('ready');
    runtime.dispatch({ type: 'guess', choice: 'low' });
    expect(runtime.getView().lastRoll).toBe(4);
    expect(runtime.getView().lastWin).toBe(false);
    expect(runtime.isFinished()).toBe(true);
    expect(runtime.getView().finishReason).toBe('completed');
    expect(runtime.finish()).toMatchObject({
      outcome: 'completed',
      gold: 25,
      metadata: { wins: 1, losses: 2, roundsPlayed: 3 },
    });
  });

  it('提前离开保留已赢得金币并结束', () => {
    const runtime = createRuntime({ rounds: 5, diceSides: 6, payout: 40 }, [0.99]);
    runtime.dispatch({ type: 'guess', choice: 'high' });
    runtime.dispatch({ type: 'leave' });
    expect(runtime.isFinished()).toBe(true);
    expect(runtime.getView().finishReason).toBe('abandoned');
    expect(runtime.finish()).toMatchObject({ outcome: 'abandoned', gold: 40 });
    expect(runtime.dispatch({ type: 'guess', choice: 'low' })).toEqual([]);
  });

  it('完成所有回合后忽略额外动作', () => {
    const runtime = createRuntime({ rounds: 1, diceSides: 4, payout: 10 }, [0.9]);
    runtime.dispatch({ type: 'guess', choice: 'high' });
    expect(runtime.isFinished()).toBe(true);
    const before = runtime.getState();
    runtime.dispatch({ type: 'guess', choice: 'low' });
    expect(runtime.getState()).toBe(before);
  });
});
