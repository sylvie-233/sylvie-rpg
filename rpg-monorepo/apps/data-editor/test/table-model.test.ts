import { describe, expect, it } from 'vitest';

import type { EnemyDef, ItemDef, SkillDef, Stats } from '@sylvie/types';

import {
  createEntry,
  fromCsv,
  normalizeEntries,
  toCsv,
  validateEntries,
  validateTables,
} from '../src/lib/table-model';
import type { DataReferences, DataTables } from '../src/lib/table-model';

const references: DataReferences = {
  items: [{ id: 'herb', name: '药草' }],
  skills: [{ id: 'fire', name: '火球术' }],
  enemies: [],
  statuses: [{ id: 'poison', name: '中毒' }],
};

const stats: Stats = {
  maxHp: 24,
  maxMp: 0,
  attack: 7,
  defense: 4,
  magic: 2,
  spirit: 2,
  speed: 4,
  luck: 2,
};

function enemy(overrides: Partial<EnemyDef>): Record<string, EnemyDef> {
  return {
    slime: {
      id: 'slime',
      name: '史莱姆',
      description: '软乎乎的魔物。',
      sprite: 'slime',
      stats,
      element: 'physical',
      exp: 8,
      gold: 6,
      actions: [],
      drops: [],
      ...overrides,
    },
  };
}

describe('createEntry', () => {
  it('为三种数据表生成可直接编辑的默认记录', () => {
    const item = createEntry('items', 'new_item') as ItemDef;
    expect(item.kind).toBe('consumable');
    expect(item.icon).toBe('new_item');
    expect(item.price).toBe(0);

    const skill = createEntry('skills', 'new_skill') as SkillDef;
    expect(skill.target).toBe('enemy');
    expect(skill.power).toBe(1);

    const foe = createEntry('enemies', 'new_enemy') as EnemyDef;
    expect(foe.stats.maxHp).toBe(0);
    expect(foe.actions).toEqual([]);
  });
});

describe('normalizeEntries', () => {
  it('修剪键与 ID、限制价格、补全敌人属性和过滤空引用', () => {
    const normalized = normalizeEntries('enemies', {
      ' slime ': {
        id: 'old_id',
        name: ' 史莱姆 ',
        description: '',
        sprite: ' slime ',
        stats: { maxHp: 24 } as Stats,
        element: 'physical',
        exp: 8,
        gold: -5,
        actions: [{ skillId: ' fire ', weight: 2 }, { skillId: ' ', weight: 1 }],
        drops: [{ itemId: '', chance: 0.5 }],
      } as unknown as EnemyDef,
    });
    const entry = normalized.slime as EnemyDef;
    expect(normalized.old_id).toBeUndefined();
    expect(entry.id).toBe('slime');
    expect(entry.name).toBe('史莱姆');
    expect(entry.stats.maxHp).toBe(24);
    expect(entry.stats.speed).toBe(0);
    expect(entry.gold).toBe(0);
    expect(entry.actions).toEqual([{ skillId: 'fire', weight: 2 }]);
    expect(entry.drops).toEqual([]);
  });

  it('去重物品的解除状态列表', () => {
    const normalized = normalizeEntries('items', {
      herb: {
        id: ' herb ',
        name: '药草',
        description: '',
        kind: 'consumable',
        icon: 'herb',
        price: 20,
        curesStatuses: ['poison', ' poison ', ''],
      } as ItemDef,
    });
    expect((normalized.herb as ItemDef).curesStatuses).toEqual(['poison']);
  });
});

describe('validateEntries', () => {
  it('发现物品与敌人的无效引用和数值问题', () => {
    const issues = validateEntries(
      'enemies',
      enemy({
        actions: [{ skillId: 'missing', weight: 0 }],
        drops: [{ itemId: 'missing', chance: 2 }],
        weakness: 'thunder',
      }),
      references,
    );
    expect(issues.some((issue) => issue.includes('不存在的技能：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('权重必须大于 0'))).toBe(true);
    expect(issues.some((issue) => issue.includes('不存在的物品：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('掉落概率必须在 0–1'))).toBe(true);
  });

  it('校验技能附加状态与概率', () => {
    const skill: SkillDef = {
      id: 'fire',
      name: '火球术',
      description: '',
      mpCost: 6,
      target: 'enemy',
      kind: 'magic',
      element: 'fire',
      power: 1.8,
      icon: 'fire',
      inflicts: [{ statusId: 'missing', chance: 1.5 }],
    };
    const issues = validateEntries('skills', { fire: skill }, references);
    expect(issues.some((issue) => issue.includes('不存在的状态：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('状态概率必须在 0–1'))).toBe(true);
  });

  it('校验图标与敌人贴图资源是否存在', () => {
    const resources = { icons: ['herb', 'fire'], enemySprites: ['slime'] };
    const itemIssues = validateEntries(
      'items',
      {
        herb: {
          id: 'herb',
          name: '药草',
          description: '',
          kind: 'consumable',
          icon: 'missing-icon',
          price: 10,
        } as ItemDef,
      },
      references,
      resources,
    );
    expect(itemIssues.some((issue) => issue.includes('图标资源不存在：missing-icon'))).toBe(
      true,
    );
    const enemyIssues = validateEntries(
      'enemies',
      enemy({ sprite: 'missing-sprite' }),
      references,
      resources,
    );
    expect(enemyIssues.some((issue) => issue.includes('贴图资源不存在：missing-sprite'))).toBe(
      true,
    );
    expect(validateEntries('enemies', enemy({ sprite: 'slime' }), references, resources)).toEqual(
      [],
    );
  });

  it('汇总三张表的校验结果', () => {
    const tables: DataTables = {
      items: {
        herb: {
          id: 'herb',
          name: '',
          description: '',
          kind: 'consumable',
          icon: '',
          price: -1,
          curesStatuses: ['missing'],
        } as ItemDef,
      },
      skills: {},
      enemies: enemy({}),
    };
    const issues = validateTables(tables, references);
    expect(issues.some((issue) => issue.includes('缺少名称'))).toBe(true);
    expect(issues.some((issue) => issue.includes('价格必须为非负数'))).toBe(true);
    expect(issues.some((issue) => issue.includes('不存在的状态：missing'))).toBe(true);
  });
});

describe('CSV 导入导出', () => {
  it('物品 CSV 往返保留属性、状态与布尔值', () => {
    const item: ItemDef = {
      id: 'herb',
      name: '药草',
      description: '回复 60 HP。',
      kind: 'consumable',
      icon: 'herb',
      price: 20,
      healHp: 60,
      curesStatuses: ['poison'],
      usableInBattle: true,
      usableInField: false,
      stats: { attack: 2 },
    };
    const csv = toCsv('items', { herb: item });
    const result = fromCsv('items', csv);
    expect(result.issues).toEqual([]);
    const roundTrip = result.entries.herb as ItemDef;
    expect(roundTrip).toMatchObject({
      id: 'herb',
      name: '药草',
      price: 20,
      healHp: 60,
      curesStatuses: ['poison'],
      usableInBattle: true,
      usableInField: false,
      stats: { attack: 2 },
    });
  });

  it('敌人 CSV 往返保留技能权重与掉落', () => {
    const csv = toCsv(
      'enemies',
      enemy({
        weakness: 'fire',
        actions: [{ skillId: 'fire', weight: 3 }],
        drops: [{ itemId: 'herb', chance: 0.3 }],
        phases: [
          {
            id: 'rage',
            name: '狂怒',
            hpBelow: 0.5,
            message: '暴怒！',
            actions: [{ skillId: 'fire', weight: 5 }],
          },
        ],
      }),
    );
    const result = fromCsv('enemies', csv);
    expect(result.issues).toEqual([]);
    const roundTrip = result.entries.slime as EnemyDef;
    expect(roundTrip.actions).toEqual([{ skillId: 'fire', weight: 3 }]);
    expect(roundTrip.drops).toEqual([{ itemId: 'herb', chance: 0.3 }]);
    expect(roundTrip.weakness).toBe('fire');
    expect(roundTrip.phases?.[0]).toMatchObject({
      id: 'rage',
      hpBelow: 0.5,
      actions: [{ skillId: 'fire', weight: 5 }],
    });
  });

  it('支持中文逗号分隔的状态、跳过空 ID 并报告重复 ID', () => {
    const result = fromCsv(
      'items',
      ['id,name,icon,price,curesStatuses', 'herb,药草,herb,20,poison，poison', ',无ID,,0,', 'herb,重复,herb,1,'].join(
        '\n',
      ),
    );
    // 中文逗号分隔后由 normalize 去重
    expect((result.entries.herb as ItemDef).curesStatuses).toEqual(['poison']);
    expect(result.issues.some((issue) => issue.includes('缺少 id'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('id 重复：herb'))).toBe(true);
    // 重复行不会覆盖首条
    expect((result.entries.herb as ItemDef).name).toBe('药草');
  });
});
