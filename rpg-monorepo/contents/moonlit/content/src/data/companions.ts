import type { CompanionDef } from '@sylvie/types';

/** 伙伴：解锁后可在菜单选择同行，提供全队属性光环 */
export const COMPANIONS: Record<string, CompanionDef> = {
  luna: {
    id: 'luna',
    name: '月灵·露娜',
    description: '栖居在月之泪光辉中的小精灵，喜欢停在塞琳的帽檐上。',
    icon: 'moon-crystal',
    unlockFlag: 'met_elder',
    unlockHint: '与村长交谈后加入',
    stats: { maxMp: 12, magic: 3, spirit: 2 },
    portrait: 'star_seer',
    favoriteItemId: 'ether',
    fieldSkill: {
      id: 'luna_blessing',
      name: '月之恩惠',
      description: '回复全队 30% 最大 HP。',
      type: 'heal',
      healRatio: 0.3,
      cooldownDays: 1,
    },
    battle: {
      stats: { maxHp: 90, maxMp: 80, attack: 8, defense: 10, magic: 24, spirit: 18, speed: 9, luck: 8 },
      skills: ['heal', 'ice'],
    },
  },
  star_cat: {
    id: 'star_cat',
    name: '星见猫',
    description: '曾在星落湖畔迷路的小猫，似乎能看见星轨。',
    icon: 'cat-bell',
    unlockQuestId: 'cat_quest',
    unlockHint: '完成支线「迷路的小猫」后加入',
    stats: { speed: 4, luck: 8 },
    portrait: 'cat',
    favoriteItemId: 'herb',
    fieldSkill: {
      id: 'cat_nap',
      name: '星见小憩',
      description: '回复全队 15% 最大 HP。',
      type: 'heal',
      healRatio: 0.15,
      cooldownDays: 1,
    },
    battle: {
      stats: { maxHp: 70, maxMp: 0, attack: 20, defense: 8, magic: 6, spirit: 6, speed: 16, luck: 12 },
      skills: ['claw', 'bite'],
    },
  },
  eclipse_wisp: {
    id: 'eclipse_wisp',
    name: '蚀月残灵',
    description: '蚀月守卫消散后留下的一缕微光，安静地跟在队伍身后。',
    icon: 'dark',
    unlockFlag: 'eclipse_guardian_defeated',
    unlockHint: '击败蚀月守卫后加入',
    stats: { attack: 4, defense: 2 },
    portrait: 'future_visitor',
    favoriteItemId: 'potion',
    fieldSkill: {
      id: 'wisp_glow',
      name: '残灵微光',
      description: '回复全队 20% 最大 HP。',
      type: 'heal',
      healRatio: 0.2,
      cooldownDays: 2,
    },
    battle: {
      stats: { maxHp: 100, maxMp: 60, attack: 10, defense: 12, magic: 22, spirit: 16, speed: 8, luck: 6 },
      skills: ['shadow_bolt', 'curse'],
    },
  },
};
