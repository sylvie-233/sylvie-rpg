import type { ItemDef } from '@sylvie/types';

export interface QuickSlotEntry {
  item: ItemDef;
  count: number;
}

export interface QuickTargetMember {
  id: string;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
}

function slotPriority(item: ItemDef): number {
  if ((item.reviveRatio ?? 0) > 0) {
    return 0;
  }
  if (item.healHp !== undefined) {
    return 1;
  }
  if (item.healMp !== undefined) {
    return 2;
  }
  if (item.curePoison || item.curesStatuses?.length) {
    return 3;
  }
  return 4;
}

/** 从背包中挑选可在场景外使用的道具，复活/回复类优先，保持原背包顺序 */
export function buildQuickSlots(
  entries: QuickSlotEntry[],
  limit = 4,
): QuickSlotEntry[] {
  return entries
    .filter((entry) => entry.count > 0 && entry.item.usableInField)
    .sort((a, b) => slotPriority(a.item) - slotPriority(b.item))
    .slice(0, Math.max(0, Math.floor(limit)));
}

/**
 * 快捷道具的自动目标：
 * 有人倒下且道具可复活时优先复活；否则选择 HP 比例最低的队友，再考虑 MP。
 */
export function chooseQuickItemTarget(
  members: QuickTargetMember[],
  item: ItemDef,
): string | null {
  if (members.length === 0) {
    return null;
  }
  const alive = members.filter((member) => member.hp > 0);
  if ((item.reviveRatio ?? 0) > 0) {
    const fallen = members.find((member) => member.hp <= 0);
    if (fallen) {
      return fallen.id;
    }
  }
  if (item.healHp !== undefined) {
    const injured = alive.filter((member) => member.hp < member.maxHp);
    if (injured.length > 0) {
      return injured.reduce((best, member) =>
        member.hp / Math.max(1, member.maxHp) < best.hp / Math.max(1, best.maxHp)
          ? member
          : best,
      ).id;
    }
  }
  if (item.healMp !== undefined) {
    const drained = alive.filter((member) => member.mp < member.maxMp);
    if (drained.length > 0) {
      return drained.reduce((best, member) =>
        member.mp / Math.max(1, member.maxMp) < best.mp / Math.max(1, best.maxMp)
          ? member
          : best,
      ).id;
    }
  }
  return (alive[0] ?? members[0])?.id ?? null;
}
