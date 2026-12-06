import type {
  CharacterDef,
  EquipmentSet,
  PartyMemberState,
  RpgContentPack,
  Stats,
} from '@sylvie/types';
import { clamp, computeStats, grantExperience } from '@sylvie/rpg-core';

const ZERO_STATS: Stats = {
  maxHp: 0,
  maxMp: 0,
  attack: 0,
  defense: 0,
  magic: 0,
  spirit: 0,
  speed: 0,
  luck: 0,
};

function equipmentBonuses(
  content: RpgContentPack,
  equipment: EquipmentSet,
): Partial<Stats>[] {
  const bonuses: Partial<Stats>[] = [];
  for (const itemId of [equipment.weapon, equipment.armor, equipment.accessory]) {
    if (!itemId) {
      continue;
    }
    const stats = content.items[itemId]?.stats;
    if (stats) {
      bonuses.push(stats);
    }
  }
  return bonuses;
}

function statsForCharacter(
  content: RpgContentPack,
  character: CharacterDef,
  equipment: EquipmentSet,
  level: number,
): Stats {
  return computeStats(
    character.baseStats,
    character.growth,
    level,
    equipmentBonuses(content, equipment),
    content.rules.maxLevel,
  );
}

export function memberStats(
  content: RpgContentPack,
  member: PartyMemberState,
): Stats {
  const character = content.characters[member.id];
  if (!character) {
    return { ...ZERO_STATS };
  }
  return statsForCharacter(content, character, member.equipment, member.level);
}

export function getLearnedSkillIds(
  content: RpgContentPack,
  member: PartyMemberState,
): string[] {
  const character = content.characters[member.id];
  if (!character) {
    return [];
  }
  return character.skills
    .filter((entry) => entry.level <= member.level)
    .sort((a, b) => a.level - b.level)
    .map((entry) => entry.skillId)
    .filter((skillId) => Boolean(content.skills[skillId]));
}

export function getLearnedSkills(
  content: RpgContentPack,
  member: PartyMemberState,
) {
  return getLearnedSkillIds(content, member)
    .map((id) => content.skills[id])
    .filter((skill): skill is NonNullable<typeof skill> => Boolean(skill));
}

export function createPartyMember(
  content: RpgContentPack,
  characterId: string,
  level: number,
): PartyMemberState | null {
  const character = content.characters[characterId];
  if (!character) {
    return null;
  }
  const member: PartyMemberState = {
    id: characterId,
    level: clamp(Math.floor(level), 1, content.rules.maxLevel),
    exp: 0,
    hp: 1,
    mp: 0,
    equipment: {
      weapon: character.initialEquipment.weapon ?? null,
      armor: character.initialEquipment.armor ?? null,
      accessory: character.initialEquipment.accessory ?? null,
    },
  };
  const stats = memberStats(content, member);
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
export function addExpToMember(
  content: RpgContentPack,
  member: PartyMemberState,
  amount: number,
): ExpResult {
  const character = content.characters[member.id];
  if (!character) {
    return { levels: [], hpGained: 0, mpGained: 0 };
  }
  return grantExperience(
    member,
    amount,
    (level) => statsForCharacter(content, character, member.equipment, level),
    content.rules.expCurve,
  );
}

export function healMember(
  content: RpgContentPack,
  member: PartyMemberState,
  hp: number,
  mp: number,
): void {
  const stats = memberStats(content, member);
  member.hp = clamp(member.hp + hp, 0, stats.maxHp);
  member.mp = clamp(member.mp + mp, 0, stats.maxMp);
}

export function fullHealMember(
  content: RpgContentPack,
  member: PartyMemberState,
): void {
  const stats = memberStats(content, member);
  member.hp = stats.maxHp;
  member.mp = stats.maxMp;
}
