import { describe, expect, it } from 'vitest';

import type { AchievementDef } from '@sylvie/types';

import {
  filterAchievementEntries,
  isAchievementVisible,
  moveVisibleAchievement,
  nextSelectionAfterDelete,
  reorderVisibleAchievements,
} from '../src/lib/achievement-list';

function item(
  id: string,
  category: string | undefined,
  title = `成就 ${id}`,
): AchievementDef {
  return {
    id,
    title,
    description: `描述 ${id}`,
    ...(category ? { category } : {}),
    condition: { type: 'flag', flag: id },
  };
}

const full: AchievementDef[] = [
  item('a', '主线'),
  item('hidden_h', '支线'),
  item('b', '主线'),
  item('hidden_i', undefined),
  item('c', '主线'),
];

describe('搜索 / 分类筛选', () => {
  it('按分类与关键词筛选并保留真实索引', () => {
    expect(filterAchievementEntries(full, { search: '', category: '主线' })).toEqual([
      { achievement: full[0], index: 0 },
      { achievement: full[2], index: 2 },
      { achievement: full[4], index: 4 },
    ]);
    expect(filterAchievementEntries(full, { search: '', category: '未分类' })).toEqual([
      { achievement: full[3], index: 3 },
    ]);
    expect(
      filterAchievementEntries(full, { search: 'b', category: '主线' }).map(
        (entry) => entry.index,
      ),
    ).toEqual([2]);
    expect(isAchievementVisible(full[1]!, { search: 'hidden_h', category: 'all' })).toBe(true);
    expect(isAchievementVisible(full[1]!, { search: 'hidden_h', category: '主线' })).toBe(false);
  });
});

describe('可见条目重排', () => {
  const visibleIndices = [0, 2, 4];

  it('筛选下上移/下移跨越隐藏项时保持隐藏项索引不变', () => {
    const down = moveVisibleAchievement(full, visibleIndices, 0, 1, 0);
    expect(down).not.toBeNull();
    expect(down?.achievements.map((entry) => entry.id)).toEqual([
      'b',
      'hidden_h',
      'a',
      'hidden_i',
      'c',
    ]);
    expect(down?.movedIndex).toBe(2);
    expect(down?.selectedIndex).toBe(2);

    const up = moveVisibleAchievement(full, visibleIndices, 2, -1, 4);
    expect(up?.achievements.map((entry) => entry.id)).toEqual([
      'a',
      'hidden_h',
      'c',
      'hidden_i',
      'b',
    ]);
    expect(up?.movedIndex).toBe(2);
    expect(up?.selectedIndex).toBe(2);
  });

  it('拖拽首项到末项时可见顺序正确且隐藏项不动', () => {
    const result = reorderVisibleAchievements(full, visibleIndices, 0, 2, 4);
    expect(result?.achievements.map((entry) => entry.id)).toEqual([
      'b',
      'hidden_h',
      'c',
      'hidden_i',
      'a',
    ]);
    expect(result?.movedIndex).toBe(4);
    // 原选中项 c 从索引 4 移动到索引 2，选中应跟随它
    expect(result?.selectedIndex).toBe(2);
  });

  it('拖拽末项到首项并保持隐藏选中项不变', () => {
    const result = reorderVisibleAchievements(full, visibleIndices, 2, 0, 3);
    expect(result?.achievements.map((entry) => entry.id)).toEqual([
      'c',
      'hidden_h',
      'a',
      'hidden_i',
      'b',
    ]);
    expect(result?.movedIndex).toBe(0);
    expect(result?.selectedIndex).toBe(3);
  });

  it('越界、无变化或非法可见索引返回 null', () => {
    expect(reorderVisibleAchievements(full, visibleIndices, 0, 0)).toBeNull();
    expect(reorderVisibleAchievements(full, visibleIndices, -1, 1)).toBeNull();
    expect(reorderVisibleAchievements(full, visibleIndices, 0, 3)).toBeNull();
    expect(moveVisibleAchievement(full, visibleIndices, 0, -1, 0)).toBeNull();
    expect(moveVisibleAchievement(full, visibleIndices, 2, 1, 4)).toBeNull();
    expect(reorderVisibleAchievements(full, [0, 0, 2], 0, 2)).toBeNull();
    expect(reorderVisibleAchievements(full, [0, 9, 2], 0, 2)).toBeNull();
  });

  it('删除后优先选择同可见位置的下一条或上一条', () => {
    const visibleEntries = filterAchievementEntries(full, {
      search: '',
      category: '主线',
    });
    // 删除实际索引 0 的 a，下一条可见项是原来的 b（索引 2），删除后变成索引 1
    expect(nextSelectionAfterDelete(visibleEntries, 0, 4)).toBe(1);
    // 删除实际索引 4 的 c，优先上一条可见项 b（索引 2）
    expect(nextSelectionAfterDelete(visibleEntries, 4, 4)).toBe(2);
    // 删除隐藏项时回退到相近位置
    expect(nextSelectionAfterDelete(visibleEntries, 1, 4)).toBe(1);
    expect(nextSelectionAfterDelete(visibleEntries, 0, 0)).toBe(0);
  });
});
