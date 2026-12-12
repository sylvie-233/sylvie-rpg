import type { WeatherDef, WeatherRules } from '@sylvie/types';

export const WEATHERS: Record<string, WeatherDef> = {
  clear: {
    id: 'clear',
    name: '晴朗',
    icon: 'weather-clear',
    effect: 'clear',
    description: '月光清澈，视野良好。',
  },
  rain: {
    id: 'rain',
    name: '细雨',
    icon: 'weather-rain',
    effect: 'rain',
    encounterMultiplier: 1.2,
    battle: { elementDamage: { thunder: 1.2 }, accuracyModifier: -0.03 },
    description: '细雨打湿了道路，魔物更容易靠近。',
  },
  fog: {
    id: 'fog',
    name: '薄雾',
    icon: 'weather-fog',
    effect: 'fog',
    encounterMultiplier: 1.15,
    battle: { accuracyModifier: -0.1 },
    description: '雾气笼罩着原野，能见度下降。',
  },
  snow: {
    id: 'snow',
    name: '落雪',
    icon: 'weather-snow',
    effect: 'snow',
    encounterMultiplier: 1.1,
    battle: { elementDamage: { ice: 1.2 } },
    description: '细雪落在肩头，脚步声变得清晰。',
  },
  storm: {
    id: 'storm',
    name: '雷雨',
    icon: 'weather-storm',
    effect: 'storm',
    encounterMultiplier: 1.4,
    battle: { elementDamage: { thunder: 1.35 }, accuracyModifier: -0.05 },
    description: '雷声在云层深处滚动，魔物蠢蠢欲动。',
  },
};

export const WEATHER_RULES: WeatherRules = {
  weathers: WEATHERS,
  initial: 'clear',
  minDurationMinutes: 120,
  maxDurationMinutes: 300,
  cycle: ['clear', 'clear', 'rain', 'fog', 'clear', 'snow', 'storm'],
};
