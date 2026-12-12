import { describe, expect, it } from 'vitest';

import type { BattleModifiers, EnemyDef, EncounterDef, SkillDef, Stats } from '@sylvie/types';

import { TurnBattle } from '../src/battle';
import type { BattleHooks, BattlePartyMember } from '../src/battle';

const BASE: Stats = {
  maxHp: 500,
  maxMp: 50,
  attack: 1,
  defense: 0,
  magic: 100,
  spirit: 0,
  speed: 5,
  luck: 0,
};

const THUNDER: SkillDef = {
  id: 'thunder_test',
  name: '测试雷击',
  description: '',
  mpCost: 0,
  target: 'enemy',
  kind: 'magic',
  element: 'thunder',
  power: 1,
  accuracy: 1,
  icon: 'thunder',
};

const ENEMY: EnemyDef = {
  id: 'dummy',
  name: '木桩',
  description: '',
  sprite: 'dummy',
  stats: { ...BASE, maxHp: 1000, magic: 0, attack: 0 },
  element: 'physical',
  exp: 1,
  gold: 1,
  actions: [],
};

const hero: BattlePartyMember = {
  id: 'hero',
  name: '勇者',
  portrait: 'hero',
  sprite: 'hero',
  level: 10,
  stats: BASE,
  hp: 500,
  mp: 50,
  skills: [THUNDER],
};

const hooks: BattleHooks = {
  countItem: () => 0,
  consumeItem: () => false,
  refundItem: () => undefined,
  addGold: () => undefined,
  recordKill: () => undefined,
  grantDrop: () => undefined,
  grantExperience: () => ({ party: [hero], levelUps: [] }),
  syncParty: () => undefined,
  applyEffects: () => undefined,
  setFlag: () => undefined,
  notify: () => undefined,
};

const encounter: EncounterDef = {
  id: 'modifier-test',
  enemies: ['dummy'],
  background: 'plains',
};

function run(modifiers?: BattleModifiers): {
  amount: number;
  viewModifiers: BattleModifiers | undefined;
} {
  const battle = new TurnBattle({
    encounter,
    party: [hero],
    seed: 9,
    content: {
      getSkill: (id) => (id === THUNDER.id ? THUNDER : undefined),
      getItem: () => undefined,
      getEnemy: (id) => (id === ENEMY.id ? ENEMY : undefined),
    },
    hooks,
    modifiers,
  });
  const before = battle.battle.enemies[0]?.hp ?? 0;
  battle.choose({ type: 'skill', skillId: THUNDER.id, targetIndex: 0 });
  const after = battle.battle.enemies[0]?.hp ?? 0;
  return {
    amount: before - after,
    viewModifiers: battle.getView().modifiers,
  };
}

describe('战斗环境修正', () => {
  it('按元素提升技能伤害并暴露在 BattleView', () => {
    const base = run();
    const boosted = run({ elementDamage: { thunder: 1.5 } });
    expect(boosted.amount).toBeGreaterThan(base.amount);
    expect(boosted.amount).toBeGreaterThanOrEqual(Math.round(base.amount * 1.4));
    expect(boosted.viewModifiers).toEqual({ elementDamage: { thunder: 1.5 } });
    expect(base.viewModifiers).toEqual({});
  });

  it('未匹配元素时不改变伤害', () => {
    const base = run();
    const other = run({ elementDamage: { fire: 2 } });
    expect(other.amount).toBe(base.amount);
  });
});
