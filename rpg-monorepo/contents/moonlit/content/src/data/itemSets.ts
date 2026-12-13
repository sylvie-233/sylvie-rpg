import type { EquipmentSetDef } from '@sylvie/types';

/** 装备套装：按已装备件数累计激活属性档位 */
export const ITEM_SETS: Record<string, EquipmentSetDef> = {
  knight_oath: {
    id: 'knight_oath',
    name: '骑士誓约',
    description: '骑士长枪、骑士铠甲与守护之戒组成的守护套装。',
    members: ['knight-lance', 'knight-plate', 'guard-ring'],
    bonuses: [
      { pieces: 2, label: '守护誓约', stats: { defense: 4, spirit: 2 } },
      { pieces: 3, label: '不破之盾', stats: { defense: 8, maxHp: 40 } },
    ],
  },
  moonweave: {
    id: 'moonweave',
    name: '月织秘仪',
    description: '月影杖、月华法袍与魔力护符共鸣的魔导套装。',
    members: ['moon-staff', 'moon-robe', 'mana-amulet'],
    bonuses: [
      { pieces: 2, label: '月辉', stats: { magic: 6, maxMp: 10 } },
      { pieces: 3, label: '秘仪圆满', stats: { magic: 12, spirit: 6, maxMp: 20 } },
    ],
  },
  starlit_grace: {
    id: 'starlit_grace',
    name: '星辉秘仪',
    description: '星辉坠饰、晶石杖与月华法袍共鸣的星之秘仪。',
    members: ['star-pendant', 'crystal-staff', 'moon-robe'],
    bonuses: [
      { pieces: 2, label: '星辉', stats: { magic: 6, spirit: 4 } },
      { pieces: 3, label: '秘仪', stats: { magic: 12, spirit: 8, maxMp: 30 } },
    ],
  },
  eclipse_regalia: {
    id: 'eclipse_regalia',
    name: '蚀月遗辉',
    description: '星辉剑与蚀月铠残留的蚀月之力。',
    members: ['starlight-blade', 'eclipse-armor'],
    bonuses: [{ pieces: 2, label: '蚀月共鸣', stats: { attack: 6, defense: 6, spirit: 4 } }],
  },
};
