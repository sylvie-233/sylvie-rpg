import { describe, expect, it } from 'vitest';

import type { WeatherRules } from '@sylvie/types';

import {
  advanceWeatherState,
  createWeatherState,
  normalizeWeatherState,
  weatherEncounterMultiplier,
  weatherView,
} from '../src';

const RULES: WeatherRules = {
  weathers: {
    clear: {
      id: 'clear',
      name: '晴朗',
      icon: 'weather-clear',
      effect: 'clear',
    },
    rain: {
      id: 'rain',
      name: '细雨',
      icon: 'weather-rain',
      effect: 'rain',
      encounterMultiplier: 1.25,
    },
    fog: {
      id: 'fog',
      name: '薄雾',
      icon: 'weather-fog',
      effect: 'fog',
      encounterMultiplier: 1.1,
    },
  },
  initial: 'clear',
  minDurationMinutes: 10,
  maxDurationMinutes: 10,
  cycle: ['clear', 'rain', 'fog'],
};

describe('通用天气模块', () => {
  it('创建初始天气并按轮换推进', () => {
    const state = createWeatherState(RULES, () => 0.5);
    expect(state).toEqual({ id: 'clear', remainingMinutes: 10 });

    const stillClear = advanceWeatherState(state, RULES, 5, () => 0.5);
    expect(stillClear).toEqual({ id: 'clear', remainingMinutes: 5 });

    const rain = advanceWeatherState(stillClear, RULES, 5, () => 0.5);
    expect(rain?.id).toBe('rain');
    expect(rain?.remainingMinutes).toBe(10);

    const fog = advanceWeatherState(rain, RULES, 10, () => 0.5);
    expect(fog?.id).toBe('fog');
  });

  it('旧存档缺失天气时回落到初始天气', () => {
    expect(normalizeWeatherState(undefined, RULES, () => 0.5)).toEqual({
      id: 'clear',
      remainingMinutes: 10,
    });
    expect(normalizeWeatherState({ id: 'unknown', remainingMinutes: 99 }, RULES)).toEqual({
      id: 'clear',
      remainingMinutes: 10,
    });
    expect(normalizeWeatherState(undefined, undefined)).toBeUndefined();
  });

  it('生成天气视图与遇敌倍率', () => {
    const state = { id: 'rain', remainingMinutes: 4 };
    expect(weatherView(state, RULES)).toMatchObject({
      id: 'rain',
      name: '细雨',
      effect: 'rain',
      remainingMinutes: 4,
    });
    expect(weatherEncounterMultiplier(RULES.weathers.rain)).toBe(1.25);
    expect(weatherEncounterMultiplier(undefined)).toBe(1);
  });
});
