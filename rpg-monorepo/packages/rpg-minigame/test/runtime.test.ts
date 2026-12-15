import { describe, expect, it } from 'vitest';
import type { MiniGameDef } from '@sylvie/types';

import { MiniGameRegistry, MiniGameRuntime, createMiniGameRegistry } from '../src';
import type { MiniGamePlugin } from '../src';

interface CounterConfig {
  goal: number;
}
interface CounterState {
  count: number;
  elapsed: number;
}
type CounterAction = { type: 'count' } | { type: 'stop' };

const counterPlugin: MiniGamePlugin<CounterConfig, CounterState, CounterAction, { count: number }> = {
  kind: 'counter',
  normalizeConfig(raw) {
    return { goal: Number(raw.goal ?? 2) };
  },
  validateConfig(raw) {
    const goal = Number((raw as { goal?: unknown }).goal ?? 2);
    return goal > 0
      ? []
      : [{ severity: 'error', path: 'config.goal', message: '目标必须大于 0' }];
  },
  createState() {
    return { count: 0, elapsed: 0 };
  },
  reduce(state, action) {
    if (action.type === 'count') {
      return { state: { ...state, count: state.count + 1 }, events: ['count'] };
    }
    return {
      state: { ...state, count: -1 },
      events: ['stop'],
    };
  },
  tick(state, deltaMs) {
    return { state: { ...state, elapsed: state.elapsed + deltaMs } };
  },
  getView(state) {
    return { count: state.count };
  },
  getResult(state) {
    if (state.count < 0) {
      return { outcome: 'abandoned', rewards: [] };
    }
    if (state.count >= 2) {
      return {
        outcome: 'completed',
        rewards: [{ itemId: 'coin', count: state.count }],
      };
    }
    return null;
  },
  collectItemIds() {
    return ['coin'];
  },
};

const definition: MiniGameDef = {
  id: 'demo',
  name: '计数游戏',
  kind: 'counter',
  config: { goal: 2 },
};

describe('MiniGameRuntime', () => {
  it('按插件规则推进状态并在终态锁定结果', () => {
    const runtime = new MiniGameRuntime(counterPlugin, definition);
    expect(runtime.isFinished()).toBe(false);
    expect(runtime.getView()).toEqual({ count: 0 });
    expect(runtime.dispatch({ type: 'count' })).toEqual(['count']);
    runtime.tick(16);
    expect(runtime.getState().elapsed).toBe(16);
    runtime.dispatch({ type: 'count' });
    expect(runtime.isFinished()).toBe(true);
    expect(runtime.getResult()).toEqual({
      outcome: 'completed',
      rewards: [{ itemId: 'coin', count: 2 }],
    });
    // 结束后不再接受动作或时间推进
    expect(runtime.dispatch({ type: 'count' })).toEqual([]);
    expect(runtime.tick(100)).toEqual([]);
    expect(runtime.getState().count).toBe(2);
  });

  it('支持放弃结果与默认配置归一化', () => {
    const runtime = new MiniGameRuntime(counterPlugin, {
      ...definition,
      config: {},
    });
    expect(runtime.config).toEqual({ goal: 2 });
    runtime.dispatch({ type: 'stop' });
    expect(runtime.getResult()?.outcome).toBe('abandoned');
  });

  it('过滤非法时间步长', () => {
    const runtime = new MiniGameRuntime(counterPlugin, definition);
    runtime.tick(-5);
    runtime.tick(Number.NaN);
    expect(runtime.getState().elapsed).toBe(0);
  });
});

describe('MiniGameRegistry', () => {
  it('注册、校验配置并创建运行时', () => {
    const registry = new MiniGameRegistry();
    registry.register(counterPlugin);
    expect(registry.kinds()).toEqual(['counter']);
    expect(registry.has('counter')).toBe(true);
    expect(registry.validateConfig(definition)).toEqual([]);
    expect(
      registry.validateConfig({ ...definition, config: { goal: 0 } })[0]?.severity,
    ).toBe('error');
    const runtime = registry.createRuntime(definition, { rng: () => 0.5 });
    expect(runtime).not.toBeNull();
    expect(runtime?.definition.id).toBe('demo');
  });

  it('createMiniGameRegistry 支持直接传入插件', () => {
    const registry = createMiniGameRegistry([counterPlugin]);
    expect(registry.has('counter')).toBe(true);
    const runtime = registry.createRuntime(definition);
    expect(runtime?.dispatch({ type: 'count' })).toEqual(['count']);
  });

  it('未注册的插件类型返回错误', () => {
    const registry = new MiniGameRegistry();
    expect(registry.get('unknown')).toBeUndefined();
    expect(registry.createRuntime(definition)).toBeNull();
    expect(registry.validateConfig(definition)[0]?.message).toContain('未注册');
  });
});
