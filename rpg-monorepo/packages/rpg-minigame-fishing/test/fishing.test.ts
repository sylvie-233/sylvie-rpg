import { describe, expect, it } from 'vitest';
import { MiniGameRuntime } from '@sylvie/rpg-minigame';
import type { MiniGameDef } from '@sylvie/types';

import {
  FISHING_MINI_GAME_PLUGIN,
  fishingReelParams,
  normalizeFishingConfig,
  rollFishingSize,
  selectFishingFish,
  validateFishingConfig,
} from '../src';
import type { FishingAction, FishingMiniGameConfig, FishingState, FishingViewState } from '../src';

function constantRng(value: number): () => number {
  return () => value;
}

function makeDef(config: Record<string, unknown>): MiniGameDef {
  return { id: 'test_fishing', name: '测试垂钓', kind: 'fishing', config };
}

const baseConfig: FishingMiniGameConfig = normalizeFishingConfig({
  maxCasts: 1,
  waitMinMs: 100,
  waitMaxMs: 100,
  biteWindowMs: 500,
  reelDurationMs: 5000,
  fish: [
    {
      itemId: 'river_trout',
      weight: 1,
      difficulty: 1,
      minSize: 20,
      maxSize: 30,
    },
  ],
});

function createRuntime(
  config: Record<string, unknown>,
  options: { rng?: () => number; flags?: Record<string, boolean> } = {},
) {
  return new MiniGameRuntime<FishingMiniGameConfig, FishingState, FishingAction, FishingViewState>(
    FISHING_MINI_GAME_PLUGIN,
    makeDef(config),
    {
      rng: options.rng ?? constantRng(0),
      flags: options.flags ?? {},
    },
  );
}

describe('fishing plugin 配置校验与归一化', () => {
  it('归一化补齐缺省值并修正非法范围', () => {
    const config = normalizeFishingConfig({
      waitMinMs: 900,
      waitMaxMs: 300,
      maxCasts: 99,
      fish: [
        { itemId: 'a', weight: 2, difficulty: 9, minSize: 30, maxSize: 10 },
        { itemId: '' },
        'invalid',
      ],
    });
    expect(config.maxCasts).toBe(10);
    expect(config.waitMinMs).toBe(300);
    expect(config.waitMaxMs).toBe(900);
    expect(config.biteWindowMs).toBe(1200);
    expect(config.fish).toEqual([
      {
        itemId: 'a',
        weight: 2,
        difficulty: 5,
        minSize: 30,
        maxSize: 30,
      },
    ]);
  });

  it('合法配置通过校验', () => {
    const issues = validateFishingConfig(
      {
        maxCasts: 3,
        waitMinMs: 700,
        waitMaxMs: 1800,
        biteWindowMs: 1200,
        reelDurationMs: 10000,
        fish: [{ itemId: 'river_trout', weight: 10, difficulty: 2, minSize: 20, maxSize: 40 }],
      },
      { hasItem: (id) => id === 'river_trout' },
    );
    expect(issues).toEqual([]);
  });

  it('报告缺失鱼表、非法字段与不存在的物品', () => {
    const issues = validateFishingConfig({
      maxCasts: 0,
      waitMinMs: 2000,
      waitMaxMs: 500,
      biteWindowMs: 50,
      reelDurationMs: 100,
      fish: [
        { itemId: 'missing', weight: 0, difficulty: 8, minSize: 30, maxSize: 10 },
        { itemId: 'missing', weight: 1, requiresFlag: '' },
      ],
    }, { hasItem: () => false });
    const byPath = new Map(issues.map((issue) => [issue.path, issue]));
    expect(byPath.get('maxCasts')?.severity).toBe('error');
    expect(byPath.get('waitMaxMs')?.severity).toBe('error');
    expect(byPath.get('biteWindowMs')?.severity).toBe('error');
    expect(byPath.get('reelDurationMs')?.severity).toBe('error');
    expect(byPath.get('fish[0].itemId')?.message).toContain('不存在');
    expect(byPath.get('fish[0].weight')?.severity).toBe('error');
    expect(byPath.get('fish[0].difficulty')?.severity).toBe('error');
    expect(byPath.get('fish[0].minSize')?.severity).toBe('error');
    expect(
      issues.some(
        (issue) => issue.path === 'fish[1].itemId' && issue.severity === 'warning',
      ),
    ).toBe(true);
    expect(byPath.get('fish[1].requiresFlag')?.severity).toBe('error');
    expect(validateFishingConfig({})[0]?.message).toContain('至少需要');
    expect(validateFishingConfig([])[0]?.message).toContain('必须是对象');
  });

  it('警告所有鱼类均带解锁旗帜', () => {
    const issues = validateFishingConfig({
      fish: [{ itemId: 'a', weight: 1, requiresFlag: 'flag_a' }],
    });
    expect(issues.some((issue) => issue.severity === 'warning')).toBe(true);
  });
});

describe('fishing 辅助函数', () => {
  it('按权重与解锁旗帜选择鱼类', () => {
    const fish = normalizeFishingConfig({
      fish: [
        { itemId: 'rare', weight: 100, requiresFlag: 'rare_flag' },
        { itemId: 'common', weight: 1 },
      ],
    }).fish;
    expect(selectFishingFish(fish, {}, constantRng(0))).toBe(1);
    expect(selectFishingFish(fish, { rare_flag: true }, constantRng(0))).toBe(0);
    expect(selectFishingFish(fish, {}, constantRng(0.5))).toBe(1);
  });

  it('按权重区间选择与尺寸掷点', () => {
    const fish = normalizeFishingConfig({
      fish: [
        { itemId: 'a', weight: 1, minSize: 10, maxSize: 20 },
        { itemId: 'b', weight: 3, minSize: 10, maxSize: 20 },
      ],
    }).fish;
    expect(selectFishingFish(fish, {}, constantRng(0.5))).toBe(1);
    expect(selectFishingFish(fish, {}, constantRng(0.1))).toBe(0);
    expect(selectFishingFish([], {}, constantRng(0))).toBe(-1);
    expect(rollFishingSize(fish[0]!, constantRng(0))).toBe(10);
    expect(rollFishingSize(fish[0]!, constantRng(0.999))).toBe(20);
  });

  it('难度递增提高收线要求', () => {
    const easy = fishingReelParams(1);
    const hard = fishingReelParams(5);
    expect(easy.requiredHits).toBe(2);
    expect(hard.requiredHits).toBe(4);
    expect(hard.zoneWidth).toBeLessThan(easy.zoneWidth);
    expect(hard.speedPerMs).toBeGreaterThan(easy.speedPerMs);
    expect(hard.maxMisses).toBeLessThan(easy.maxMisses);
  });
});

describe('fishing 运行时状态机', () => {
  it('完成抛竿、咬钩、收线并钓起鱼', () => {
    const runtime = createRuntime({ ...baseConfig });
    expect(runtime.getView().phase).toBe('ready');

    runtime.dispatch({ type: 'cast' });
    let view = runtime.getView();
    expect(view.phase).toBe('waiting');
    expect(view.castsUsed).toBe(1);
    expect(view.waitRemainingMs).toBe(100);

    runtime.tick(100);
    view = runtime.getView();
    expect(view.phase).toBe('bite');
    expect(view.biteRemainingMs).toBe(500);

    runtime.dispatch({ type: 'hook' });
    view = runtime.getView();
    expect(view.phase).toBe('reeling');
    expect(view.reel?.requiredHits).toBe(2);
    expect(view.reel?.zoneStart).toBe(0);
    expect(view.reel?.size).toBe(20);

    runtime.dispatch({ type: 'reel' });
    view = runtime.getView();
    expect(view.phase).toBe('reeling');
    expect(view.reel?.hits).toBe(1);

    runtime.dispatch({ type: 'reel' });
    view = runtime.getView();
    expect(view.phase).toBe('finished');
    expect(view.finishReason).toBe('completed');
    expect(view.catches).toEqual([
      { itemId: 'river_trout', size: 20, difficulty: 1 },
    ]);
    expect(runtime.getResult()).toEqual({
      outcome: 'completed',
      rewards: [{ itemId: 'river_trout', count: 1 }],
      metadata: {
        castsUsed: 1,
        catches: [{ itemId: 'river_trout', size: 20, difficulty: 1 }],
      },
    });
  });

  it('指针在收线阶段移动且超时逃脱', () => {
    const runtime = createRuntime({
      ...baseConfig,
      maxCasts: 2,
      reelDurationMs: 1000,
    });
    runtime.dispatch({ type: 'cast' });
    runtime.tick(100);
    runtime.dispatch({ type: 'hook' });
    runtime.tick(200);
    const moved = runtime.getView().reel;
    expect(moved?.marker).toBeCloseTo(0.15);
    expect(moved?.timeRemainingMs).toBe(800);
    runtime.tick(900);
    const view = runtime.getView();
    expect(view.phase).toBe('escaped');
    expect(view.lastOutcome?.type).toBe('escaped');
    expect(view.castsRemaining).toBe(1);
    expect(runtime.getResult()).toBeNull();
  });

  it('失误次数耗尽后鱼逃走，最后一次抛竿后结束', () => {
    const runtime = createRuntime({
      maxCasts: 1,
      waitMinMs: 100,
      waitMaxMs: 100,
      biteWindowMs: 500,
      reelDurationMs: 5000,
      fish: [{ itemId: 'moon_carp', weight: 1, difficulty: 5, minSize: 50, maxSize: 50 }],
    });
    runtime.dispatch({ type: 'cast' });
    runtime.tick(100);
    runtime.dispatch({ type: 'hook' });
    const initial = runtime.getView().reel;
    expect(initial?.maxMisses).toBe(2);
    // 移动 300ms 使指针离开起点判定区
    runtime.tick(300);
    runtime.dispatch({ type: 'reel' });
    let view = runtime.getView();
    expect(view.phase).toBe('reeling');
    expect(view.reel?.misses).toBe(1);
    runtime.tick(300);
    runtime.dispatch({ type: 'reel' });
    view = runtime.getView();
    expect(view.phase).toBe('finished');
    expect(view.finishReason).toBe('completed');
    expect(view.reel).toBeNull();
    expect(view.catches).toEqual([]);
    expect(view.lastOutcome?.type).toBe('escaped');
    expect(runtime.getResult()?.rewards).toEqual([]);
  });

  it('错过咬钩窗口会逃走，并可再次抛竿', () => {
    const runtime = createRuntime({ ...baseConfig, maxCasts: 2 });
    runtime.dispatch({ type: 'cast' });
    runtime.tick(100);
    expect(runtime.getView().phase).toBe('bite');
    runtime.tick(500);
    const view = runtime.getView();
    expect(view.phase).toBe('escaped');
    expect(view.lastOutcome?.type).toBe('missed');
    expect(view.castsRemaining).toBe(1);
    runtime.dispatch({ type: 'cast' });
    expect(runtime.getView().phase).toBe('waiting');
    expect(runtime.getView().castsUsed).toBe(2);
  });

  it('提前离开会保留已钓到的鱼并标记 abandoned', () => {
    const runtime = createRuntime({ ...baseConfig, maxCasts: 2 });
    runtime.dispatch({ type: 'cast' });
    runtime.tick(100);
    runtime.dispatch({ type: 'hook' });
    runtime.dispatch({ type: 'reel' });
    runtime.dispatch({ type: 'reel' });
    expect(runtime.getView().phase).toBe('caught');
    expect(runtime.getResult()).toBeNull();
    runtime.dispatch({ type: 'leave' });
    const view = runtime.getView();
    expect(view.phase).toBe('finished');
    expect(view.finishReason).toBe('abandoned');
    expect(runtime.getResult()).toMatchObject({
      outcome: 'abandoned',
      rewards: [{ itemId: 'river_trout', count: 1 }],
    });
  });

  it('稀有鱼受旗帜限制，无可用鱼时退还抛竿', () => {
    const config = {
      maxCasts: 1,
      waitMinMs: 100,
      waitMaxMs: 100,
      biteWindowMs: 500,
      reelDurationMs: 5000,
      fish: [{ itemId: 'starlight_koi', weight: 1, requiresFlag: 'star_echo_cleared' }],
    };
    const runtime = createRuntime(config);
    runtime.dispatch({ type: 'cast' });
    runtime.tick(100);
    const view = runtime.getView();
    expect(view.phase).toBe('ready');
    expect(view.castsUsed).toBe(0);
  });

  it('非当前阶段动作被忽略，结束后拒绝推进', () => {
    const runtime = createRuntime({ ...baseConfig, maxCasts: 2 });
    expect(runtime.dispatch({ type: 'hook' })).toEqual([]);
    expect(runtime.dispatch({ type: 'reel' })).toEqual([]);
    runtime.dispatch({ type: 'leave' });
    expect(runtime.getView().phase).toBe('finished');
    runtime.dispatch({ type: 'cast' });
    runtime.tick(100);
    expect(runtime.getView().phase).toBe('finished');
    expect(runtime.getView().castsUsed).toBe(0);
  });
});
