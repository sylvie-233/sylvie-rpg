import { describe, expect, it } from 'vitest';

import type { EquipmentSet, EquipmentSetDef } from '@sylvie/types';

import {
  activeEquipmentSets,
  equipmentSetBonusViews,
  equipmentSetPieceCount,
  equipmentSetStatBonuses,
  mergeStatBonuses,
} from '../src/sets';

const SET: EquipmentSetDef = {
  id: 'knight',
  name: '骑士套',
  members: ['lance', 'plate', 'ring'],
  bonuses: [
    { pieces: 2, label: '守护', stats: { defense: 4, spirit: 2 } },
    { pieces: 3, label: '不破', stats: { defense: 8, maxHp: 40 } },
  ],
};

const SETS = { knight: SET };

function equipment(overrides: Partial<EquipmentSet> = {}): EquipmentSet {
  return { weapon: null, armor: null, accessory: null, ...overrides };
}

describe('装备套装', () => {
  it('按已装备成员计数并忽略无关物品', () => {
    expect(
      equipmentSetPieceCount(SET, equipment({ weapon: 'lance', armor: 'cloth' })),
    ).toBe(1);
    expect(
      equipmentSetPieceCount(
        SET,
        equipment({ weapon: 'lance', armor: 'plate', accessory: 'ring' }),
      ),
    ).toBe(3);
    expect(equipmentSetPieceCount(SET, equipment())).toBe(0);
  });

  it('未达到档位时保留套装进度与空档位', () => {
    const [set] = activeEquipmentSets(equipment({ weapon: 'lance' }), SETS);
    expect(set).toMatchObject({
      setId: 'knight',
      pieces: 1,
      totalPieces: 3,
      activeTiers: [],
      stats: {},
    });
  });

  it('达到档位后累计属性，多个档位可同时激活', () => {
    const twoPieces = activeEquipmentSets(
      equipment({ weapon: 'lance', armor: 'plate' }),
      SETS,
    )[0];
    expect(twoPieces?.activeTiers.map((tier) => tier.label)).toEqual(['守护']);
    expect(twoPieces?.stats).toEqual({ defense: 4, spirit: 2 });

    const threePieces = activeEquipmentSets(
      equipment({ weapon: 'lance', armor: 'plate', accessory: 'ring' }),
      SETS,
    )[0];
    expect(threePieces?.activeTiers.map((tier) => tier.pieces)).toEqual([2, 3]);
    expect(threePieces?.stats).toEqual({ defense: 12, spirit: 2, maxHp: 40 });
  });

  it('输出可直接注入属性计算的加成数组', () => {
    const bonuses = equipmentSetStatBonuses(
      equipment({ weapon: 'lance', armor: 'plate', accessory: 'ring' }),
      SETS,
    );
    expect(bonuses).toEqual([
      { defense: 4, spirit: 2 },
      { defense: 8, maxHp: 40 },
    ]);
    expect(equipmentSetStatBonuses(equipment(), SETS)).toEqual([]);
    expect(equipmentSetStatBonuses(equipment({ weapon: 'lance' }), undefined)).toEqual([]);
  });

  it('生成 UI 视图并合并非零属性', () => {
    const views = equipmentSetBonusViews(
      equipment({ weapon: 'lance', armor: 'plate' }),
      SETS,
    );
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      setId: 'knight',
      name: '骑士套',
      pieces: 2,
      totalPieces: 3,
      stats: { defense: 4, spirit: 2 },
    });
    expect(views[0]?.activeTiers[0]?.label).toBe('守护');

    expect(mergeStatBonuses([{ attack: 2 }, { attack: -2, speed: 1 }])).toEqual({
      speed: 1,
    });
  });
});
