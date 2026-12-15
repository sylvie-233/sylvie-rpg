import type { MiniGameConfigIssue, MiniGamePlugin } from '@sylvie/rpg-minigame';

import type {
  FishingAction,
  FishingCatch,
  FishingMiniGameConfig,
  FishingReelState,
  FishingState,
  FishingViewState,
  NormalizedFishingFishDef,
} from './types';

export const FISHING_DEFAULTS = {
  maxCasts: 3,
  waitMinMs: 700,
  waitMaxMs: 1800,
  biteWindowMs: 1200,
  reelDurationMs: 10000,
} as const;

const MIN_DIFFICULTY = 1;
const MAX_DIFFICULTY = 5;
const MARKER_SPEED_CAP = 0.0032;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function positiveNumber(value: unknown, fallback: number): number {
  const parsed = finiteNumber(value, fallback);
  return parsed > 0 ? parsed : fallback;
}

function clampDifficulty(value: unknown): number {
  const parsed = Math.round(finiteNumber(value, 2));
  return clamp(parsed, MIN_DIFFICULTY, MAX_DIFFICULTY);
}

function normalizeFish(raw: unknown): NormalizedFishingFishDef | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const entry = raw as Record<string, unknown>;
  const itemId = typeof entry.itemId === 'string' ? entry.itemId.trim() : '';
  if (!itemId) {
    return null;
  }
  const minSize = Math.max(1, Math.round(finiteNumber(entry.minSize, 10)));
  const maxSize = Math.max(minSize, Math.round(finiteNumber(entry.maxSize, minSize + 20)));
  const requiresFlag =
    typeof entry.requiresFlag === 'string' && entry.requiresFlag.trim()
      ? entry.requiresFlag.trim()
      : undefined;
  return {
    itemId,
    weight: positiveNumber(entry.weight, 1),
    difficulty: clampDifficulty(entry.difficulty),
    minSize,
    maxSize,
    ...(requiresFlag ? { requiresFlag } : {}),
  };
}

/** 归一化配置：补齐缺省值并截断非法数值，供运行时与 UI 共用 */
export function normalizeFishingConfig(
  raw: Record<string, unknown>,
): FishingMiniGameConfig {
  const waitMinRaw = positiveNumber(raw.waitMinMs, FISHING_DEFAULTS.waitMinMs);
  const waitMaxRaw = positiveNumber(raw.waitMaxMs, FISHING_DEFAULTS.waitMaxMs);
  const waitMinMs = Math.min(waitMinRaw, waitMaxRaw);
  const waitMaxMs = Math.max(waitMinRaw, waitMaxRaw);
  const rawFish = Array.isArray(raw.fish) ? raw.fish : [];
  const fish = rawFish
    .map((entry) => normalizeFish(entry))
    .filter((entry): entry is NormalizedFishingFishDef => entry !== null);
  return {
    maxCasts: clamp(
      Math.round(positiveNumber(raw.maxCasts, FISHING_DEFAULTS.maxCasts)),
      1,
      10,
    ),
    waitMinMs,
    waitMaxMs,
    biteWindowMs: positiveNumber(raw.biteWindowMs, FISHING_DEFAULTS.biteWindowMs),
    reelDurationMs: positiveNumber(raw.reelDurationMs, FISHING_DEFAULTS.reelDurationMs),
    fish,
  };
}

/** 校验钓鱼插件配置；返回的 path 相对于 config 对象 */
export function validateFishingConfig(
  raw: unknown,
  context?: { hasItem?: (itemId: string) => boolean },
): MiniGameConfigIssue[] {
  const issues: MiniGameConfigIssue[] = [];
  const error = (path: string, message: string): void => {
    issues.push({ severity: 'error', path, message });
  };
  const warn = (path: string, message: string): void => {
    issues.push({ severity: 'warning', path, message });
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return [{ severity: 'error', path: '', message: '钓鱼配置必须是对象' }];
  }
  const config = raw as Record<string, unknown>;

  if (config.maxCasts !== undefined) {
    if (
      typeof config.maxCasts !== 'number' ||
      !Number.isInteger(config.maxCasts) ||
      config.maxCasts < 1 ||
      config.maxCasts > 10
    ) {
      error('maxCasts', '每局抛竿次数必须是 1-10 的整数');
    }
  }
  const timingFields: Array<[string, string, number]> = [
    ['waitMinMs', '最短等待时间', 100],
    ['waitMaxMs', '最长等待时间', 100],
    ['biteWindowMs', '咬钩窗口', 200],
    ['reelDurationMs', '收线时限', 1000],
  ];
  for (const [key, label, min] of timingFields) {
    const value = config[key];
    if (value === undefined) {
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min) {
      error(key, `${label}必须是不小于 ${min} 的毫秒数`);
    }
  }
  if (
    typeof config.waitMinMs === 'number' &&
    typeof config.waitMaxMs === 'number' &&
    Number.isFinite(config.waitMinMs) &&
    Number.isFinite(config.waitMaxMs) &&
    config.waitMinMs > config.waitMaxMs
  ) {
    error('waitMaxMs', '最长等待时间不能小于最短等待时间');
  }

  if (!Array.isArray(config.fish) || config.fish.length === 0) {
    error('fish', '至少需要配置一种鱼类');
    return issues;
  }
  const seen = new Set<string>();
  const hasEligibleWithoutFlag: boolean[] = [];
  config.fish.forEach((rawFish, index) => {
    const path = `fish[${index}]`;
    if (!rawFish || typeof rawFish !== 'object' || Array.isArray(rawFish)) {
      error(path, '鱼类配置必须是对象');
      return;
    }
    const fish = rawFish as Record<string, unknown>;
    const itemId = typeof fish.itemId === 'string' ? fish.itemId.trim() : '';
    if (!itemId) {
      error(`${path}.itemId`, '鱼类缺少物品 ID');
    } else {
      if (seen.has(itemId)) {
        warn(`${path}.itemId`, `鱼类物品重复出现：${itemId}`);
      }
      seen.add(itemId);
      if (context?.hasItem && !context.hasItem(itemId)) {
        error(`${path}.itemId`, `鱼类物品不存在：${itemId}`);
      }
    }
    if (
      typeof fish.weight !== 'number' ||
      !Number.isFinite(fish.weight) ||
      fish.weight <= 0
    ) {
      error(`${path}.weight`, '权重必须是大于 0 的数字');
    }
    if (fish.difficulty !== undefined) {
      if (
        typeof fish.difficulty !== 'number' ||
        !Number.isInteger(fish.difficulty) ||
        fish.difficulty < MIN_DIFFICULTY ||
        fish.difficulty > MAX_DIFFICULTY
      ) {
        error(`${path}.difficulty`, '难度必须是 1-5 的整数');
      }
    }
    const minSize = fish.minSize;
    const maxSize = fish.maxSize;
    if (minSize !== undefined) {
      if (typeof minSize !== 'number' || !Number.isFinite(minSize) || minSize <= 0) {
        error(`${path}.minSize`, '最小尺寸必须是大于 0 的数字');
      }
    }
    if (maxSize !== undefined) {
      if (typeof maxSize !== 'number' || !Number.isFinite(maxSize) || maxSize <= 0) {
        error(`${path}.maxSize`, '最大尺寸必须是大于 0 的数字');
      }
    }
    if (
      typeof minSize === 'number' &&
      typeof maxSize === 'number' &&
      Number.isFinite(minSize) &&
      Number.isFinite(maxSize) &&
      minSize > maxSize
    ) {
      error(`${path}.minSize`, '最小尺寸不能大于最大尺寸');
    }
    if (fish.requiresFlag !== undefined) {
      if (typeof fish.requiresFlag !== 'string' || !fish.requiresFlag.trim()) {
        error(`${path}.requiresFlag`, 'requiresFlag 必须是非空字符串');
      }
    }
    const hasFlag = typeof fish.requiresFlag === 'string' && fish.requiresFlag.trim();
    if (!hasFlag) {
      hasEligibleWithoutFlag.push(true);
    }
  });
  if (seen.size > 0 && hasEligibleWithoutFlag.length === 0) {
    warn('fish', '所有鱼类都设置了 requiresFlag，未解锁时可能无法钓到任何鱼');
  }
  void context;
  return issues;
}

/** 按权重与旗帜条件选择鱼类；返回配置下标，无可用鱼时返回 -1 */
export function selectFishingFish(
  fish: NormalizedFishingFishDef[],
  flags: Record<string, boolean>,
  rng: () => number,
): number {
  let totalWeight = 0;
  const eligible: Array<{ index: number; weight: number }> = [];
  fish.forEach((entry, index) => {
    if (entry.requiresFlag && !flags[entry.requiresFlag]) {
      return;
    }
    if (entry.weight <= 0) {
      return;
    }
    eligible.push({ index, weight: entry.weight });
    totalWeight += entry.weight;
  });
  if (eligible.length === 0 || totalWeight <= 0) {
    return -1;
  }
  const roll = clamp(rng(), 0, 0.999999999) * totalWeight;
  let cursor = 0;
  for (const entry of eligible) {
    cursor += entry.weight;
    if (roll < cursor) {
      return entry.index;
    }
  }
  return eligible[eligible.length - 1]?.index ?? -1;
}

/** 在鱼种尺寸范围内掷出整数尺寸 */
export function rollFishingSize(
  fish: NormalizedFishingFishDef,
  rng: () => number,
): number {
  const min = Math.max(1, Math.round(fish.minSize));
  const max = Math.max(min, Math.round(fish.maxSize));
  if (min === max) {
    return min;
  }
  return min + Math.floor(clamp(rng(), 0, 0.999999999) * (max - min + 1));
}

export interface FishingReelParams {
  requiredHits: number;
  maxMisses: number;
  zoneWidth: number;
  speedPerMs: number;
}

/** 根据难度计算收线阶段参数（1 最简单，5 最难） */
export function fishingReelParams(difficulty: number): FishingReelParams {
  const level = clamp(Math.round(difficulty), MIN_DIFFICULTY, MAX_DIFFICULTY);
  return {
    requiredHits: Math.min(5, 1 + Math.ceil(level / 2)),
    maxMisses: level >= 4 ? 2 : 3,
    zoneWidth: clamp(0.34 - (level - 1) * 0.045, 0.12, 0.4),
    speedPerMs: 0.00075 + (level - 1) * 0.00016,
  };
}

function randomZoneStart(zoneWidth: number, rng: () => number): number {
  const maxStart = Math.max(0, 1 - zoneWidth);
  return clamp(rng(), 0, 0.999999999) * maxStart;
}

function createInitialState(): FishingState {
  return {
    phase: 'ready',
    castsUsed: 0,
    catches: [],
    waitRemainingMs: 0,
    biteRemainingMs: 0,
    biteDelayMs: 0,
    pendingFishIndex: -1,
    pendingSize: 0,
    pendingDifficulty: 0,
    reel: null,
    lastOutcome: null,
    finishReason: null,
  };
}

function createReel(
  fish: NormalizedFishingFishDef,
  size: number,
  config: FishingMiniGameConfig,
  rng: () => number,
): FishingReelState {
  const params = fishingReelParams(fish.difficulty);
  const zoneStart = randomZoneStart(params.zoneWidth, rng);
  return {
    itemId: fish.itemId,
    difficulty: fish.difficulty,
    size,
    requiredHits: params.requiredHits,
    hits: 0,
    misses: 0,
    maxMisses: params.maxMisses,
    durationMs: config.reelDurationMs,
    timeRemainingMs: config.reelDurationMs,
    marker: 0,
    direction: 1,
    zoneStart,
    zoneWidth: params.zoneWidth,
    speedPerMs: params.speedPerMs,
  };
}

function createEscapedState(
  state: FishingState,
  itemId: string,
  size: number,
): FishingState {
  return {
    ...state,
    phase: 'escaped',
    reel: null,
    lastOutcome: { type: 'escaped', itemId, size },
  };
}

function setCaught(
  state: FishingState,
  catchEntry: FishingCatch,
): FishingState {
  return {
    ...state,
    catches: [...state.catches, catchEntry],
    lastOutcome: {
      type: 'caught',
      itemId: catchEntry.itemId,
      size: catchEntry.size,
    },
    reel: null,
  };
}

function finishWithOutcome(
  config: FishingMiniGameConfig,
  state: FishingState,
): FishingState {
  if (state.castsUsed >= config.maxCasts) {
    return {
      ...state,
      phase: 'finished',
      finishReason: 'completed',
      reel: null,
    };
  }
  return state;
}

/** 钓鱼插件：可独立复用，不依赖 React、DOM 或具体内容包 */
export const FISHING_MINI_GAME_PLUGIN: MiniGamePlugin<
  FishingMiniGameConfig,
  FishingState,
  FishingAction,
  FishingViewState
> = {
  kind: 'fishing',

  normalizeConfig(raw) {
    return normalizeFishingConfig(raw);
  },

  validateConfig(raw, context) {
    return validateFishingConfig(raw, context);
  },

  createState() {
    return createInitialState();
  },

  collectItemIds(config) {
    return config.fish.map((fish) => fish.itemId);
  },

  reduce(state, action, context) {
    const { config, rng } = context;
    if (state.phase === 'finished') {
      return { state };
    }
    switch (action.type) {
      case 'cast': {
        if (state.phase !== 'ready' && state.phase !== 'caught' && state.phase !== 'escaped') {
          return { state };
        }
        if (state.castsUsed >= config.maxCasts) {
          return { state: { ...state, phase: 'finished', finishReason: 'completed', reel: null } };
        }
        const wait =
          config.waitMinMs +
          clamp(rng(), 0, 0.999999999) * (config.waitMaxMs - config.waitMinMs);
        return {
          state: {
            ...state,
            phase: 'waiting',
            castsUsed: state.castsUsed + 1,
            waitRemainingMs: wait,
            biteDelayMs: wait,
            biteRemainingMs: 0,
            pendingFishIndex: -1,
            pendingSize: 0,
            pendingDifficulty: 0,
            reel: null,
            lastOutcome: null,
          },
          events: ['cast'],
        };
      }
      case 'hook': {
        if (state.phase !== 'bite') {
          return { state };
        }
        const fish = config.fish[state.pendingFishIndex];
        if (!fish) {
          return { state };
        }
        const reel = createReel(fish, state.pendingSize, config, rng);
        return {
          state: { ...state, phase: 'reeling', reel, biteRemainingMs: 0 },
          events: ['hook'],
        };
      }
      case 'reel': {
        if (state.phase !== 'reeling' || !state.reel) {
          return { state };
        }
        const reel = state.reel;
        const inZone =
          reel.marker >= reel.zoneStart &&
          reel.marker <= reel.zoneStart + reel.zoneWidth;
        if (inZone) {
          const hits = reel.hits + 1;
          if (hits >= reel.requiredHits) {
            const caught = setCaught(state, {
              itemId: reel.itemId,
              size: reel.size,
              difficulty: reel.difficulty,
            });
            return {
              state: finishWithOutcome(config, { ...caught, phase: 'caught' }),
              events: ['hit', 'catch'],
            };
          }
          const nextSpeed = Math.min(MARKER_SPEED_CAP, reel.speedPerMs * 1.08);
          const nextReel: FishingReelState = {
            ...reel,
            hits,
            marker: 0,
            direction: 1,
            speedPerMs: nextSpeed,
            zoneStart: randomZoneStart(reel.zoneWidth, rng),
          };
          return {
            state: { ...state, reel: nextReel },
            events: ['hit'],
          };
        }
        const misses = reel.misses + 1;
        if (misses >= reel.maxMisses) {
          const escaped = finishWithOutcome(
            config,
            createEscapedState(state, reel.itemId, reel.size),
          );
          return { state: escaped, events: ['miss', 'escape'] };
        }
        const nextReel: FishingReelState = {
          ...reel,
          misses,
          marker: 0,
          direction: 1,
          zoneStart: randomZoneStart(reel.zoneWidth, rng),
        };
        return { state: { ...state, reel: nextReel }, events: ['miss'] };
      }
      case 'leave': {
        return {
          state: {
            ...state,
            phase: 'finished',
            finishReason: 'abandoned',
            reel: null,
          },
          events: ['leave'],
        };
      }
    }
    return { state };
  },

  tick(state, deltaMs, context) {
    const { config, rng, flags } = context;
    if (state.phase === 'finished' || deltaMs <= 0) {
      return { state };
    }
    if (state.phase === 'waiting') {
      const remaining = state.waitRemainingMs - deltaMs;
      if (remaining > 0) {
        return { state: { ...state, waitRemainingMs: remaining } };
      }
      const fishIndex = selectFishingFish(config.fish, flags, rng);
      if (fishIndex < 0) {
        // 没有可上钩的鱼：退还本次抛竿并回到待机
        return {
          state: {
            ...state,
            phase: 'ready',
            waitRemainingMs: 0,
            castsUsed: Math.max(0, state.castsUsed - 1),
          },
          events: ['no-fish'],
        };
      }
      const fish = config.fish[fishIndex];
      const size = fish ? rollFishingSize(fish, rng) : 0;
      return {
        state: {
          ...state,
          phase: 'bite',
          waitRemainingMs: 0,
          biteRemainingMs: config.biteWindowMs,
          pendingFishIndex: fishIndex,
          pendingSize: size,
          pendingDifficulty: fish?.difficulty ?? 1,
          lastOutcome: null,
        },
        events: ['bite'],
      };
    }
    if (state.phase === 'bite') {
      const remaining = state.biteRemainingMs - deltaMs;
      if (remaining > 0) {
        return { state: { ...state, biteRemainingMs: remaining } };
      }
      const escaped: FishingState = {
        ...state,
        phase: 'escaped',
        biteRemainingMs: 0,
        lastOutcome: { type: 'missed' },
        reel: null,
      };
      return {
        state: finishWithOutcome(config, escaped),
        events: ['missed'],
      };
    }
    if (state.phase === 'reeling' && state.reel) {
      const reel = state.reel;
      const remaining = reel.timeRemainingMs - deltaMs;
      if (remaining <= 0) {
        const escaped = finishWithOutcome(
          config,
          createEscapedState(state, reel.itemId, reel.size),
        );
        return { state: escaped, events: ['escape'] };
      }
      let marker = reel.marker;
      let direction: 1 | -1 = reel.direction;
      let distanceLeft = deltaMs * reel.speedPerMs;
      let guard = 0;
      while (distanceLeft > 1e-9 && guard < 64) {
        guard += 1;
        const boundary = direction > 0 ? 1 : 0;
        const distanceToBoundary = Math.abs(boundary - marker);
        if (distanceToBoundary <= 1e-9) {
          direction = direction > 0 ? -1 : 1;
          continue;
        }
        if (distanceLeft <= distanceToBoundary) {
          marker += direction * distanceLeft;
          distanceLeft = 0;
        } else {
          marker = boundary;
          distanceLeft -= distanceToBoundary;
          direction = direction > 0 ? -1 : 1;
        }
      }
      marker = clamp(marker, 0, 1);
      return {
        state: {
          ...state,
          reel: {
            ...reel,
            marker,
            direction,
            timeRemainingMs: remaining,
          },
        },
      };
    }
    return { state };
  },

  getView(state, config) {
    return {
      phase: state.phase,
      castsUsed: state.castsUsed,
      maxCasts: config.maxCasts,
      castsRemaining: Math.max(0, config.maxCasts - state.castsUsed),
      waitRemainingMs: state.waitRemainingMs,
      biteRemainingMs: state.biteRemainingMs,
      biteWindowMs: config.biteWindowMs,
      catches: state.catches.map((entry) => ({ ...entry })),
      reel: state.reel ? { ...state.reel } : null,
      lastOutcome: state.lastOutcome ? { ...state.lastOutcome } : null,
      finishReason: state.finishReason,
    };
  },

  getResult(state) {
    if (state.phase !== 'finished') {
      return null;
    }
    const counts = new Map<string, number>();
    for (const entry of state.catches) {
      counts.set(entry.itemId, (counts.get(entry.itemId) ?? 0) + 1);
    }
    const rewards = [...counts.entries()].map(([itemId, count]) => ({
      itemId,
      count,
    }));
    return {
      outcome: state.finishReason === 'abandoned' ? 'abandoned' : 'completed',
      rewards,
      metadata: {
        castsUsed: state.castsUsed,
        catches: state.catches.map((entry) => ({ ...entry })),
      },
    };
  },

  isFinished(state) {
    return state.phase === 'finished';
  },
};
