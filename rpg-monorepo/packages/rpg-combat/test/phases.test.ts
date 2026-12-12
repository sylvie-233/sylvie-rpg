import { describe, expect, it } from 'vitest';

import type { EnemyDef, EncounterDef, SkillDef, Stats } from '@sylvie/types';

import { TurnBattle } from '../src/battle';
import type { BattleHooks, BattlePartyMember } from '../src/battle';
import { enemyPhaseActions, resolveEnemyPhase } from '../src/phases';

const PHASES = [
  { id: 'enraged', name: '狂怒', hpBelow: 0.7, actions: [{ skillId: 'slam', weight: 3 }] },
  { id: 'desperate', name: '濒死', hpBelow: 0.3, actions: [{ skillId: 'curse', weight: 5 }] },
];

const STATS: Stats = {
  maxHp: 200,
  maxMp: 0,
  attack: 0,
  defense: 0,
  magic: 0,
  spirit: 0,
  speed: 1,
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
  id: 'boss',
  name: '测试 BOSS',
  description: '',
  sprite: 'boss',
  stats: STATS,
  element: 'dark',
  exp: 10,
  gold: 10,
  actions: [{ skillId: 'slam', weight: 1 }],
  boss: true,
  phases: PHASES,
};

describe('敌人阶段解析', () => {
  it('按 HP 比例选择最后一个满足的档位', () => {
    expect(resolveEnemyPhase(undefined, 0.5)).toBe(-1);
    expect(resolveEnemyPhase(PHASES, 0.9)).toBe(-1);
    expect(resolveEnemyPhase(PHASES, 0.7)).toBe(0);
    expect(resolveEnemyPhase(PHASES, 0.5)).toBe(0);
    expect(resolveEnemyPhase(PHASES, 0.3)).toBe(1);
    expect(resolveEnemyPhase(PHASES, 0.1)).toBe(1);
  });

  it('缺省 hpBelow 的档位在任意 HP 下匹配', () => {
    expect(resolveEnemyPhase([{ id: 'always' }], 0.99)).toBe(0);
    expect(
      resolveEnemyPhase([{ id: 'always' }, { id: 'low', hpBelow: 0.4 }], 0.2),
    ).toBe(1);
  });

  it('阶段可覆盖行动表，未配置时回退到基础行动表', () => {
    expect(enemyPhaseActions(ENEMY, -1)).toEqual(ENEMY.actions);
    expect(enemyPhaseActions(ENEMY, 0)).toEqual([{ skillId: 'slam', weight: 3 }]);
    expect(enemyPhaseActions(ENEMY, 1)).toEqual([{ skillId: 'curse', weight: 5 }]);
    expect(
      enemyPhaseActions({ ...ENEMY, phases: [{ id: 'empty', actions: [] }] }, 0),
    ).toEqual(ENEMY.actions);
  });
});

describe('战斗引擎中的阶段切换', () => {
  it('跨过 HP 阈值后记录阶段日志并切换阶段', () => {
    const party: BattlePartyMember[] = [
      {
        id: 'hero',
        name: '勇者',
        portrait: 'hero',
        sprite: 'hero',
        level: 10,
        stats: { ...STATS, maxHp: 500, attack: 120, speed: 10 },
        hp: 500,
        mp: 0,
        skills: [STRIKE],
      },
    ];
    const hooks: BattleHooks = {
      countItem: () => 0,
      consumeItem: () => false,
      refundItem: () => undefined,
      addGold: () => undefined,
      recordKill: () => undefined,
      grantDrop: () => undefined,
      grantExperience: () => ({ party, levelUps: [] }),
      syncParty: () => undefined,
      applyEffects: () => undefined,
      setFlag: () => undefined,
      notify: () => undefined,
    };
    const encounter: EncounterDef = {
      id: 'phase-test',
      enemies: ['boss'],
      background: 'plains',
      boss: true,
      noFlee: true,
    };
    const battle = new TurnBattle({
      encounter,
      party,
      seed: 1,
      content: {
        getSkill: (id) => (id === STRIKE.id ? STRIKE : undefined),
        getItem: () => undefined,
        getEnemy: (id) => (id === 'boss' ? ENEMY : undefined),
      },
      hooks,
    });

    battle.choose({ type: 'skill', skillId: STRIKE.id, targetIndex: 0 });
    battle.choose({ type: 'skill', skillId: STRIKE.id, targetIndex: 0 });

    const enemy = battle.battle.enemies[0];
    expect(enemy?.hp).toBeLessThanOrEqual(140);
    expect(enemy?.phaseName).toBe('狂怒');
    expect(battle.battle.log.some((entry) => entry.text.includes('狂怒'))).toBe(true);
  });
});
