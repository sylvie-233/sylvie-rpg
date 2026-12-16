import { describe, expect, it } from 'vitest';

import type { EnemyDef, EnemyPhaseDef, ItemDef, ShopDef, SkillDef, Stats } from '@sylvie/types';

import {
  createEntry,
  fromCsv,
  nextPhaseId,
  normalizeEntries,
  setItemCuredStatus,
  setItemKind,
  sortPhasesByHpBelowDesc,
  syncItemCureStatuses,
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
      shops: {},
      recipes: {},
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

describe('技能冷却与 CSV 往返', () => {
  const skills: Record<string, SkillDef> = {
    heal_all: {
      id: 'heal_all',
      name: '群体治疗',
      description: '治疗全体队友',
      mpCost: 20,
      target: 'all-allies',
      kind: 'heal',
      element: 'holy',
      power: 1.25,
      icon: 'heal',
      cooldown: 3,
      inflicts: [{ statusId: 'poison', chance: 1, duration: 3 }],
    },
    royal_guard: {
      id: 'royal_guard',
      name: '王族守护',
      description: '大幅提升防御',
      mpCost: 16,
      target: 'self',
      kind: 'guard',
      element: 'holy',
      power: 0,
      icon: 'shield',
      cooldown: 3,
    },
    plain: {
      id: 'plain',
      name: '普通攻击',
      description: '',
      mpCost: 0,
      target: 'enemy',
      kind: 'physical',
      element: 'physical',
      power: 1,
      icon: 'physical',
    },
  };

  const plainSkill = skills.plain as SkillDef;

  it('CSV 导出与导入保留非负整数 cooldown，且不污染缺省技能', () => {
    const csv = toCsv('skills', skills);
    expect(csv.split('\r\n')[0]).toContain('cooldown');
    const result = fromCsv('skills', csv);
    expect(result.issues).toEqual([]);
    expect((result.entries.heal_all as SkillDef).cooldown).toBe(3);
    expect((result.entries.royal_guard as SkillDef).cooldown).toBe(3);
    expect(result.entries.plain as SkillDef).not.toHaveProperty('cooldown');
  });

  it('normalize 限制冷却为非负整数并剔除非法值', () => {
    const normalized = normalizeEntries('skills', {
      a: { ...plainSkill, id: 'a', cooldown: 2.6 },
      b: { ...plainSkill, id: 'b', cooldown: -2 },
      c: { ...plainSkill, id: 'c', cooldown: Number.NaN },
      d: { ...plainSkill, id: 'd' },
    });
    expect((normalized.a as SkillDef).cooldown).toBe(3);
    expect((normalized.b as SkillDef).cooldown).toBe(0);
    expect(normalized.c as SkillDef).not.toHaveProperty('cooldown');
    expect(normalized.d as SkillDef).not.toHaveProperty('cooldown');
  });

  it('校验冷却必须是有限非负整数', () => {
    const issues = validateEntries(
      'skills',
      {
        a: { ...plainSkill, id: 'a', cooldown: -1 },
        b: { ...plainSkill, id: 'b', cooldown: 1.5 },
        c: { ...plainSkill, id: 'c', cooldown: Number.NaN },
      },
      references,
    );
    expect(issues.filter((issue) => issue.includes('冷却回合必须为非负整数'))).toHaveLength(3);
  });
});

describe('CSV 字段缺省语义与布尔解析', () => {
  it('装备 CSV 往返不写入 usableInBattle / usableInField 等污染字段', () => {
    const weapon: ItemDef = {
      id: 'iron-sword',
      name: '铁剑',
      description: '可靠的铁剑。',
      kind: 'weapon',
      icon: 'iron-sword',
      price: 120,
      stats: { attack: 8 },
    };
    const csv = toCsv('items', { 'iron-sword': weapon });
    const result = fromCsv('items', csv);
    expect(result.issues).toEqual([]);
    const roundTrip = result.entries['iron-sword'] as ItemDef;
    expect(roundTrip).toEqual(weapon);
    expect(roundTrip).not.toHaveProperty('usableInBattle');
    expect(roundTrip).not.toHaveProperty('usableInField');
    expect(roundTrip).not.toHaveProperty('curePoison');
    expect(roundTrip).not.toHaveProperty('curesStatuses');
  });

  it('空名称与空图标不会被默认值掩盖，并给出可读提示', () => {
    const result = fromCsv(
      'items',
      [
        'id,name,kind,icon,price,usableInBattle,usableInField',
        'ghost,,weapon,,10,,',
      ].join('\n'),
    );
    const item = result.entries.ghost as ItemDef;
    expect(item.name).toBe('');
    expect(item.icon).toBe('');
    expect(item).not.toHaveProperty('usableInBattle');
    expect(item).not.toHaveProperty('usableInField');
    expect(result.issues.some((issue) => issue.includes('缺少必需字段：name'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('缺少必需字段：icon'))).toBe(true);
  });

  it('布尔解析支持大小写 TRUE/False、1/0、是/否、yes/no，并报告非法值', () => {
    const result = fromCsv(
      'items',
      [
        'id,name,kind,icon,price,sellable,stackable,usableInBattle,usableInField',
        'a,甲,consumable,herb,10,TRUE,False,1,0',
        'b,乙,consumable,herb,10,是,否,yes,no',
        'c,丙,consumable,herb,10,maybe,true,true,true',
      ].join('\n'),
    );
    const first = result.entries.a as ItemDef;
    expect(first.sellable).toBe(true);
    expect(first.stackable).toBe(false);
    expect(first.usableInBattle).toBe(true);
    expect(first.usableInField).toBe(false);
    const second = result.entries.b as ItemDef;
    expect(second.sellable).toBe(true);
    expect(second.stackable).toBe(false);
    expect(second.usableInBattle).toBe(true);
    expect(second.usableInField).toBe(false);
    const third = result.entries.c as ItemDef;
    expect(third).not.toHaveProperty('sellable');
    expect(result.issues.some((issue) => issue.includes('布尔值无法解析：maybe'))).toBe(true);
  });

  it('报告空行、非法 JSON、非法数字并保持可读行号', () => {
    const result = fromCsv(
      'enemies',
      [
        'id,name,sprite,element,exp',
        '',
        'slime,史莱姆,slime,fire,abc',
        'wolf,狼,wolf,ice,12,',
      ].join('\n'),
    );
    expect(result.issues.some((issue) => issue.includes('第 2 行为空行，已跳过'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('exp 不是合法数字：abc'))).toBe(true);
    expect((result.entries.slime as EnemyDef).exp).toBe(0);
    expect((result.entries.wolf as EnemyDef).exp).toBe(12);

    const invalidJson = fromCsv(
      'enemies',
      [
        'id,name,sprite,element,actions,phases',
        `slime,史莱姆,slime,fire,"[{""skillId"":""fire"",""weight"":1}]",not-json`,
      ].join('\n'),
    );
    expect(invalidJson.issues.some((issue) => issue.includes('phases 不是合法 JSON'))).toBe(true);
    expect((invalidJson.entries.slime as EnemyDef).actions).toEqual([
      { skillId: 'fire', weight: 1 },
    ]);
  });

  it('完整物品 CSV 往返保留全部字段且不缺失必需字段', () => {
    const item: ItemDef = {
      id: 'bomb',
      name: '炸裂弹',
      description: '对全体敌人造成火焰伤害。',
      kind: 'consumable',
      icon: 'bomb',
      price: 45,
      sellable: false,
      stackable: false,
      usableInBattle: true,
      usableInField: false,
      healHp: 10,
      healMp: 5,
      curePoison: true,
      curesStatuses: ['poison', 'regen'],
      reviveRatio: 0.5,
      damage: 80,
      damageElement: 'fire',
      damageAll: true,
      stats: { attack: 2, magic: 3 },
    };
    const csv = toCsv('items', { bomb: item });
    const result = fromCsv('items', csv);
    expect(result.issues).toEqual([]);
    expect(result.entries.bomb).toEqual(item);
  });
});

describe('解毒兼容字段与解除状态同步', () => {
  function baseItem(overrides: Partial<ItemDef> = {}): ItemDef {
    return {
      id: 'cure',
      name: '解药',
      description: '',
      kind: 'consumable',
      icon: 'antidote',
      price: 20,
      ...overrides,
    };
  }

  it('normalize 规范化时双向同步 curePoison 与 curesStatuses', () => {
    const legacy = normalizeEntries('items', {
      a: baseItem({ id: 'a', curePoison: true }),
      b: baseItem({ id: 'b', curesStatuses: ['poison', 'regen'] }),
      c: baseItem({ id: 'c', curesStatuses: ['regen'], curePoison: false }),
    });
    expect(legacy.a as ItemDef).toMatchObject({
      curePoison: true,
      curesStatuses: ['poison'],
    });
    expect(legacy.b as ItemDef).toMatchObject({
      curePoison: true,
      curesStatuses: ['poison', 'regen'],
    });
    const c = legacy.c as ItemDef;
    expect(c.curesStatuses).toEqual(['regen']);
    expect(c).not.toHaveProperty('curePoison');
  });

  it('setItemCuredStatus 勾选与取消 poison 时同步兼容字段', () => {
    const base = baseItem({ curesStatuses: ['poison', 'regen'], curePoison: true });
    const withoutPoison = setItemCuredStatus(base, 'poison', false);
    expect(withoutPoison.curesStatuses).toEqual(['regen']);
    expect(withoutPoison).not.toHaveProperty('curePoison');
    const withPoison = setItemCuredStatus(withoutPoison, 'poison', true);
    expect(withPoison.curePoison).toBe(true);
    expect(withPoison.curesStatuses).toEqual(['regen', 'poison']);
    const cleared = setItemCuredStatus(withPoison, 'regen', false);
    expect(cleared.curesStatuses).toEqual(['poison']);
    expect(cleared.curePoison).toBe(true);
  });

  it('兼容仅 curePoison=true 的旧条目在编辑其它状态时仍保留 poison', () => {
    const legacy = baseItem({ curePoison: true });
    const synced = syncItemCureStatuses(legacy);
    expect(synced.curesStatuses).toEqual(['poison']);
    const added = setItemCuredStatus(legacy, 'regen', true);
    expect(added.curePoison).toBe(true);
    expect(added.curesStatuses).toEqual(['poison', 'regen']);
    const removed = setItemCuredStatus(added, 'poison', false);
    expect(removed.curesStatuses).toEqual(['regen']);
    expect(removed).not.toHaveProperty('curePoison');
  });

  it('切换物品类型为装备时清理战斗/场景可用标志', () => {
    const consumable = baseItem({ usableInBattle: true, usableInField: true });
    const weapon = setItemKind(consumable, 'weapon');
    expect(weapon.kind).toBe('weapon');
    expect(weapon).not.toHaveProperty('usableInBattle');
    expect(weapon).not.toHaveProperty('usableInField');
    const created = createEntry('items', 'new_item') as ItemDef;
    expect(created.kind).toBe('consumable');
    expect(created.usableInBattle).toBe(true);
    expect(created.usableInField).toBe(true);
  });
});

describe('敌人战术阶段', () => {
  function phase(overrides: Partial<EnemyPhaseDef>): EnemyPhaseDef {
    return { id: 'phase', name: '阶段', hpBelow: 0.5, actions: [], ...overrides };
  }

  it('按 hpBelow 降序排序，未设置阈值视为任意 HP 排在最前', () => {
    const sorted = sortPhasesByHpBelowDesc([
      phase({ id: 'low', hpBelow: 0.2 }),
      phase({ id: 'always', hpBelow: undefined }),
      phase({ id: 'high', hpBelow: 0.6 }),
      phase({ id: 'mid', hpBelow: 0.4 }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['always', 'high', 'mid', 'low']);
  });

  it('生成不冲突的阶段 ID', () => {
    expect(nextPhaseId([])).toBe('phase_1');
    expect(nextPhaseId([phase({ id: 'phase_2' })])).toBe('phase_3');
    expect(nextPhaseId([phase({ id: 'phase_1' }), phase({ id: 'phase_2' })])).toBe('phase_3');
  });

  it('normalize 处理阶段字段、技能与排序', () => {
    const normalized = normalizeEntries('enemies', {
      slime: enemy({
        phases: [
          phase({
            id: ' low ',
            name: ' 低血 ',
            hpBelow: 0.2,
            message: ' 狂暴 ',
            actions: [{ skillId: ' fire ', weight: 2 }, { skillId: ' ', weight: 0 }],
          }),
          phase({ id: 'high', hpBelow: 0.7 }),
        ],
      }).slime as EnemyDef,
    });
    const phases = (normalized.slime as EnemyDef).phases ?? [];
    expect(phases.map((item) => item.id)).toEqual(['high', 'low']);
    expect(phases[1]).toMatchObject({
      id: 'low',
      name: '低血',
      hpBelow: 0.2,
      message: '狂暴',
      actions: [{ skillId: 'fire', weight: 2 }],
    });
  });

  it('校验阶段 ID 唯一、hpBelow 范围、技能引用与权重', () => {
    const issues = validateEntries(
      'enemies',
      enemy({
        phases: [
          phase({ id: '', hpBelow: 0.5 }),
          phase({ id: 'dup', hpBelow: 1.5, actions: [{ skillId: 'missing', weight: 0 }] }),
          phase({ id: 'dup', hpBelow: Number.NaN, weakness: 'water' as never }),
        ],
      }),
      references,
    );
    expect(issues.some((issue) => issue.includes('缺少阶段 ID'))).toBe(true);
    expect(issues.some((issue) => issue.includes('阶段 ID 重复：dup'))).toBe(true);
    expect(issues.some((issue) => issue.includes('HP 阈值必须在 0–1'))).toBe(true);
    expect(issues.some((issue) => issue.includes('引用了不存在的技能：missing'))).toBe(true);
    expect(issues.some((issue) => issue.includes('技能权重必须大于 0'))).toBe(true);
    expect(issues.some((issue) => issue.includes('weakness 属性无效：water'))).toBe(true);
  });
});

describe('校验补强与当前表自引用', () => {
  it('检测非有限数值、非法伤害属性与附加状态持续回合', () => {
    const itemIssues = validateEntries(
      'items',
      {
        herb: {
          id: 'herb',
          name: '药草',
          description: '',
          kind: 'consumable',
          icon: 'herb',
          price: 10,
          healHp: Number.NaN,
          healMp: -1,
          damage: Number.POSITIVE_INFINITY,
          reviveRatio: Number.NaN,
          damageElement: 'water' as never,
        } as ItemDef,
      },
      references,
    );
    expect(itemIssues.some((issue) => issue.includes('回复 HP必须为非负数'))).toBe(true);
    expect(itemIssues.some((issue) => issue.includes('回复 MP必须为非负数'))).toBe(true);
    expect(itemIssues.some((issue) => issue.includes('道具伤害必须为非负数'))).toBe(true);
    expect(itemIssues.some((issue) => issue.includes('复活比例必须在 0–1'))).toBe(true);
    expect(itemIssues.some((issue) => issue.includes('伤害属性无效：water'))).toBe(true);

    const skillIssues = validateEntries(
      'skills',
      {
        fire: {
          id: 'fire',
          name: '火球术',
          description: '',
          mpCost: 6,
          target: 'enemy',
          kind: 'magic',
          element: 'fire',
          power: 1.8,
          icon: 'fire',
          accuracy: Number.NaN,
          critBonus: 2,
          poisonChance: -1,
          inflicts: [
            { statusId: 'poison', chance: Number.NaN, duration: 0 },
            { statusId: 'poison', duration: 1.5 },
          ],
        },
      },
      references,
    );
    expect(skillIssues.some((issue) => issue.includes('accuracy 必须在 0–1'))).toBe(true);
    expect(skillIssues.some((issue) => issue.includes('critBonus 必须在 0–1'))).toBe(true);
    expect(skillIssues.some((issue) => issue.includes('poisonChance 必须在 0–1'))).toBe(true);
    expect(skillIssues.some((issue) => issue.includes('状态概率必须在 0–1'))).toBe(true);
    expect(skillIssues.filter((issue) => issue.includes('状态持续回合必须为正整数'))).toHaveLength(
      2,
    );
  });

  it('validateEntries 可选当前表以允许新物品 / 新技能自引用', () => {
    const tables: DataTables = {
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
      skills: {
        'new-skill': {
          id: 'new-skill',
          name: '新技能',
          description: '',
          mpCost: 1,
          target: 'enemy',
          kind: 'physical',
          element: 'physical',
          power: 1,
          icon: 'fire',
        } as SkillDef,
      },
      enemies: enemy({
        actions: [{ skillId: 'new-skill', weight: 1 }],
        drops: [{ itemId: 'new-item', chance: 1 }],
      }),
      shops: {},
      recipes: {},
    };
    expect(validateEntries('enemies', tables.enemies, references, undefined, tables)).toEqual([]);
    expect(validateTables(tables, references)).toEqual([]);
    const missing = validateTables(
      {
        ...tables,
        enemies: enemy({
          actions: [{ skillId: 'ghost-skill', weight: 1 }],
          drops: [{ itemId: 'ghost-item', chance: 1 }],
        }),
      },
      references,
    );
    expect(missing.some((issue) => issue.includes('不存在的技能：ghost-skill'))).toBe(true);
    expect(missing.some((issue) => issue.includes('不存在的物品：ghost-item'))).toBe(true);
  });

  it('商店营业时间保留并校验格式', () => {
    const shops = normalizeEntries('shops', {
      shop1: { id: ' shop1 ', name: ' 商店 ', hours: ' 08:00-20:00 ', itemIds: ['herb'] },
      shop2: { id: 'shop2', name: '全天店', hours: '  ', itemIds: ['herb'] },
    }) as unknown as Record<string, ShopDef>;
    expect(shops.shop1?.hours).toBe('08:00-20:00');
    expect(shops.shop2?.hours).toBeUndefined();
    const validIssues = validateEntries('shops', shops, references);
    expect(validIssues).toEqual([]);
    const invalidIssues = validateEntries(
      'shops',
      { shop1: { id: 'shop1', name: '坏时间', hours: '25:00-20:00', items: [] } },
      references,
    );
    expect(invalidIssues.some((issue) => issue.includes('营业时间格式无效'))).toBe(true);
  });

  it('validateTables 以当前三张表为准，删除仍被引用的条目会报错', () => {
    const issues = validateTables(
      {
        items: {},
        skills: {},
        enemies: enemy({
          actions: [{ skillId: 'fire', weight: 1 }],
          drops: [{ itemId: 'herb', chance: 0.5 }],
        }),
        shops: {},
        recipes: {},
      },
      references,
    );
    expect(issues.some((issue) => issue.includes('不存在的技能：fire'))).toBe(true);
    expect(issues.some((issue) => issue.includes('不存在的物品：herb'))).toBe(true);
  });
});
