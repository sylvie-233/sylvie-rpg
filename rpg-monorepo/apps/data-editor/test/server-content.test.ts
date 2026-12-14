import { describe, expect, it } from 'vitest';

import { loadEditorContext, saveTables } from '../src/lib/server-content';

describe('server-content 请求级上下文', () => {
  it('按请求读取表、引用、资源、使用索引与组合版本', async () => {
    const context = await loadEditorContext();
    expect(Object.keys(context.tables.items).length).toBeGreaterThan(0);
    expect(context.version.split(':')).toHaveLength(3);
    expect(context.references.items.some((item) => item.id === 'herb')).toBe(true);
    expect(context.references.statuses.some((status) => status.id === 'poison')).toBe(true);
    expect(context.resources.icons).toContain('herb');
    expect(context.resources.enemySprites).toContain('slime');
    expect(context.usageIndex.items.herb?.some((usage) => usage.label.includes('初始背包'))).toBe(
      true,
    );
    expect(
      context.usageIndex.skills.heal?.some((usage) => usage.label.includes('参战技能')),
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
});
