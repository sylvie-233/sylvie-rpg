import type { AchievementDef } from '@sylvie/types';

export interface AchievementListFilter {
  search: string;
  /** 'all' 表示全部分类；其余为分类名或「未分类」 */
  category: string;
}

export interface AchievementListEntry {
  achievement: AchievementDef;
  /** 在完整成就数组中的真实索引 */
  index: number;
}

export interface VisibleReorderResult {
  achievements: AchievementDef[];
  /** 被移动条目在完整数组中的新索引 */
  movedIndex: number;
  /** 原先选中条目在完整数组中的新索引 */
  selectedIndex: number;
}

export function isAchievementVisible(
  achievement: AchievementDef,
  filter: AchievementListFilter,
): boolean {
  const categoryFilter = filter.category || 'all';
  if (
    categoryFilter !== 'all' &&
    (achievement.category?.trim() || '未分类') !== categoryFilter
  ) {
    return false;
  }
  const keyword = filter.search.trim().toLowerCase();
  if (!keyword) {
    return true;
  }
  return (
    achievement.id.toLowerCase().includes(keyword) ||
    achievement.title.toLowerCase().includes(keyword) ||
    achievement.description.toLowerCase().includes(keyword) ||
    (achievement.category ?? '').toLowerCase().includes(keyword)
  );
}

export function filterAchievementEntries(
  achievements: AchievementDef[],
  filter: AchievementListFilter,
): AchievementListEntry[] {
  return achievements
    .map((achievement, index) => ({ achievement, index }))
    .filter(({ achievement }) => isAchievementVisible(achievement, filter));
}

/**
 * 仅在可见条目顺序上重排，并映射回完整数组中的真实位置：
 * - 隐藏条目保留在原索引，不被移动；
 * - 可见条目按拖动/上下移语义重新占用原来的可见槽位；
 * - selectedIndex 跟随原选中条目（隐藏条目也保持自身索引）。
 */
export function reorderVisibleAchievements(
  achievements: AchievementDef[],
  visibleIndices: readonly number[],
  fromVisible: number,
  toVisible: number,
  selectedIndex?: number,
): VisibleReorderResult | null {
  if (
    !Number.isInteger(fromVisible) ||
    !Number.isInteger(toVisible) ||
    fromVisible === toVisible ||
    fromVisible < 0 ||
    toVisible < 0 ||
    fromVisible >= visibleIndices.length ||
    toVisible >= visibleIndices.length
  ) {
    return null;
  }
  const slots: number[] = [];
  for (const index of visibleIndices) {
    if (!Number.isInteger(index) || index < 0 || index >= achievements.length) {
      return null;
    }
    const previous = slots[slots.length - 1];
    if (previous !== undefined && index <= previous) {
      return null;
    }
    slots.push(index);
  }
  const entries = slots.map((actual) => ({
    actual,
    achievement: achievements[actual]!,
  }));
  const [moved] = entries.splice(fromVisible, 1);
  if (!moved) {
    return null;
  }
  entries.splice(toVisible, 0, moved);

  const next = [...achievements];
  const indexMap = new Map<number, number>();
  achievements.forEach((_, index) => indexMap.set(index, index));
  entries.forEach((entry, slot) => {
    const newActual = slots[slot]!;
    next[newActual] = entry.achievement;
    indexMap.set(entry.actual, newActual);
  });
  const movedIndex = slots[toVisible]!;
  const resolvedSelected =
    typeof selectedIndex === 'number' &&
    selectedIndex >= 0 &&
    selectedIndex < achievements.length
      ? (indexMap.get(selectedIndex) ?? selectedIndex)
      : movedIndex;
  return {
    achievements: next,
    movedIndex,
    selectedIndex: resolvedSelected,
  };
}

export function moveVisibleAchievement(
  achievements: AchievementDef[],
  visibleIndices: readonly number[],
  selectedVisiblePosition: number,
  delta: -1 | 1,
  selectedIndex?: number,
): VisibleReorderResult | null {
  return reorderVisibleAchievements(
    achievements,
    visibleIndices,
    selectedVisiblePosition,
    selectedVisiblePosition + delta,
    selectedIndex,
  );
}

/** 删除后优先选中同一可见位置的下一条（或上一条）可见成就 */
export function nextSelectionAfterDelete(
  visibleEntries: readonly AchievementListEntry[],
  deletedActualIndex: number,
  remainingLength: number,
): number {
  if (remainingLength <= 0) {
    return 0;
  }
  const visiblePosition = visibleEntries.findIndex(
    (entry) => entry.index === deletedActualIndex,
  );
  if (visiblePosition >= 0) {
    const remaining = visibleEntries.filter(
      (entry) => entry.index !== deletedActualIndex,
    );
    const candidate = remaining[Math.min(visiblePosition, remaining.length - 1)];
    if (candidate) {
      const mapped =
        candidate.index > deletedActualIndex
          ? candidate.index - 1
          : candidate.index;
      return Math.max(0, Math.min(mapped, remainingLength - 1));
    }
  }
  return Math.max(0, Math.min(deletedActualIndex, remainingLength - 1));
}
