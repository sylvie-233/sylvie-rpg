import { describe, expect, it } from 'vitest';

import type { CraftingRecipeDef, ItemDef, ShopDef } from '@sylvie/types';

import { BATCH_FIELDS, previewBatchEdit } from '../src/lib/batch-edit';
import {
  createEntry,
  isCsvTableKind,
  normalizeEntries,
  validateEntries,
  validateTables,
} from '../src/lib/table-model';
import type { DataReferences, DataTables, TableEntry } from '../src/lib/table-model';

const references: DataReferences = {
  items: [
    { id: 'herb', name: '药草' },
    { id: 'potion', name: '回复药' },
    { id: 'silver-coin', name: '银币' },
  ],
  skills: [],
  enemies: [],
  statuses: [],
  flags: [{ id: 'treant_defeated', name: 'treant_defeated' }],
};

function shop(overrides: Partial<ShopDef> = {}): ShopDef {
  return {
    id: 'test_shop',
    name: '测试商店',
    restock: 'daily',
    items: [{ itemId: 'herb', stock: 5 }],
    ...overrides,
  };
}

function recipe(overrides: Partial<CraftingRecipeDef> = {}): CraftingRecipeDef {
  return {
    id: 'test_recipe',
    name: '测试配方',
    description: '把药草煮成回复药。',
    output: { itemId: 'potion', count: 1 },
    materials: [{ itemId: 'herb', count: 2 }],
    gold: 10,
    ...overrides,
  };
}

describe('商店 / 配方默认条目', () => {
  it('为商店与配方生成可编辑的默认记录', () => {
    const newShop = createEntry('shops', 'new_shop') as ShopDef;
    expect(newShop).toMatchObject({ id: 'new_shop', name: '新商店', restock: 'never' });
    expect(newShop.items).toEqual([]);

    const newRecipe = createEntry('recipes', 'new_recipe') as CraftingRecipeDef;
    expect(newRecipe).toMatchObject({
      id: 'new_recipe',
      name: '新配方',
      description: '',
      gold: 0,
    });
    expect(newRecipe.materials).toEqual([]);
  });

  it('批量编辑与 CSV 仅面向物品 / 技能 / 敌人', () => {
    expect(BATCH_FIELDS.shops).toEqual([]);
    expect(BATCH_FIELDS.recipes).toEqual([]);
    expect(isCsvTableKind('shops')).toBe(false);
    expect(isCsvTableKind('recipes')).toBe(false);
    expect(isCsvTableKind('enemies')).toBe(true);
    const preview = previewBatchEdit('shops', {}, ['test_shop'], {
      field: 'buyMultiplier',
      operation: 'add',
      value: 1,
    });
    expect(preview.changes).toEqual([]);
    expect(preview.issues[0]).toContain('不支持的批量字段');
  });
});

describe('商店规范化与校验', () => {
  it('规范化修剪字段、保留数值约束并转换旧版 itemIds', () => {
    const normalized = normalizeEntries('shops', {
      ' legacy ': {
        id: 'old',
        name: ' 旧货摊 ',
        itemIds: [' herb ', 'potion'],
        buyMultiplier: 1.2,
        sellMultiplier: Number.NaN,
        stockGroup: ' group ',
        currencyItemId: ' silver-coin ',
      } as unknown as TableEntry,
    });
    const legacy = normalized.legacy as ShopDef;
    expect(normalized.old).toBeUndefined();
    expect(legacy).toEqual({
      id: 'legacy',
      name: '旧货摊',
      items: [{ itemId: 'herb' }, { itemId: 'potion' }],
      buyMultiplier: 1.2,
      stockGroup: 'group',
      currencyItemId: 'silver-coin',
    });
    expect(legacy).not.toHaveProperty('itemIds');
  });

  it('规范化保留非法倍率、库存与补货周期供校验报告', () => {
    const normalized = normalizeEntries('shops', {
      broken: {
        id: 'broken',
        name: '问题商店',
        restock: 'weekly' as ShopDef['restock'],
        buyMultiplier: -1,
        sellMultiplier: 0,
        items: [
          { itemId: ' herb ', price: 0, stock: 1.5 },
          { itemId: 'potion', price: Number.NaN, stock: Number.NaN },
        ],
      } as ShopDef,
    });
    const broken = normalized.broken as ShopDef;
    expect(broken.restock).toBe('weekly');
    expect(broken.buyMultiplier).toBe(-1);
    expect(broken.sellMultiplier).toBe(0);
    expect(broken.items).toEqual([
      { itemId: 'herb', price: 0, stock: 1.5 },
      { itemId: 'potion' },
    ]);
  });

  it('校验商店字段与商品引用、重复、价格和库存', () => {
    const issues = validateEntries(
      'shops',
      {
        bad: shop({
          id: 'other',
          name: '',
          restock: 'weekly' as ShopDef['restock'],
          buyMultiplier: 0,
          sellMultiplier: -0.5,
          currencyItemId: 'missing-coin',
          items: [
            { itemId: 'missing', price: 0, stock: -1 },
            { itemId: 'herb', price: -2, stock: 1.5 },
            { itemId: 'herb', stock: 0 },
            { itemId: '' },
          ],
        }),
      },
      references,
    );
    expect(issues.some((issue) => issue.includes('id 与数据键不一致'))).toBe(true);
    expect(issues.some((issue) => issue.includes('缺少名称'))).toBe(true);
    expect(issues.some((issue) => issue.includes('补货周期无效'))).toBe(true);
    expect(issues.some((issue) => issue.includes('购买价格倍率必须大于 0'))).toBe(true);
    expect(issues.some((issue) => issue.includes('出售价格倍率必须大于 0'))).toBe(true);
    expect(issues.some((issue) => issue.includes('货币物品不存在：missing-coin'))).toBe(true);
    expect(issues.some((issue) => issue.includes('商品不存在：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('商品重复：herb'))).toBe(true);
    expect(issues.some((issue) => issue.includes('商品价格必须大于 0'))).toBe(true);
    expect(issues.some((issue) => issue.includes('商品库存必须是非负整数'))).toBe(true);
    expect(issues.some((issue) => issue.includes('缺少物品 ID'))).toBe(true);
  });

  it('兼容旧版 itemIds 并校验其引用与重复', () => {
    const issues = validateEntries(
      'shops',
      {
        legacy: {
          id: 'legacy',
          name: '旧商店',
          itemIds: ['herb', 'missing', 'herb'],
        },
      },
      references,
    );
    expect(issues.some((issue) => issue.includes('商品不存在：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('商品重复：herb'))).toBe(true);
    expect(
      validateEntries(
        'shops',
        { legacy: { id: 'legacy', name: '旧商店', itemIds: ['herb'] } },
        references,
      ),
    ).toEqual([]);
  });

  it('商店可引用当前编辑中新增的物品', () => {
    const tables = {
      items: {
        'new-item': {
          id: 'new-item',
          name: '新物品',
          description: '',
          kind: 'material',
          icon: 'herb',
          price: 1,
        } as ItemDef,
      },
      skills: {},
      enemies: {},
      shops: {},
      recipes: {},
    };
    expect(
      validateEntries(
        'shops',
        {
          test_shop: shop({
            items: [{ itemId: 'new-item', stock: 1 }],
            currencyItemId: 'new-item',
          }),
        },
        references,
        undefined,
        tables,
      ),
    ).toEqual([]);
  });
});

describe('配方规范化与校验', () => {
  it('规范化修剪字符串并保留非法数值供校验', () => {
    const normalized = normalizeEntries('recipes', {
      ' potion ': {
        id: 'old',
        name: ' 回复药 ',
        description: ' 熬煮 ',
        category: ' 药剂 ',
        output: { itemId: ' potion ', count: 1 },
        materials: [{ itemId: ' herb ', count: 2 }],
        gold: -1,
        unlockLevel: 2.5,
        unlockFlag: ' treant_defeated ',
        unlockHint: ' 解锁 ',
      } as unknown as TableEntry,
    });
    expect(normalized.old).toBeUndefined();
    expect(normalized.potion).toEqual({
      id: 'potion',
      name: '回复药',
      description: '熬煮',
      category: '药剂',
      output: { itemId: 'potion', count: 1 },
      materials: [{ itemId: 'herb', count: 2 }],
      gold: -1,
      unlockLevel: 2.5,
      unlockFlag: 'treant_defeated',
      unlockHint: '解锁',
    });
  });

  it('规范化缺省值与空字符串字段', () => {
    const normalized = normalizeEntries('recipes', {
      sparse: {
        id: 'sparse',
        name: '稀疏配方',
        output: { itemId: 'potion', count: 1 },
        materials: [{ itemId: 'herb', count: 1 }],
      } as unknown as TableEntry,
    });
    const sparse = normalized.sparse as CraftingRecipeDef;
    expect(sparse.description).toBe('');
    expect(sparse).not.toHaveProperty('category');
    expect(sparse).not.toHaveProperty('gold');
    expect(sparse).not.toHaveProperty('unlockLevel');
    expect(sparse).not.toHaveProperty('unlockFlag');
    expect(sparse).not.toHaveProperty('unlockHint');
  });

  it('校验产物、材料、金币与解锁等级', () => {
    const missingName = recipe({ id: 'other', name: '' });
    const issues = validateEntries(
      'recipes',
      {
        bad: recipe({
          id: 'other',
          name: '',
          output: { itemId: 'missing', count: 0 },
          materials: [
            { itemId: 'missing-material', count: 0 },
            { itemId: 'herb', count: -1 },
          ],
          gold: -5,
          unlockLevel: 0,
        }),
        fractional: recipe({
          id: 'fractional',
          output: { itemId: 'potion', count: 1 },
          materials: [],
          unlockLevel: 1.5,
        }),
        missingName,
      },
      references,
    );
    expect(issues.some((issue) => issue.includes('缺少名称'))).toBe(true);
    expect(issues.some((issue) => issue.includes('产物不存在：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('产物数量必须大于 0'))).toBe(true);
    expect(issues.some((issue) => issue.includes('材料不存在：missing-material'))).toBe(true);
    expect(issues.some((issue) => issue.includes('材料数量必须大于 0'))).toBe(true);
    expect(issues.some((issue) => issue.includes('配方金币消耗必须为非负数'))).toBe(true);
    expect(
      issues.filter((issue) => issue.includes('解锁等级必须为正整数')),
    ).toHaveLength(2);
  });

  it('校验缺失产物与非数组材料列表', () => {
    const issues = validateEntries(
      'recipes',
      {
        broken: {
          id: 'broken',
          name: '损坏配方',
          description: '',
          output: null,
          materials: 'bad',
        } as unknown as TableEntry,
      },
      references,
    );
    expect(issues.some((issue) => issue.includes('缺少产物配置'))).toBe(true);
    expect(issues.some((issue) => issue.includes('材料列表必须是数组'))).toBe(true);
  });

  it('配方可引用当前编辑中新增的物品，删除被引用物品会被汇总校验发现', () => {
    const tables: DataTables = {
      items: {
        herb: {
          id: 'herb',
          name: '药草',
          description: '',
          kind: 'material',
          icon: 'herb',
          price: 1,
        } as ItemDef,
      },
      skills: {},
      enemies: {},
      shops: {
        test_shop: shop({ items: [{ itemId: 'herb', stock: 1 }] }),
      },
      recipes: {
        test_recipe: recipe({
          output: { itemId: 'herb', count: 1 },
          materials: [{ itemId: 'herb', count: 1 }],
        }),
      },
    };
    // 商店/配方引用的药草存在于当前表，但 references 中仅有 herb 之外的物品也能校验通过
    expect(validateTables(tables, references)).toEqual([]);

    const issues = validateTables({ ...tables, items: {} }, references);
    expect(issues.some((issue) => issue.includes('商品不存在：herb'))).toBe(true);
    expect(issues.some((issue) => issue.includes('产物不存在：herb'))).toBe(true);
    expect(issues.some((issue) => issue.includes('材料不存在：herb'))).toBe(true);
  });
});
