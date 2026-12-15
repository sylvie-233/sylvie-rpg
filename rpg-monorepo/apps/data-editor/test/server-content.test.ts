import fs from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  TABLE_PATHS,
  loadEditorContext,
  saveTables,
} from '../src/lib/server-content';
import { TABLE_KINDS } from '../src/lib/table-model';

describe('server-content 请求级上下文', () => {
  it('按请求读取五张表、引用、资源、使用索引与组合版本', async () => {
    const context = await loadEditorContext();
    expect(Object.keys(context.tables.items).length).toBeGreaterThan(0);
    expect(Object.keys(context.tables.shops).length).toBeGreaterThan(0);
    expect(Object.keys(context.tables.recipes).length).toBeGreaterThan(0);
    expect(context.version.split(':')).toHaveLength(5);
    expect(Object.keys(context.versions)).toEqual([...TABLE_KINDS]);
    expect(context.references.items.some((item) => item.id === 'herb')).toBe(true);
    expect(context.references.statuses.some((status) => status.id === 'poison')).toBe(true);
    expect(context.references.flags?.some((flag) => flag.id === 'treant_defeated')).toBe(true);
    expect(context.resources.icons).toContain('herb');
    expect(context.resources.enemySprites).toContain('slime');
    expect(context.usageIndex.items.herb?.some((usage) => usage.label.includes('初始背包'))).toBe(
      true,
    );
    expect(
      context.usageIndex.items.herb?.some((usage) => usage.label.includes('月见道具店')),
    ).toBe(true);
    expect(
      context.usageIndex.items.herb?.some((usage) => usage.label.includes('配方')),
    ).toBe(true);
    expect(
      context.usageIndex.skills.heal?.some((usage) => usage.label.includes('参战技能')),
    ).toBe(true);
    expect(
      context.usageIndex.shops.village_shop?.some((usage) => usage.editor === 'dialogue'),
    ).toBe(true);
  });

  it('baseVersion 与磁盘不一致时返回冲突与当前版本', async () => {
    const context = await loadEditorContext();
    const result = await saveTables(context.tables, { baseVersion: 'stale-version' });
    expect(result.ok).toBe(false);
    if (result.ok || !('conflict' in result) || !result.conflict) {
      throw new Error('应返回版本冲突');
    }
    expect(result.currentVersion).toBe(context.version);
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it('校验失败时返回 issues 且不写入文件', async () => {
    const context = await loadEditorContext();
    const invalid = structuredClone(context.tables);
    const herb = invalid.items.herb;
    if (!herb) {
      throw new Error('缺少药草');
    }
    herb.name = '';
    const result = await saveTables(invalid);
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('非法数据不应保存成功');
    }
    expect(result.issues.some((issue) => issue.includes('缺少名称'))).toBe(true);
    const after = await loadEditorContext();
    expect(after.tables.items.herb?.name).toBe('药草');
    expect(after.version).toBe(context.version);
  });

  it('商店与配方校验失败时拒绝写入任何文件', async () => {
    const context = await loadEditorContext();
    const before = new Map(
      TABLE_KINDS.map((kind) => [kind, fs.readFileSync(TABLE_PATHS[kind], 'utf8')]),
    );
    const invalid = structuredClone(context.tables);
    const shop = invalid.shops.village_shop;
    const recipe = invalid.recipes.potion;
    if (!shop || !recipe) {
      throw new Error('缺少商店或配方');
    }
    shop.items = [{ itemId: 'missing-item', stock: -1 }];
    shop.restock = 'weekly' as typeof shop.restock;
    recipe.output = { itemId: 'missing-output', count: 0 };
    recipe.unlockLevel = 1.5;

    const result = await saveTables(invalid);
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('非法商店 / 配方不应保存成功');
    }
    expect(result.issues.some((issue) => issue.includes('商品不存在：missing-item'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('商品库存必须是非负整数'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('补货周期无效'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('产物不存在：missing-output'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('解锁等级必须为正整数'))).toBe(true);
    for (const kind of TABLE_KINDS) {
      expect(fs.readFileSync(TABLE_PATHS[kind], 'utf8')).toBe(before.get(kind));
    }
  });

  it('保存五张表后可读取新版本与新引用，并能检测冲突', async () => {
    const context = await loadEditorContext();
    const backups = new Map(
      TABLE_KINDS.map((kind) => [kind, fs.readFileSync(TABLE_PATHS[kind], 'utf8')]),
    );
    try {
      const next = structuredClone(context.tables);
      const shop = next.shops.village_shop;
      const recipe = next.recipes.potion;
      if (!shop || !recipe) {
        throw new Error('缺少商店或配方');
      }
      shop.name = '自动化测试商店';
      shop.items = (shop.items ?? []).map((entry, index) =>
        index === 0 ? { ...entry, stock: 9 } : entry,
      );
      recipe.name = '自动化测试配方';
      recipe.gold = 12;

      const result = await saveTables(next, { baseVersion: context.version });
      expect(result.ok).toBe(true);
      if (!result.ok) {
        throw new Error(result.issues.join('；'));
      }
      expect(result.version).not.toBe(context.version);
      expect(result.version.split(':')).toHaveLength(5);
      expect(Object.keys(result.versions)).toEqual([...TABLE_KINDS]);

      const refreshed = await loadEditorContext();
      expect(refreshed.version).toBe(result.version);
      expect(refreshed.tables.shops.village_shop?.name).toBe('自动化测试商店');
      expect(refreshed.tables.recipes.potion?.name).toBe('自动化测试配方');
      expect(
        refreshed.usageIndex.items.herb?.some((usage) =>
          usage.label.includes('自动化测试商店'),
        ),
      ).toBe(true);
      expect(
        refreshed.usageIndex.items.herb?.some((usage) =>
          usage.label.includes('自动化测试配方'),
        ),
      ).toBe(true);

      const stale = await saveTables(next, { baseVersion: context.version });
      expect(stale.ok).toBe(false);
      if (stale.ok || !('conflict' in stale) || !stale.conflict) {
        throw new Error('旧版本保存应返回冲突');
      }
      expect(stale.currentVersion).toBe(result.version);
    } finally {
      for (const kind of TABLE_KINDS) {
        fs.writeFileSync(TABLE_PATHS[kind], backups.get(kind) ?? '');
      }
    }
    const restored = await loadEditorContext();
    expect(restored.version).toBe(context.version);
    expect(restored.tables.shops.village_shop?.name).toBe('月见道具店');
  });
});
