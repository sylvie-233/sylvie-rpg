import type {
  BattleStatusView,
  StatKey,
  Stats,
  StatusEffectDef,
} from '@sylvie/types';

/** 战斗/场景中实际挂载的状态实例；可序列化。 */
export interface ActiveStatusState {
  id: string;
  remaining: number;
  appliedRound: number;
}

export type StatusRegistry = Record<string, StatusEffectDef>;

const STAT_KEYS: StatKey[] = [
  'maxHp',
  'maxMp',
  'attack',
  'defense',
  'magic',
  'spirit',
  'speed',
  'luck',
];

function clampDuration(value: number | undefined, fallback: number): number {
  return Math.max(1, Math.round(Number.isFinite(value) ? (value as number) : fallback));
}

export function createActiveStatus(
  def: StatusEffectDef,
  round: number,
  duration?: number,
): ActiveStatusState {
  return {
    id: def.id,
    remaining: clampDuration(duration, def.duration),
    appliedRound: round,
  };
}

/** 叠加状态时刷新持续时间，而不是简单叠层。 */
export function applyActiveStatus(
  statuses: ActiveStatusState[],
  def: StatusEffectDef,
  round: number,
  duration?: number,
): ActiveStatusState[] {
  const nextRemaining = clampDuration(duration, def.duration);
  const index = statuses.findIndex((status) => status.id === def.id);
  if (index < 0) {
    return [...statuses, createActiveStatus(def, round, nextRemaining)];
  }
  const next = statuses.map((status, statusIndex) =>
    statusIndex === index
      ? {
          ...status,
          remaining: Math.max(status.remaining, nextRemaining),
          appliedRound: round,
        }
      : status,
  );
  return next;
}

export function removeActiveStatus(
  statuses: ActiveStatusState[],
  statusId: string,
): ActiveStatusState[] {
  return statuses.filter((status) => status.id !== statusId);
}

export function hasActiveStatus(
  statuses: ActiveStatusState[],
  statusId: string,
): boolean {
  return statuses.some((status) => status.id === statusId);
}

function statusDef(
  status: ActiveStatusState,
  registry: StatusRegistry,
): StatusEffectDef | undefined {
  return registry[status.id];
}

export function statusStatMultipliers(
  statuses: ActiveStatusState[],
  registry: StatusRegistry,
): Partial<Record<StatKey, number>> {
  const multipliers: Partial<Record<StatKey, number>> = {};
  for (const status of statuses) {
    const def = statusDef(status, registry);
    if (!def?.statMultipliers) {
      continue;
    }
    for (const key of STAT_KEYS) {
      const multiplier = def.statMultipliers[key];
      if (multiplier !== undefined && Number.isFinite(multiplier)) {
        multipliers[key] = (multipliers[key] ?? 1) * multiplier;
      }
    }
  }
  return multipliers;
}

/** 应用状态属性倍率，返回用于伤害/速度/治疗计算的有效属性。 */
export function statusEffectiveStats(
  base: Stats,
  statuses: ActiveStatusState[],
  registry: StatusRegistry,
): Stats {
  const multipliers = statusStatMultipliers(statuses, registry);
  const result = { ...base };
  for (const key of STAT_KEYS) {
    const multiplier = multipliers[key];
    if (multiplier !== undefined) {
      result[key] = Math.max(0, Math.round(base[key] * multiplier));
    }
  }
  return result;
}

export function statusDamageMultiplier(
  statuses: ActiveStatusState[],
  registry: StatusRegistry,
): number {
  let multiplier = 1;
  for (const status of statuses) {
    const def = statusDef(status, registry);
    if (def?.damageTakenMultiplier !== undefined) {
      multiplier *= def.damageTakenMultiplier;
    }
  }
  return multiplier;
}

export function statusPreventsAction(
  statuses: ActiveStatusState[],
  registry: StatusRegistry,
): boolean {
  return statuses.some((status) => statusDef(status, registry)?.preventsAction === true);
}

export function statusPreventsSkills(
  statuses: ActiveStatusState[],
  registry: StatusRegistry,
): boolean {
  return statuses.some((status) => statusDef(status, registry)?.preventsSkills === true);
}

export interface StatusTickDetail {
  statusId: string;
  name: string;
  damage: number;
  heal: number;
  expired: boolean;
}

export interface StatusTickResult {
  statuses: ActiveStatusState[];
  ticks: StatusTickDetail[];
  totalDamage: number;
  totalHeal: number;
}

/**
 * 回合结束时结算持续伤害/回复并递减持续时间。
 * 本回合刚施加的状态不会在同回合立即减 1。
 */
export function tickActiveStatuses(
  statuses: ActiveStatusState[],
  registry: StatusRegistry,
  round: number,
  maxHp: number,
): StatusTickResult {
  const nextStatuses: ActiveStatusState[] = [];
  const ticks: StatusTickDetail[] = [];
  let totalDamage = 0;
  let totalHeal = 0;

  for (const status of statuses) {
    if (status.appliedRound >= round) {
      // 本回合刚施加的状态从下一回合开始结算。
      nextStatuses.push(status);
      continue;
    }
    const def = statusDef(status, registry);
    const damage = def
      ? Math.max(
          0,
          Math.round((def.tickDamage ?? 0) + maxHp * (def.tickDamageRatio ?? 0)),
        )
      : 0;
    const heal = def
      ? Math.max(
          0,
          Math.round((def.tickHeal ?? 0) + maxHp * (def.tickHealRatio ?? 0)),
        )
      : 0;
    totalDamage += damage;
    totalHeal += heal;

    const remaining = status.remaining - 1;
    const expired = remaining <= 0;
    ticks.push({
      statusId: status.id,
      name: def?.name ?? status.id,
      damage,
      heal,
      expired,
    });
    if (!expired) {
      nextStatuses.push({ ...status, remaining });
    }
  }

  return {
    statuses: nextStatuses,
    ticks,
    totalDamage,
    totalHeal,
  };
}

export function statusViews(
  statuses: ActiveStatusState[],
  registry: StatusRegistry,
): BattleStatusView[] {
  return statuses.map((status) => {
    const def = registry[status.id];
    return {
      id: status.id,
      name: def?.name ?? status.id,
      icon: def?.icon ?? 'buff',
      remaining: status.remaining,
    };
  });
}
