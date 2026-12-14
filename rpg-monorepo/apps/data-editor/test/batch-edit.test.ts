import { describe, expect, it } from 'vitest';

import type { EnemyDef, ItemDef, SkillDef, Stats } from '@sylvie/types';

import {
  applyBatchEdit,
  BATCH_FIELDS,
  previewBatchEdit,
  readBatchField,
} from '../src/lib/batch-edit';
import type { TableEntry } from '../src/lib/table-model';

const BASE_STATS: Stats = {
  maxHp: 24,
  maxMp: 0,
  attack: 7,
  defense: 4,
  magic: 2,
  spirit: 2,
  speed: 4,
  luck: 2,
};

function items(): Record<string, TableEntry> {
  return {
    herb: {
      id: 'herb',
      name: '药草',
      description: '',
      kind: 'consumable',
      icon: 'herb',
      price: 20,
      healHp: 60,
      reviveRatio: 0.5,
    } as ItemDef,
    sword: {
      id: 'sword',
      name: '剑',
      description: '',
      kind: 'weapon',
      icon: 'sword',
      price: 100,
      stats: { attack: 8 },
    } as ItemDef,
  };
}

function skills(): Record<string, TableEntry> {
  return {
    fire: {
      id: 'fire',
      name: '火球',
      description: '',
      mpCost: 6,
      target: 'enemy',
      kind: 'magic',
      element: 'fire',
      power: 1.8,
      icon: 'fire',
      accuracy: 0.9,
      cooldown: 2,
    } as SkillDef,
    slash: {
      id: 'slash',
      name: '斩击',
      description: '',
      mpCost: 3,
      target: 'enemy',
      kind: 'physical',
      element: 'physical',
      power: 1.2,
      icon: 'physical',
    } as SkillDef,
  };
}

function enemies(): Record<string, TableEntry> {
  return {
    slime: {
      id: 'slime',
      name: '史莱姆',
      description: '',
      sprite: 'slime',
      stats: { ...BASE_STATS },
      element: 'physical',
      exp: 10,
      gold: 8,
      actions: [],
      drops: [],
    } as EnemyDef,
    wolf: {
      id: 'wolf',
      name: '狼',
      description: '',
      sprite: 'wolf',
      stats: { ...BASE_STATS, attack: 12 },
      element: 'physical',
      exp: 20,
      gold: 15,
      actions: [],
      drops: [],
    } as EnemyDef,
  };
}

describe('BATCH_FIELDS', () => {
  it('只暴露允许批量编辑的数值字段', () => {
    expect(BATCH_FIELDS.items.map((field) => field.key)).toEqual([
      'price',
      'healHp',
      'healMp',
      'damage',
      'reviveRatio',
    ]);
    expect(BATCH_FIELDS.skills.map((field) => field.key)).toEqual([
      'mpCost',
      'power',
      'accuracy',
      'critBonus',
      'poisonChance',
      'cooldown',
    ]);
    expect(BATCH_FIELDS.enemies.map((field) => field.key)).toEqual([
      ...['maxHp', 'maxMp', 'attack', 'defense', 'magic', 'spirit', 'speed', 'luck'].map(
        (statKey) => `stats.${statKey}`,
      ),
      'exp',
      'gold',
    ]);
  });
});

describe('previewBatchEdit', () => {
  it('按比例调整物品价格并取整、尊重上限下限', () => {
    const preview = previewBatchEdit('items', items(), ['herb', 'sword', 'missing'], {
      field: 'price',
      operation: 'multiply',
      value: 1.15,
    });
    expect(preview.issues).toEqual([]);
    expect(preview.skipped).toEqual(['missing']);
    expect(preview.changes).toEqual([
      { id: 'herb', field: 'price', before: 20, after: 23 },
      { id: 'sword', field: 'price', before: 100, after: 115 },
    ]);

    const clamped = previewBatchEdit('items', items(), ['herb'], {
      field: 'reviveRatio',
      operation: 'add',
      value: 0.9,
    });
    expect(clamped.changes[0]?.after).toBe(1);

    const negative = previewBatchEdit('items', items(), ['herb'], {
      field: 'price',
      operation: 'add',
      value: -1000,
    });
    expect(negative.changes[0]?.after).toBe(0);
  });

  it('支持小数精度与强制取整', () => {
    const normal = previewBatchEdit('skills', skills(), ['fire'], {
      field: 'power',
      operation: 'multiply',
      value: 1.1,
    });
    expect(normal.changes[0]?.after).toBe(1.98);

    const rounded = previewBatchEdit('skills', skills(), ['fire'], {
      field: 'power',
      operation: 'multiply',
      value: 1.1,
      round: true,
    });
    expect(rounded.changes[0]?.after).toBe(2);
  });

  it('加减 / 按比例跳过缺省字段，设定可写入缺省字段', () => {
    const skipped = previewBatchEdit('skills', skills(), ['fire', 'slash'], {
      field: 'accuracy',
      operation: 'multiply',
      value: 2,
    });
    expect(skipped.changes.map((change) => change.id)).toEqual(['fire']);
    expect(skipped.changes[0]?.after).toBe(1);
    expect(skipped.skipped).toEqual(['slash']);
    expect(skipped.unchanged).toEqual([]);

    const set = previewBatchEdit('skills', skills(), ['fire', 'slash'], {
      field: 'accuracy',
      operation: 'set',
      value: 0.75,
    });
    expect(set.changes).toEqual([
      { id: 'fire', field: 'accuracy', before: 0.9, after: 0.75 },
      { id: 'slash', field: 'accuracy', before: undefined, after: 0.75 },
    ]);
  });

  it('批量调整敌人嵌套 stats 与 exp/gold，并标记未变化条目', () => {
    const preview = previewBatchEdit('enemies', enemies(), ['slime', 'wolf'], {
      field: 'stats.attack',
      operation: 'add',
      value: 3,
    });
    expect(preview.changes).toEqual([
      { id: 'slime', field: 'stats.attack', before: 7, after: 10 },
      { id: 'wolf', field: 'stats.attack', before: 12, after: 15 },
    ]);

    const exp = previewBatchEdit('enemies', enemies(), ['slime', 'wolf'], {
      field: 'exp',
      operation: 'set',
      value: 20,
    });
    expect(exp.changes.map((change) => change.id)).toEqual(['slime']);
    expect(exp.unchanged).toEqual(['wolf']);
  });

  it('非法字段、非有限数值与重复选择给出可读结果', () => {
    const invalidField = previewBatchEdit('items', items(), ['herb'], {
      field: 'description',
      operation: 'add',
      value: 1,
    });
    expect(invalidField.changes).toEqual([]);
    expect(invalidField.skipped).toEqual(['herb']);
    expect(invalidField.issues[0]).toContain('不支持的批量字段');

    const invalidValue = previewBatchEdit('items', items(), ['herb'], {
      field: 'price',
      operation: 'add',
      value: Number.NaN,
    });
    expect(invalidValue.issues[0]).toContain('有限数字');

    const duplicate = previewBatchEdit('items', items(), ['herb', 'herb'], {
      field: 'price',
      operation: 'set',
      value: 5,
    });
    expect(duplicate.changes).toHaveLength(1);
  });
});

describe('applyBatchEdit', () => {
  it('返回新表且不修改原对象，嵌套 stats 也生成新对象', () => {
    const source = enemies();
    const originalWolf = source.wolf as EnemyDef;
    const result = applyBatchEdit('enemies', source, ['wolf'], {
      field: 'stats.attack',
      operation: 'set',
      value: 30,
    });
    expect(result.changed).toBe(true);
    expect((result.entries.wolf as EnemyDef).stats.attack).toBe(30);
    expect(originalWolf.stats.attack).toBe(12);
    expect(source.wolf).toBe(originalWolf);
    expect(result.entries.slime).toBe(source.slime);
    expect(readBatchField('enemies', result.entries.wolf as EnemyDef, 'stats.attack')).toBe(30);
  });

  it('无变化时返回原表引用', () => {
    const source = items();
    const result = applyBatchEdit('items', source, ['herb'], {
      field: 'price',
      operation: 'set',
      value: 20,
    });
    expect(result.changed).toBe(false);
    expect(result.entries).toBe(source);
    expect(result.preview.unchanged).toEqual(['herb']);
  });
});
