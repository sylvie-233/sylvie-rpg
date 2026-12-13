import { describe, expect, it } from 'vitest';

import type {
  BattleEnemyView,
  BattlePartyView,
  BattleView,
  SkillDef,
} from '@sylvie/types';

import { chooseAutoBattleAction } from '../src/auto-battle';

function skill(id: string, patch: Partial<SkillDef>): SkillDef {
  return {
    id,
    name: id,
    description: '',
    mpCost: 0,
    target: 'enemy',
    kind: 'physical',
    element: 'physical',
    power: 1,
    icon: 'physical',
    ...patch,
  };
}

function member(id: string, patch: Partial<BattlePartyView> = {}): BattlePartyView {
  return {
    id,
    name: id,
    portrait: id,
    row: 'front',
    level: 5,
    hp: 40,
    maxHp: 40,
    mp: 20,
    maxMp: 20,
    alive: true,
    defending: false,
    poison: false,
    statuses: [],
    skills: [],
    ...patch,
  };
}

function enemy(id: string, patch: Partial<BattleEnemyView> = {}): BattleEnemyView {
  return {
    instanceId: id,
    enemyId: id,
    name: id,
    sprite: id,
    hp: 30,
    maxHp: 30,
    alive: true,
    statuses: [],
    ...patch,
  };
}

function view(
  actorId: string | null,
  party: BattlePartyView[],
  enemies: BattleEnemyView[],
): BattleView {
  return {
    phase: 'command',
    round: 1,
    actorId,
    actorName: null,
    enemies,
    party,
    log: [],
    background: 'plains',
    canFlee: true,
    boss: false,
    rewards: null,
  };
}

describe('自动战斗策略', () => {
  it('没有可行动角色或敌人时防御', () => {
    expect(chooseAutoBattleAction(view(null, [member('hero')], [enemy('slime')]))).toEqual({
      type: 'defend',
    });
    expect(chooseAutoBattleAction(view('hero', [member('hero')], []))).toEqual({
      type: 'defend',
    });
  });

  it('优先复活倒下队友', () => {
    const hero = member('hero', {
      skills: [skill('raise', { kind: 'revive', target: 'ally', mpCost: 5, power: 0.5 })],
    });
    const selene = member('selene', { hp: 0, alive: false });
    expect(
      chooseAutoBattleAction(view('hero', [hero, selene], [enemy('slime')])),
    ).toEqual({ type: 'skill', skillId: 'raise', targetIndex: 1 });
  });

  it('队友受伤时选择治疗技能与最低血量目标', () => {
    const hero = member('hero', {
      skills: [skill('heal', { kind: 'heal', target: 'ally', mpCost: 4, power: 1.4 })],
    });
    const selene = member('selene', { hp: 10 });
    const gareth = member('gareth', { hp: 25 });
    expect(
      chooseAutoBattleAction(view('hero', [hero, selene, gareth], [enemy('slime')])),
    ).toEqual({ type: 'skill', skillId: 'heal', targetIndex: 1 });
  });

  it('选择能命中弱点的伤害技能与对应敌人', () => {
    const hero = member('hero', {
      skills: [
        skill('fire', { element: 'fire', power: 1.6, mpCost: 4 }),
        skill('slash', { element: 'physical', power: 2, mpCost: 0 }),
      ],
    });
    const slime = enemy('slime', { hp: 20, weakness: 'fire' });
    const bat = enemy('bat', { hp: 8 });
    expect(
      chooseAutoBattleAction(view('hero', [hero], [slime, bat])),
    ).toEqual({ type: 'skill', skillId: 'fire', targetIndex: 0 });
  });

  it('MP 不足时普通攻击血量比例最低的敌人', () => {
    const hero = member('hero', {
      mp: 0,
      skills: [skill('fire', { element: 'fire', power: 1.6, mpCost: 4 })],
    });
    const slime = enemy('slime', { hp: 20, maxHp: 30 });
    const bat = enemy('bat', { hp: 5, maxHp: 30 });
    expect(chooseAutoBattleAction(view('hero', [hero], [slime, bat]))).toEqual({
      type: 'attack',
      targetIndex: 1,
    });
  });

  it('群体技能不需要目标索引', () => {
    const hero = member('hero', {
      skills: [
        skill('quake', {
          target: 'all-enemies',
          element: 'physical',
          power: 1.2,
          mpCost: 6,
        }),
      ],
    });
    expect(
      chooseAutoBattleAction(view('hero', [hero], [enemy('slime'), enemy('bat')])),
    ).toEqual({ type: 'skill', skillId: 'quake' });
  });
});
