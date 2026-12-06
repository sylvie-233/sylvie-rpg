import type { Settings, Stats } from '@sylvie/types';

export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;
export const TILE_SIZE = 32;

export const SAVE_VERSION = 1;
export const AUTO_SAVE_SLOT = 0;
export const MANUAL_SAVE_SLOTS = [1, 2, 3];
export const MAX_PARTY = 3;
export const MAX_LEVEL = 30;

export const DEFAULT_SETTINGS: Settings = {
  textSpeed: 'normal',
  battleSpeed: 'normal',
};

export const ZERO_STATS: Stats = {
  maxHp: 0,
  maxMp: 0,
  attack: 0,
  defense: 0,
  magic: 0,
  spirit: 0,
  speed: 0,
  luck: 0,
};

/** 升到下一级所需经验（当前等级内累计） */
export function expToNext(level: number): number {
  return Math.round(24 * Math.pow(level, 1.55));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function roundStats(stats: Stats): Stats {
  return {
    maxHp: Math.round(stats.maxHp),
    maxMp: Math.round(stats.maxMp),
    attack: Math.round(stats.attack),
    defense: Math.round(stats.defense),
    magic: Math.round(stats.magic),
    spirit: Math.round(stats.spirit),
    speed: Math.round(stats.speed),
    luck: Math.round(stats.luck),
  };
}
