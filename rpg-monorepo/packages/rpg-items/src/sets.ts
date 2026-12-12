import type {
  EquipmentSet,
  EquipmentSetBonusView,
  EquipmentSetDef,
  EquipmentSetTierDef,
  Stats,
  StatKey,
} from '@sylvie/types';

const STAT_KEYS: readonly StatKey[] = [
  'maxHp',
  'maxMp',
  'attack',
  'defense',
  'magic',
  'spirit',
  'speed',
  'luck',
];

export interface ActiveEquipmentSetTier extends EquipmentSetTierDef {
  stats: Partial<Stats>;
}

export interface ActiveEquipmentSet {
  setId: string;
  name: string;
  pieces: number;
  totalPieces: number;
  activeTiers: ActiveEquipmentSetTier[];
  /** 所有已激活档位的累计属性 */
  stats: Partial<Stats>;
}

function equippedIds(equipment: EquipmentSet): Set<string> {
  const ids = [equipment.weapon, equipment.armor, equipment.accessory];
  return new Set(ids.filter((id): id is string => Boolean(id)));
}

/** 当前装备中属于该套装的件数；同名物品只计一次 */
export function equipmentSetPieceCount(
  set: EquipmentSetDef,
  equipment: EquipmentSet,
): number {
  const equipped = equippedIds(equipment);
  const members = new Set(set.members);
  let pieces = 0;
  for (const id of equipped) {
    if (members.has(id)) {
      pieces += 1;
    }
  }
  return pieces;
}

/** 合并多份属性加成，只保留非零项 */
export function mergeStatBonuses(bonuses: (Partial<Stats> | undefined)[]): Partial<Stats> {
  const result: Partial<Stats> = {};
  for (const bonus of bonuses) {
    if (!bonus) {
      continue;
    }
    for (const key of STAT_KEYS) {
      const value = bonus[key];
      if (value === undefined) {
        continue;
      }
      const next = (result[key] ?? 0) + value;
      if (next !== 0) {
        result[key] = next;
      } else {
        delete result[key];
      }
    }
  }
  return result;
}

/**
 * 计算当前装备触发的套装与档位。
 * 只返回至少装备 1 件的套装；未达到档位时 activeTiers 为空，便于 UI 显示进度。
 */
export function activeEquipmentSets(
  equipment: EquipmentSet,
  sets: Record<string, EquipmentSetDef> | undefined,
): ActiveEquipmentSet[] {
  if (!sets) {
    return [];
  }
  const result: ActiveEquipmentSet[] = [];
  for (const set of Object.values(sets)) {
    const pieces = equipmentSetPieceCount(set, equipment);
    if (pieces <= 0) {
      continue;
    }
    const activeTiers = set.bonuses
      .filter((tier) => tier.pieces > 0 && tier.pieces <= pieces)
      .sort((left, right) => left.pieces - right.pieces)
      .map((tier) => ({ ...tier, stats: tier.stats ?? {} }));
    result.push({
      setId: set.id,
      name: set.name,
      pieces,
      totalPieces: new Set(set.members).size,
      activeTiers,
      stats: mergeStatBonuses(activeTiers.map((tier) => tier.stats)),
    });
  }
  return result;
}

/** 将已激活档位的属性加成展平，供属性计算注入 */
export function equipmentSetStatBonuses(
  equipment: EquipmentSet,
  sets: Record<string, EquipmentSetDef> | undefined,
): Partial<Stats>[] {
  return activeEquipmentSets(equipment, sets).flatMap((set) =>
    set.activeTiers.map((tier) => tier.stats),
  );
}

/** UI 快照使用的套装视图 */
export function equipmentSetBonusViews(
  equipment: EquipmentSet,
  sets: Record<string, EquipmentSetDef> | undefined,
): EquipmentSetBonusView[] {
  return activeEquipmentSets(equipment, sets).map((set) => ({
    setId: set.setId,
    name: set.name,
    pieces: set.pieces,
    totalPieces: set.totalPieces,
    activeTiers: set.activeTiers.map((tier) => ({
      pieces: tier.pieces,
      ...(tier.label ? { label: tier.label } : {}),
      stats: { ...tier.stats },
    })),
    stats: { ...set.stats },
  }));
}
