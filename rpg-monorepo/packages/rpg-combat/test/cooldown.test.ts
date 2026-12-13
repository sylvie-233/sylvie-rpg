import { describe, expect, it } from 'vitest';

import type { EnemyDef, EncounterDef, SkillDef, Stats } from '@sylvie/types';

import { TurnBattle } from '../src/battle';
import type { BattleHooks, BattlePartyMember } from '../src/battle';

const STATS: Stats = {
  maxHp: 500,
  maxMp: 50,
  attack: 100,
  defense: 0,
  magic: 0,
  spirit: 0,
  speed: 10,
  luck: 0,
};

const SKILL: SkillDef = {
  id: 'cooldown-strike',
  name: '冷却斩',
  description: '',
  mpCost: 0,
  target: 'enemy',
  kind: 'physical',
  element: 'physical',
  power: 1,
  accuracy: 1,
  cooldown: 2,
  icon: 'physical',
};

const ENEMY: EnemyDef = {
  id: 'dummy',
  name: '木桩',
  description: '',
  sprite: 'dummy',
  stats: { ...STATS, maxHp: 5000, attack: 0 },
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
  stats: STATS,
  hp: STATS.maxHp,
  mp: STATS.maxMp,
  skills: [SKILL],
};

const encounter: EncounterDef = {
  id: 'cooldown-test',
  enemies: ['dummy'],
  background: 'plains',
};

describe('技能冷却', () => {
  it('使用后进入冷却，冷却结束前无法再次选择', () => {
    const notices: string[] = [];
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
      notify: (text) => notices.push(text),
    };
    const battle = new TurnBattle({
      encounter,
      party: [hero],
      seed: 5,
      content: {
        getSkill: (id) => (id === SKILL.id ? SKILL : undefined),
        getItem: () => undefined,
        getEnemy: (id) => (id === ENEMY.id ? ENEMY : undefined),
      },
      hooks,
    });

    battle.choose({ type: 'skill', skillId: SKILL.id, targetIndex: 0 });
    // 第 1 回合结束，冷却从 2 降到 1
    expect(battle.getView().party[0]?.cooldowns?.[SKILL.id]).toBe(1);

    battle.choose({ type: 'skill', skillId: SKILL.id, targetIndex: 0 });
    expect(battle.battle.commands.has('hero')).toBe(false);
    expect(notices.some((text) => text.includes('冷却'))).toBe(true);

    battle.choose({ type: 'defend' });
    // 第 2 回合结束，冷却清空
    expect(battle.getView().party[0]?.cooldowns?.[SKILL.id]).toBeUndefined();

    const hpBefore = battle.battle.enemies[0]?.hp ?? 0;
    battle.choose({ type: 'skill', skillId: SKILL.id, targetIndex: 0 });
    expect(battle.battle.enemies[0]?.hp ?? 0).toBeLessThan(hpBefore);
  });
});
