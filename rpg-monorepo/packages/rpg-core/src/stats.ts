import type { Stats } from '@sylvie/types';

export interface ExpCurve {
  /** 1 级升 2 级所需经验 */
  base: number;
  /** 曲线指数，越大后期升级越慢 */
  exponent: number;
  maxLevel: number;
}

export const DEFAULT_EXP_CURVE: ExpCurve = {
  base: 24,
  exponent: 1.55,
  maxLevel: 30,
};

export function expToNext(level: number, curve: ExpCurve = DEFAULT_EXP_CURVE): number {
  return Math.round(curve.base * Math.pow(Math.max(1, level), curve.exponent));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const STAT_KEYS: (keyof Stats)[] = [
  'maxHp',
  'maxMp',
  'attack',
  'defense',
  'magic',
  'spirit',
  'speed',
  'luck',
];

/** 基础值 + 等级成长 + 若干装备/增益加成 */
export function computeStats(
  base: Stats,
  growth: Stats,
  level: number,
  bonuses: Partial<Stats>[] = [],
  maxLevel = DEFAULT_EXP_CURVE.maxLevel,
): Stats {
  const safeLevel = clamp(Math.floor(level), 1, maxLevel);
  const result = { ...base };
  for (const key of STAT_KEYS) {
    result[key] = base[key] + growth[key] * (safeLevel - 1);
  }
  for (const bonus of bonuses) {
    for (const key of STAT_KEYS) {
      result[key] += bonus[key] ?? 0;
    }
  }
  for (const key of STAT_KEYS) {
    result[key] = Math.round(result[key]);
  }
  result.maxHp = Math.max(1, result.maxHp);
  result.maxMp = Math.max(0, result.maxMp);
  return result;
}

export interface LevelProgress {
  level: number;
  exp: number;
  hp: number;
  mp: number;
}

export interface LevelUpResult {
  levels: number[];
  hpGained: number;
  mpGained: number;
}

/**
 * 增加经验并处理连续升级。
 * 由调用方注入 statsAtLevel，框架不关心角色/装备的具体数据来源。
 */
export function grantExperience(
  progress: LevelProgress,
  amount: number,
  statsAtLevel: (level: number) => Stats,
  curve: ExpCurve = DEFAULT_EXP_CURVE,
): LevelUpResult {
  const result: LevelUpResult = { levels: [], hpGained: 0, mpGained: 0 };
  if (amount <= 0 || progress.level >= curve.maxLevel) {
    return result;
  }
  progress.exp += Math.floor(amount);
  while (progress.level < curve.maxLevel) {
    const need = expToNext(progress.level, curve);
    if (progress.exp < need) {
      break;
    }
    progress.exp -= need;
    const before = statsAtLevel(progress.level);
    const wasAlive = progress.hp > 0;
    progress.level += 1;
    const after = statsAtLevel(progress.level);
    const hpGain = Math.max(0, after.maxHp - before.maxHp);
    const mpGain = Math.max(0, after.maxMp - before.maxMp);
    progress.hp = wasAlive ? clamp(progress.hp + hpGain, 1, after.maxHp) : 0;
    progress.mp = wasAlive ? clamp(progress.mp + mpGain, 0, after.maxMp) : 0;
    result.levels.push(progress.level);
    result.hpGained += hpGain;
    result.mpGained += mpGain;
  }
  if (progress.level >= curve.maxLevel) {
    progress.exp = 0;
  }
  return result;
}
