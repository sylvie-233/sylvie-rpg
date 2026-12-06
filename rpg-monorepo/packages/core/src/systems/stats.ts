import type { CharacterDef, EquipmentSet, PartyMemberState, Stats } from '@sylvie/types';
import {
  clamp,
  computeStats,
  DEFAULT_EXP_CURVE,
  grantExperience,
} from '@sylvie/rpg-core';
import type { ExpCurve } from '@sylvie/rpg-core';

import { MAX_LEVEL, ZERO_STATS } from '../constants';
import { getCharacter } from '../data/characters';
import { getItem } from '../data/items';
import { SKILLS } from '../data/skills';

export const GAME_EXP_CURVE: ExpCurve = {
  ...DEFAULT_EXP_CURVE,
  maxLevel: MAX_LEVEL,
};

function equipmentBonuses(equipment: EquipmentSet): Partial<Stats>[] {
  const bonuses: Partial<Stats>[] = [];
  for (const itemId of [equipment.weapon, equipment.armor, equipment.accessory]) {
    if (!itemId) {
      continue;
    }
    const stats = getItem(itemId)?.stats;
    if (stats) {
      bonuses.push(stats);
    }
  }
  return bonuses;
}

function statsForCharacter(
  character: CharacterDef,
  equipment: EquipmentSet,
  level: number,
): Stats {
  return computeStats(
    character.baseStats,
    character.growth,
    level,
    equipmentBonuses(equipment),
    MAX_LEVEL,
  );
}

export function memberStats(member: PartyMemberState): Stats {
  const character = getCharacter(member.id);
  if (!character) {
    return { ...ZERO_STATS };
  }
  return statsForCharacter(character, member.equipment, member.level);
}

export function getLearnedSkillIds(member: PartyMemberState): string[] {
  const character = getCharacter(member.id);
  if (!character) {
    return [];
  }
  return character.skills
    .filter((entry) => entry.level <= member.level)
    .sort((a, b) => a.level - b.level)
    .map((entry) => entry.skillId)
    .filter((skillId) => Boolean(SKILLS[skillId]));
}

export function getLearnedSkills(member: PartyMemberState) {
  return getLearnedSkillIds(member)
    .map((id) => SKILLS[id])
    .filter((skill): skill is NonNullable<typeof skill> => Boolean(skill));
}

export function createPartyMember(characterId: string, level: number): PartyMemberState | null {
  const character = getCharacter(characterId);
  if (!character) {
    return null;
  }
  const member: PartyMemberState = {
    id: characterId,
    level: clamp(Math.floor(level), 1, MAX_LEVEL),
    exp: 0,
    hp: 1,
    mp: 0,
    equipment: {
      weapon: character.initialEquipment.weapon ?? null,
      armor: character.initialEquipment.armor ?? null,
      accessory: character.initialEquipment.accessory ?? null,
    },
  };
  const stats = memberStats(member);
  member.hp = stats.maxHp;
  member.mp = stats.maxMp;
  return member;
}

export interface ExpResult {
  levels: number[];
  hpGained: number;
  mpGained: number;
}

/** 增加经验并处理连续升级；升级时补足新增的 HP / MP 上限差额 */
export function addExpToMember(member: PartyMemberState, amount: number): ExpResult {
  const character = getCharacter(member.id);
  if (!character) {
    return { levels: [], hpGained: 0, mpGained: 0 };
  }
  return grantExperience(
    member,
    amount,
    (level) => statsForCharacter(character, member.equipment, level),
    GAME_EXP_CURVE,
  );
}

export function healMember(member: PartyMemberState, hp: number, mp: number): void {
  const stats = memberStats(member);
  member.hp = clamp(member.hp + hp, 0, stats.maxHp);
  member.mp = clamp(member.mp + mp, 0, stats.maxMp);
}

export function fullHealMember(member: PartyMemberState): void {
  const stats = memberStats(member);
  member.hp = stats.maxHp;
  member.mp = stats.maxMp;
}
