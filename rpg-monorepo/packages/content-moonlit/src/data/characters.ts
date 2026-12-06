import type { CharacterDef } from '@sylvie/types';

export const CHARACTERS: Record<string, CharacterDef> = {
  hero: {
    id: 'hero',
    name: '艾伦',
    title: '见习剑士',
    portrait: 'hero',
    sprite: 'hero',
    baseStats: {
      maxHp: 48,
      maxMp: 12,
      attack: 10,
      defense: 7,
      magic: 4,
      spirit: 4,
      speed: 8,
      luck: 5,
    },
    growth: {
      maxHp: 12,
      maxMp: 3,
      attack: 2.2,
      defense: 1.6,
      magic: 0.8,
      spirit: 1.1,
      speed: 1.3,
      luck: 0.5,
    },
    initialEquipment: {
      weapon: 'wooden-sword',
      armor: 'cloth-robe',
    },
    skills: [
      { level: 1, skillId: 'power_slash' },
      { level: 5, skillId: 'flame_slash' },
      { level: 8, skillId: 'whirlwind' },
    ],
  },
  selene: {
    id: 'selene',
    name: '塞琳',
    title: '月之魔导士',
    portrait: 'selene',
    sprite: 'selene',
    baseStats: {
      maxHp: 34,
      maxMp: 26,
      attack: 5,
      defense: 4,
      magic: 12,
      spirit: 8,
      speed: 9,
      luck: 6,
    },
    growth: {
      maxHp: 8,
      maxMp: 6,
      attack: 0.8,
      defense: 1.2,
      magic: 2.4,
      spirit: 1.8,
      speed: 1.4,
      luck: 0.8,
    },
    initialEquipment: {
      weapon: 'oak-staff',
      armor: 'cloth-robe',
    },
    skills: [
      { level: 1, skillId: 'fire' },
      { level: 2, skillId: 'heal' },
      { level: 4, skillId: 'ice' },
      { level: 6, skillId: 'thunder' },
      { level: 9, skillId: 'heal_all' },
    ],
  },
  gareth: {
    id: 'gareth',
    name: '加雷斯',
    title: '王国骑士',
    portrait: 'gareth',
    sprite: 'gareth',
    baseStats: {
      maxHp: 62,
      maxMp: 10,
      attack: 12,
      defense: 10,
      magic: 3,
      spirit: 5,
      speed: 5,
      luck: 3,
    },
    growth: {
      maxHp: 15,
      maxMp: 2,
      attack: 2,
      defense: 2.2,
      magic: 0.5,
      spirit: 1.2,
      speed: 1,
      luck: 0.4,
    },
    initialEquipment: {
      weapon: 'knight-lance',
      armor: 'leather-armor',
    },
    skills: [
      { level: 1, skillId: 'shield_bash' },
      { level: 4, skillId: 'holy_lance' },
      { level: 6, skillId: 'royal_guard' },
      { level: 9, skillId: 'earth_break' },
    ],
  },
};

export function getCharacter(id: string): CharacterDef | undefined {
  return CHARACTERS[id];
}
