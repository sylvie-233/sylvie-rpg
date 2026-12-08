import type { StatusEffectDef } from '@sylvie/types';

export const STATUS_EFFECTS: Record<string, StatusEffectDef> = {
  poison: {
    id: 'poison',
    name: '中毒',
    description: '每回合损失少量 HP。',
    icon: 'antidote',
    duration: 3,
    tickDamageRatio: 0.06,
  },
  stun: {
    id: 'stun',
    name: '麻痹',
    description: '无法行动。',
    icon: 'thunder',
    duration: 1,
    preventsAction: true,
  },
  silence: {
    id: 'silence',
    name: '沉默',
    description: '无法使用技能。',
    icon: 'dark',
    duration: 2,
    preventsSkills: true,
  },
  attack_up: {
    id: 'attack_up',
    name: '攻击提升',
    description: '攻击力提升 25%。',
    icon: 'buff',
    duration: 3,
    statMultipliers: { attack: 1.25 },
  },
  defense_down: {
    id: 'defense_down',
    name: '防御下降',
    description: '防御力降低 25%。',
    icon: 'buff',
    duration: 3,
    statMultipliers: { defense: 0.75 },
  },
  regen: {
    id: 'regen',
    name: '再生',
    description: '每回合恢复少量 HP。',
    icon: 'heal',
    duration: 3,
    tickHealRatio: 0.08,
  },
};
