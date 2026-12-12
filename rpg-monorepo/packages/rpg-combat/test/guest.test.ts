import { describe, expect, it } from 'vitest';

import type { EnemyDef, EncounterDef, SkillDef, Stats } from '@sylvie/types';

import { TurnBattle } from '../src/battle';
import type { BattleHooks, BattlePartyMember } from '../src/battle';

const BASE: Stats = {
  maxHp: 100,
  maxMp: 20,
  attack: 0,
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
  stats: { ...BASE, maxHp: 300, attack: 0, speed: 1 },
  element: 'physical',
  exp: 1,
  gold: 1,
  actions: [],
};

describe('伙伴参战（guest）', () => {
  it('伙伴不占用玩家指令，并在回合中自动行动', () => {
    const hero: BattlePartyMember = {
      id: 'hero',
      name: '勇者',
      portrait: 'hero',
      sprite: 'hero',
      level: 5,
      stats: { ...BASE, attack: 0, speed: 10 },
      hp: 100,
      mp: 20,
      skills: [],
    };
    const guest: BattlePartyMember = {
      id: 'companion:cat',
      name: '伙伴猫',
      portrait: 'cat',
      sprite: 'cat-bell',
      level: 5,
      stats: { ...BASE, attack: 50, speed: 20 },
      hp: 50,
      mp: 0,
      skills: [STRIKE],
      guest: true,
    };
    const hooks: BattleHooks = {
      countItem: () => 0,
      consumeItem: () => false,
      refundItem: () => undefined,
      addGold: () => undefined,
      recordKill: () => undefined,
      grantDrop: () => undefined,
      grantExperience: () => ({ party: [hero, guest], levelUps: [] }),
      syncParty: () => undefined,
      applyEffects: () => undefined,
      setFlag: () => undefined,
      notify: () => undefined,
    };
    const encounter: EncounterDef = {
      id: 'guest-test',
      enemies: ['dummy'],
      background: 'plains',
    };
    const battle = new TurnBattle({
      encounter,
      party: [hero, guest],
      seed: 3,
      content: {
        getSkill: (id) => (id === STRIKE.id ? STRIKE : undefined),
        getItem: () => undefined,
        getEnemy: (id) => (id === ENEMY.id ? ENEMY : undefined),
      },
      hooks,
    });

    expect(battle.battle.actorId).toBe('hero');
    expect(battle.battle.party.find((member) => member.guest)?.guest).toBe(true);
    expect(battle.getView().party.find((member) => member.guest)?.icon).toBe('cat-bell');

    battle.choose({ type: 'defend' });

    expect(battle.battle.enemies[0]?.hp).toBeLessThan(300);
    expect(battle.battle.log.some((entry) => entry.text.includes('伙伴猫'))).toBe(true);
    expect(battle.battle.commands.has('companion:cat')).toBe(false);
    expect(battle.battle.actorId).toBe('hero');
  });
});
