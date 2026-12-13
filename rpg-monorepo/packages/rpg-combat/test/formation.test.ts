import { describe, expect, it } from 'vitest';

import type { BattleEvent, EnemyDef, EncounterDef, SkillDef, Stats } from '@sylvie/types';

import { TurnBattle } from '../src/battle';
import type { BattleHooks, BattlePartyMember } from '../src/battle';

const STATS: Stats = {
  maxHp: 400,
  maxMp: 0,
  attack: 100,
  defense: 0,
  magic: 0,
  spirit: 0,
  speed: 5,
  luck: 0,
};

const STRIKE: SkillDef = {
  id: 'strike',
  name: '测试斩',
  description: '',
  mpCost: 0,
  target: 'enemy',
  kind: 'physical',
  element: 'physical',
  power: 1,
  accuracy: 1,
  icon: 'physical',
};

const ENEMY: EnemyDef = {
  id: 'dummy',
  name: '木桩',
  description: '',
  sprite: 'dummy',
  stats: { ...STATS, maxHp: 5000, attack: 1, speed: 1 },
  element: 'physical',
  exp: 1,
  gold: 1,
  actions: [],
};

const hooks: BattleHooks = {
  countItem: () => 0,
  consumeItem: () => false,
  refundItem: () => undefined,
  addGold: () => undefined,
  recordKill: () => undefined,
  grantDrop: () => undefined,
  grantExperience: () => ({ party: [], levelUps: [] }),
  syncParty: () => undefined,
  applyEffects: () => undefined,
  setFlag: () => undefined,
  notify: () => undefined,
};

function member(
  id: string,
  row: 'front' | 'back',
  name = id,
): BattlePartyMember {
  return {
    id,
    name,
    portrait: id,
    sprite: id,
    row,
    level: 10,
    stats: STATS,
    hp: STATS.maxHp,
    mp: 0,
    skills: [STRIKE],
  };
}

const encounter: EncounterDef = {
  id: 'formation-test',
  enemies: ['dummy'],
  background: 'plains',
};

function battle(party: BattlePartyMember[]): TurnBattle {
  return new TurnBattle({
    encounter,
    party,
    seed: 11,
    content: {
      getSkill: (id) => (id === STRIKE.id ? STRIKE : undefined),
      getItem: () => undefined,
      getEnemy: (id) => (id === ENEMY.id ? ENEMY : undefined),
    },
    hooks,
  });
}

function strikeDamage(row: 'front' | 'back'): number {
  const game = battle([member('hero', row)]);
  const before = game.battle.enemies[0]?.hp ?? 0;
  game.choose({ type: 'skill', skillId: STRIKE.id, targetIndex: 0 });
  const after = game.battle.enemies[0]?.hp ?? 0;
  return before - after;
}

describe('前后排站位', () => {
  it('后排降低物理输出', () => {
    const front = strikeDamage('front');
    const back = strikeDamage('back');
    expect(back).toBeLessThan(front);
    expect(back).toBe(Math.round(front * 0.75));
  });

  it('敌方单体攻击优先选择前排', () => {
    const game = battle([
      member('front', 'front', '前排'),
      member('back', 'back', '后排'),
    ]);
    game.choose({ type: 'defend' });
    const events = game.choose({ type: 'defend' });
    const attacks = events.filter(
      (event): event is Extract<BattleEvent, { type: 'attack' }> =>
        event.type === 'attack' && event.actorId.startsWith('enemy-'),
    );
    expect(attacks.length).toBeGreaterThan(0);
    expect(attacks.every((event) => event.targetId === 'front')).toBe(true);
  });
});
