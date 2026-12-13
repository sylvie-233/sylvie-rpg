import type {
  BattleAction,
  BattleEnemyView,
  BattlePartyView,
  BattleView,
  Element,
  SkillDef,
} from '@sylvie/types';

const HEAL_THRESHOLD = 0.55;
const MAX_HEAL_TARGETS = 1;

function canUse(actor: BattlePartyView, skill: SkillDef): boolean {
  return skill.mpCost <= actor.mp && (actor.cooldowns?.[skill.id] ?? 0) <= 0;
}

function healSkills(actor: BattlePartyView): SkillDef[] {
  return actor.skills.filter(
    (skill) =>
      canUse(actor, skill) &&
      (skill.kind === 'heal' || skill.kind === 'revive') &&
      (skill.target === 'ally' || skill.target === 'all-allies' || skill.target === 'self'),
  );
}

function bestHealSkill(actor: BattlePartyView): SkillDef | null {
  const skills = healSkills(actor);
  return (
    skills.sort((a, b) => {
      if (a.kind !== b.kind) {
        return a.kind === 'revive' ? -1 : 1;
      }
      return b.power - a.power || a.mpCost - b.mpCost;
    })[0] ?? null
  );
}

function damageSkills(actor: BattlePartyView): SkillDef[] {
  return actor.skills.filter(
    (skill) =>
      canUse(actor, skill) &&
      skill.kind !== 'heal' &&
      skill.kind !== 'revive' &&
      (skill.target === 'enemy' || skill.target === 'all-enemies'),
  );
}

function pickEnemy(enemies: BattleEnemyView[], element?: Element): number {
  const alive = enemies
    .map((enemy, index) => ({ enemy, index }))
    .filter((entry) => entry.enemy.alive);
  if (alive.length === 0) {
    return 0;
  }
  const weakness = element
    ? alive.filter((entry) => entry.enemy.weakness === element)
    : [];
  const pool = weakness.length > 0 ? weakness : alive;
  return pool.reduce((best, entry) =>
    entry.enemy.hp / Math.max(1, entry.enemy.maxHp) <
    best.enemy.hp / Math.max(1, best.enemy.maxHp)
      ? entry
      : best,
  ).index;
}

function bestDamageSkill(
  actor: BattlePartyView,
  enemies: BattleEnemyView[],
): SkillDef | null {
  const skills = damageSkills(actor);
  if (skills.length === 0) {
    return null;
  }
  const score = (skill: SkillDef): number => {
    const matchesWeakness = enemies.some(
      (enemy) => enemy.alive && skill.element === enemy.weakness,
    );
    return skill.power * (matchesWeakness ? 1.5 : 1) - skill.mpCost * 0.01;
  };
  return skills.sort((a, b) => score(b) - score(a))[0] ?? null;
}

/**
 * 通用自动战斗策略：
 * 1. 有人倒下时优先复活；
 * 2. 队友血量低于阈值时优先治疗；
 * 3. 选择能命中弱点、威力最高的伤害技能；
 * 4. 没有技能或 MP 不足时普通攻击血量比例最低的敌人。
 */
export function chooseAutoBattleAction(view: BattleView): BattleAction {
  const actor = view.party.find((member) => member.id === view.actorId && member.alive);
  if (!actor) {
    return { type: 'defend' };
  }
  const aliveEnemies = view.enemies.filter((enemy) => enemy.alive);
  if (aliveEnemies.length === 0) {
    return { type: 'defend' };
  }

  const heal = bestHealSkill(actor);
  if (heal) {
    if (heal.kind === 'revive') {
      const fallen = view.party.findIndex((member) => !member.alive);
      if (fallen >= 0) {
        return { type: 'skill', skillId: heal.id, targetIndex: fallen };
      }
    }
    if (heal.kind === 'heal') {
      const injured = view.party
        .map((member, index) => ({ member, index }))
        .filter(
          (entry) =>
            entry.member.alive &&
            entry.member.hp / Math.max(1, entry.member.maxHp) < HEAL_THRESHOLD,
        )
        .sort(
          (a, b) =>
            a.member.hp / Math.max(1, a.member.maxHp) -
            b.member.hp / Math.max(1, b.member.maxHp),
        )
        .slice(0, MAX_HEAL_TARGETS);
      if (injured.length > 0) {
        if (heal.target === 'all-allies' || heal.target === 'self') {
          return { type: 'skill', skillId: heal.id };
        }
        return { type: 'skill', skillId: heal.id, targetIndex: injured[0]?.index };
      }
    }
  }

  const attack = bestDamageSkill(actor, view.enemies);
  if (attack) {
    if (attack.target === 'all-enemies') {
      return { type: 'skill', skillId: attack.id };
    }
    return {
      type: 'skill',
      skillId: attack.id,
      targetIndex: pickEnemy(view.enemies, attack.element),
    };
  }

  return { type: 'attack', targetIndex: pickEnemy(view.enemies) };
}
