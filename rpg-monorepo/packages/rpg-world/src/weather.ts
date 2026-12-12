import type {
  WeatherDef,
  WeatherRules,
  WeatherState,
  WeatherView,
} from '@sylvie/types';

import { pickWeighted } from '@sylvie/rpg-random';

export const DEFAULT_WEATHER_MIN_DURATION = 120;
export const DEFAULT_WEATHER_MAX_DURATION = 300;
const MAX_DURATION_MINUTES = 7 * 24 * 60;

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.floor(number)));
}

export function weatherIds(rules: WeatherRules | undefined): string[] {
  if (!rules) {
    return [];
  }
  return Object.keys(rules.weathers).filter((id) => Boolean(rules.weathers[id]));
}

export function weatherDef(
  rules: WeatherRules | undefined,
  weatherId: string | null | undefined,
): WeatherDef | undefined {
  return weatherId ? rules?.weathers[weatherId] : undefined;
}

export function weatherDuration(
  rules: WeatherRules,
  rng: () => number = Math.random,
): number {
  const min = clampInteger(
    rules.minDurationMinutes,
    DEFAULT_WEATHER_MIN_DURATION,
    1,
    MAX_DURATION_MINUTES,
  );
  const max = Math.max(
    min,
    clampInteger(rules.maxDurationMinutes, DEFAULT_WEATHER_MAX_DURATION, min, MAX_DURATION_MINUTES),
  );
  return min + Math.floor(rng() * (max - min + 1));
}

/** 创建天气状态；内容包未定义天气或定义无效时返回 null。 */
export function createWeatherState(
  rules: WeatherRules | undefined,
  rng: () => number = Math.random,
  initialId?: string,
): WeatherState | null {
  const ids = weatherIds(rules);
  if (!rules || ids.length === 0) {
    return null;
  }
  const preferred = initialId ?? rules.initial;
  const id = preferred && rules.weathers[preferred] ? preferred : ids[0]!;
  return { id, remainingMinutes: weatherDuration(rules, rng) };
}

/** 选择下一个天气；cycle 优先，否则按权重随机并尽量避免连续相同。 */
export function nextWeatherId(
  rules: WeatherRules,
  currentId: string | null | undefined,
  rng: () => number = Math.random,
): string | null {
  const ids = weatherIds(rules);
  if (ids.length === 0) {
    return null;
  }
  const cycle = (rules.cycle ?? []).filter((id) => Boolean(rules.weathers[id]));
  if (cycle.length > 0) {
    const index = currentId ? cycle.indexOf(currentId) : -1;
    return cycle[(index + 1) % cycle.length] ?? cycle[0] ?? null;
  }
  const candidates =
    ids.length > 1 ? ids.filter((id) => id !== currentId) : ids;
  return (
    pickWeighted(rng, candidates, (id) => {
      const weight = rules.weights?.[id] ?? 1;
      return Number.isFinite(weight) ? Math.max(0, weight) : 1;
    }) ?? ids[0]!
  );
}

/**
 * 推进天气时间；剩余时间耗尽时切换到下一天气。
 * 返回新的不可变状态；无天气规则时返回 null。
 */
export function advanceWeatherState(
  state: WeatherState | null | undefined,
  rules: WeatherRules | undefined,
  minutes: number,
  rng: () => number = Math.random,
): WeatherState | null {
  if (!rules || weatherIds(rules).length === 0) {
    return state ?? null;
  }
  if (!state || !rules.weathers[state.id]) {
    return createWeatherState(rules, rng);
  }
  const elapsed = Math.max(0, Math.floor(Number.isFinite(minutes) ? minutes : 0));
  const remaining = state.remainingMinutes - elapsed;
  if (remaining > 0) {
    return { ...state, remainingMinutes: remaining };
  }
  const nextId = nextWeatherId(rules, state.id, rng);
  return nextId ? createWeatherState(rules, rng, nextId) : { ...state, remainingMinutes: 1 };
}

/** 校验/补全旧存档中的天气；未启用天气时返回 undefined。 */
export function normalizeWeatherState(
  input: unknown,
  rules: WeatherRules | undefined,
  rng: () => number = Math.random,
): WeatherState | undefined {
  if (!rules || weatherIds(rules).length === 0) {
    return undefined;
  }
  if (input && typeof input === 'object') {
    const value = input as Partial<WeatherState>;
    if (
      typeof value.id === 'string' &&
      rules.weathers[value.id] &&
      typeof value.remainingMinutes === 'number' &&
      Number.isFinite(value.remainingMinutes) &&
      value.remainingMinutes > 0
    ) {
      return {
        id: value.id,
        remainingMinutes: Math.floor(value.remainingMinutes),
      };
    }
  }
  return createWeatherState(rules, rng) ?? undefined;
}

export function weatherView(
  state: WeatherState | null | undefined,
  rules: WeatherRules | undefined,
): WeatherView | null {
  const def = state ? weatherDef(rules, state.id) : undefined;
  if (!def || !state) {
    return null;
  }
  return {
    id: def.id,
    name: def.name,
    icon: def.icon,
    effect: def.effect,
    description: def.description,
    remainingMinutes: Math.max(0, Math.floor(state.remainingMinutes)),
  };
}

export function weatherEncounterMultiplier(def: WeatherDef | undefined): number {
  const value = def?.encounterMultiplier ?? 1;
  return Number.isFinite(value) && value >= 0 ? value : 1;
}
