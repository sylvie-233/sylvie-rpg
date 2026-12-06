import type { PartyMemberState, Stats } from '@sylvie/types';

import { clamp, expToNext, MAX_LEVEL, roundStats, ZERO_STATS } from '../constants';
import { getCharacter } from '../data/characters';
import { getItem } from '../data/items';
import { SKILLS } from '../data/skills';

export function memberStats(member: PartyMemberState): Stats {
  const character = getCharacter(member.id);
  if (!character) {
    return { ...ZERO_STATS };
  }
  const level = clamp(member.level, 1, MAX_LEVEL);
  const total: Stats = {
    maxHp: character.baseStats.maxHp + character.growth.maxHp * (level - 1),
    maxMp: character.baseStats.maxMp + character.growth.maxMp * (level - 1),
    attack: character.baseStats.attack + character.growth.attack * (level - 1),
    defense: character.baseStats.defense + character.growth.defense * (level - 1),
    magic: character.baseStats.magic + character.growth.magic * (level - 1),
    spirit: character.baseStats.spirit + character.growth.spirit * (level - 1),
    speed: character.baseStats.speed + character.growth.speed * (level - 1),
    luck: character.baseStats.luck + character.growth.luck * (level - 1),
  };
  for (const itemId of [
    member.equipment.weapon,
    member.equipment.armor,
    member.equipment.accessory,
  ]) {
    if (!itemId) {
      continue;
    }
    const item = getItem(itemId);
    if (!item?.stats) {
      continue;
    }
    for (const [key, value] of Object.entries(item.stats) as [keyof Stats, number][]) {
      total[key] += value;
    }
  }
  const rounded = roundStats(total);
  rounded.maxHp = Math.max(1, rounded.maxHp);
  rounded.maxMp = Math.max(0, rounded.maxMp);
  return rounded;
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
  const result: ExpResult = { levels: [], hpGained: 0, mpGained: 0 };
  if (amount <= 0 || member.level >= MAX_LEVEL) {
    return result;
  }
  member.exp += Math.floor(amount);
  while (member.level < MAX_LEVEL) {
    const need = expToNext(member.level);
    if (member.exp < need) {
      break;
    }
    member.exp -= need;
    const before = memberStats(member);
    const wasAlive = member.hp > 0;
    member.level += 1;
    const after = memberStats(member);
    const hpGain = Math.max(0, after.maxHp - before.maxHp);
    const mpGain = Math.max(0, after.maxMp - before.maxMp);
    member.hp = wasAlive ? clamp(member.hp + hpGain, 1, after.maxHp) : 0;
    member.mp = wasAlive ? clamp(member.mp + mpGain, 0, after.maxMp) : 0;
    result.levels.push(member.level);
    result.hpGained += hpGain;
    result.mpGained += mpGain;
  }
  if (member.level >= MAX_LEVEL) {
    member.exp = 0;
  }
  return result;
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
