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
  },
  star_cat: {
    id: 'star_cat',
    name: '星见猫',
    description: '曾在星落湖畔迷路的小猫，似乎能看见星轨。',
    icon: 'cat-bell',
    unlockQuestId: 'cat_quest',
    unlockHint: '完成支线「迷路的小猫」后加入',
    stats: { speed: 4, luck: 8 },
  },
  eclipse_wisp: {
    id: 'eclipse_wisp',
    name: '蚀月残灵',
    description: '蚀月守卫消散后留下的一缕微光，安静地跟在队伍身后。',
    icon: 'dark',
    unlockFlag: 'eclipse_guardian_defeated',
    unlockHint: '击败蚀月守卫后加入',
    stats: { attack: 4, defense: 2 },
  },
};
