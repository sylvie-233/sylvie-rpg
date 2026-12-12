import { describe, expect, it } from 'vitest';

import type { Stats, StatusEffectDef } from '@sylvie/types';

import {
  applyActiveStatus,
  hasActiveStatus,
  removeActiveStatus,
  statusDamageMultiplier,
  statusEffectiveStats,
  statusPreventsAction,
  statusPreventsSkills,
  statusViews,
  tickActiveStatuses,
} from '../src/status';

const BASE: Stats = {
  maxHp: 100,
  maxMp: 20,
  attack: 10,
  defense: 10,
  magic: 10,
  spirit: 10,
  speed: 10,
  luck: 5,
};

const REGISTRY: Record<string, StatusEffectDef> = {
  poison: {
    id: 'poison',
    name: '中毒',
    description: '',
    icon: 'antidote',
    duration: 3,
    tickDamageRatio: 0.06,
  },
  stun: {
    id: 'stun',
    name: '麻痹',
    description: '',
    icon: 'thunder',
    duration: 1,
    preventsAction: true,
  },
  silence: {
    id: 'silence',
    name: '沉默',
    description: '',
    icon: 'dark',
    duration: 2,
    preventsSkills: true,
  },
  attack_up: {
    id: 'attack_up',
    name: '攻击提升',
    description: '',
    icon: 'buff',
    duration: 3,
    statMultipliers: { attack: 1.5 },
    damageTakenMultiplier: 0.8,
  },
  regen: {
    id: 'regen',
    name: '再生',
    description: '',
    icon: 'heal',
    duration: 2,
    tickHealRatio: 0.1,
  },
};

describe('状态效果运行时', () => {
  it('施加、刷新与移除状态', () => {
    let statuses = applyActiveStatus([], REGISTRY.poison!, 1);
    expect(hasActiveStatus(statuses, 'poison')).toBe(true);
    statuses = applyActiveStatus(statuses, REGISTRY.poison!, 2, 2);
    expect(statuses[0]).toMatchObject({ remaining: 3, appliedRound: 2 });
    statuses = removeActiveStatus(statuses, 'poison');
    expect(statuses).toHaveLength(0);
  });

  it('属性倍率、受伤倍率与行动/技能封锁', () => {
    const statuses = applyActiveStatus(
      applyActiveStatus([], REGISTRY.attack_up!, 1),
      REGISTRY.stun!,
      1,
    );
    const stats = statusEffectiveStats(BASE, statuses, REGISTRY);
    expect(stats.attack).toBe(15);
    expect(stats.defense).toBe(10);
    expect(statusDamageMultiplier(statuses, REGISTRY)).toBeCloseTo(0.8);
    expect(statusPreventsAction(statuses, REGISTRY)).toBe(true);
    expect(statusPreventsSkills(applyActiveStatus([], REGISTRY.silence!, 1), REGISTRY)).toBe(
      true,
    );
    expect(statusViews(statuses, REGISTRY).map((view) => view.id)).toEqual([
      'attack_up',
      'stun',
    ]);
  });

  it('持续伤害/回复与持续时间结算', () => {
    const statuses = applyActiveStatus(
      applyActiveStatus([], REGISTRY.poison!, 1),
      REGISTRY.regen!,
      1,
    );
    const first = tickActiveStatuses(statuses, REGISTRY, 1, 100);
    expect(first.totalDamage).toBe(0);
    expect(first.totalHeal).toBe(0);
    expect(first.statuses.map((status) => status.remaining)).toEqual([3, 2]);

    const second = tickActiveStatuses(first.statuses, REGISTRY, 2, 100);
    expect(second.totalDamage).toBe(6);
    expect(second.totalHeal).toBe(10);
    expect(second.statuses.map((status) => status.remaining)).toEqual([2, 1]);

    const third = tickActiveStatuses(second.statuses, REGISTRY, 3, 100);
    expect(third.statuses.find((status) => status.id === 'regen')).toBeUndefined();
    expect(third.ticks.find((tick) => tick.statusId === 'regen')?.expired).toBe(true);
  });
});
