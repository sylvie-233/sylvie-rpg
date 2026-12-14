import { describe, expect, it } from 'vitest';

import type { EnemyDef, ItemDef } from '@sylvie/types';

import { applyCsvImport, changedFields, diffCsvImport } from '../src/lib/csv-diff';
import { normalizeEntries } from '../src/lib/table-model';
import type { TableEntry } from '../src/lib/table-model';

function item(id: string, overrides: Partial<ItemDef> = {}): ItemDef {
  return {
    id,
    name: id,
    description: '',
    kind: 'consumable',
    icon: 'herb',
    price: 10,
    ...overrides,
  };
}

function currentItems(): Record<string, TableEntry> {
  return {
    herb: item('herb', { price: 20, healHp: 60 }),
    potion: item('potion', { price: 60 }),
    old: item('old'),
  };
}

function incomingItems(): Record<string, TableEntry> {
  return {
    herb: item('herb', { price: 25, healHp: 60 }),
    potion: item('potion', { price: 60 }),
    fresh: item('fresh'),
  };
}

describe('changedFields', () => {
  it('比较嵌套对象与数组并忽略 id', () => {
    const fields = changedFields(
      item('a', { price: 10, stats: { attack: 2 }, curesStatuses: ['poison'] }),
      item('a', { price: 12, stats: { attack: 3 }, curesStatuses: ['poison'] }),
    );
    expect(fields).toEqual(['price', 'stats']);
  });

  it('规范化后语义相同的条目视为未变化', () => {
    const before = normalizeEntries('items', {
      herb: item('herb', { curesStatuses: ['poison', ' poison '] }),
    }).herb as ItemDef;
    const after = normalizeEntries('items', {
      herb: item('herb', { curesStatuses: ['poison'] }),
    }).herb as ItemDef;
    expect(changedFields(before, after)).toEqual([]);
  });
});

describe('diffCsvImport', () => {
  it('统计新增、更新、删除、未变及字段变化', () => {
    const diff = diffCsvImport('items', currentItems(), incomingItems(), ['第 3 行为空行']);
    expect(diff.added).toEqual(['fresh']);
    expect(diff.updated).toEqual(['herb']);
    expect(diff.removed).toEqual(['old']);
    expect(diff.unchanged).toEqual(['potion']);
    expect(diff.issues).toEqual(['第 3 行为空行']);
    const updated = diff.items.find((entry) => entry.id === 'herb');
    expect(updated).toMatchObject({
      status: 'updated',
      changedFields: ['price'],
    });
    expect(diff.items.find((entry) => entry.id === 'fresh')?.status).toBe('added');
    expect(diff.items.find((entry) => entry.id === 'old')?.status).toBe('removed');
  });

  it('当前表与 CSV 仅规范化差异时不误报更新', () => {
    const diff = diffCsvImport(
      'items',
      { herb: item('herb', { curesStatuses: ['poison', ' poison '] }) },
      { herb: item('herb', { curesStatuses: ['poison'] }) },
    );
    expect(diff.updated).toEqual([]);
    expect(diff.unchanged).toEqual(['herb']);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
  });

  it('敌人阶段顺序在 CSV 往返后按阈值规范化比较', () => {
    const base: EnemyDef = {
      id: 'slime',
      name: '史莱姆',
      description: '',
      sprite: 'slime',
      stats: { maxHp: 10, maxMp: 0, attack: 2, defense: 1, magic: 0, spirit: 0, speed: 1, luck: 0 },
      element: 'physical',
      exp: 5,
      gold: 3,
      actions: [],
      drops: [],
    };
    const diff = diffCsvImport(
      'enemies',
      {
        slime: {
          ...base,
          phases: [
            { id: 'low', hpBelow: 0.2 },
            { id: 'high', hpBelow: 0.6 },
          ],
        },
      },
      {
        slime: {
          ...base,
          phases: [
            { id: 'high', hpBelow: 0.6 },
            { id: 'low', hpBelow: 0.2 },
          ],
        },
      },
    );
    expect(diff.unchanged).toEqual(['slime']);
  });
});

describe('applyCsvImport', () => {
  it('合并模式只更新/新增，保留 CSV 中缺失条目', () => {
    const current = currentItems();
    const result = applyCsvImport('items', current, incomingItems(), 'merge');
    expect(Object.keys(result.entries).sort()).toEqual(['fresh', 'herb', 'old', 'potion']);
    expect((result.entries.herb as ItemDef).price).toBe(25);
    expect(result.entries.old).toBe(current.old);
    expect(result.entries.potion).toBe(current.potion);
    expect(result.diff.removed).toEqual(['old']);
  });

  it('替换模式按 CSV 重写并删除缺失条目', () => {
    const result = applyCsvImport('items', currentItems(), incomingItems(), 'replace');
    expect(Object.keys(result.entries).sort()).toEqual(['fresh', 'herb', 'potion']);
    expect(result.entries.old).toBeUndefined();
    expect((result.entries.herb as ItemDef).price).toBe(25);
    expect(result.entries.fresh).toMatchObject({ id: 'fresh', kind: 'consumable' });
  });

  it('透传解析问题并允许空表替换', () => {
    const result = applyCsvImport('items', currentItems(), {}, 'replace', ['第 2 行缺少 id']);
    expect(result.diff.issues).toEqual(['第 2 行缺少 id']);
    expect(result.entries).toEqual({});
  });
});
