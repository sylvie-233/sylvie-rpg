import type {
  CraftingRecipeDef,
  EnemyActionDef,
  EnemyDef,
  EnemyPhaseDef,
  ItemDef,
  ItemKind,
  SkillDef,
  ShopDef,
  ShopEntry,
  StatKey,
  Stats,
  StatusApplicationDef,
} from '@sylvie/types';
import { isValidActiveHours } from '@sylvie/rpg-world';

export type TableKind = 'items' | 'skills' | 'enemies' | 'shops' | 'recipes';

/** 支持 CSV 导入导出与批量数值编辑的数值表 */
export type CsvTableKind = 'items' | 'skills' | 'enemies';

export interface DataTables {
  items: Record<string, ItemDef>;
  skills: Record<string, SkillDef>;
  enemies: Record<string, EnemyDef>;
  shops: Record<string, ShopDef>;
  recipes: Record<string, CraftingRecipeDef>;
}

export type TableEntry = ItemDef | SkillDef | EnemyDef | ShopDef | CraftingRecipeDef;

export interface ReferenceOption {
  id: string;
  name: string;
}

export interface DataReferences {
  items: ReferenceOption[];
  skills: ReferenceOption[];
  enemies: ReferenceOption[];
  statuses: ReferenceOption[];
  /** 内容包中可推导出的旗帜名，供自动补全使用 */
  flags?: ReferenceOption[];
}

export interface DataResources {
  icons: string[];
  enemySprites: string[];
}

export const TABLE_KINDS: readonly TableKind[] = [
  'items',
  'skills',
  'enemies',
  'shops',
  'recipes',
];

export const CSV_TABLE_KINDS: readonly CsvTableKind[] = ['items', 'skills', 'enemies'];

export const TABLE_LABELS: Record<TableKind, string> = {
  items: '物品',
  skills: '技能',
  enemies: '敌人',
  shops: '商店',
  recipes: '配方',
};

export const TABLE_FILES: Record<TableKind, string> = {
  items: 'items.json',
  skills: 'skills.json',
  enemies: 'enemies.json',
  shops: 'shops.json',
  recipes: 'recipes.json',
};

export const ELEMENTS = ['physical', 'fire', 'ice', 'thunder', 'holy', 'dark'] as const;
export const ITEM_KINDS = ['consumable', 'weapon', 'armor', 'accessory', 'key', 'material', 'fish'] as const;
export const SKILL_TARGETS = ['enemy', 'all-enemies', 'ally', 'all-allies', 'self'] as const;
export const SKILL_KINDS = ['physical', 'magic', 'heal', 'revive', 'guard'] as const;

export const STAT_KEYS: readonly StatKey[] = [
  'maxHp',
  'maxMp',
  'attack',
  'defense',
  'magic',
  'spirit',
  'speed',
  'luck',
];

export const STAT_LABELS: Record<StatKey, string> = {
  maxHp: '最大 HP',
  maxMp: '最大 MP',
  attack: '攻击',
  defense: '防御',
  magic: '魔力',
  spirit: '魔防',
  speed: '速度',
  luck: '幸运',
};

export const ELEMENT_LABELS: Record<(typeof ELEMENTS)[number], string> = {
  physical: '物理',
  fire: '火',
  ice: '冰',
  thunder: '雷',
  holy: '光',
  dark: '暗',
};

const ELEMENT_OPTIONS = ELEMENTS.map((value) => ({ value, label: ELEMENT_LABELS[value] }));

export const ITEM_KIND_LABELS: Record<(typeof ITEM_KINDS)[number], string> = {
  consumable: '消耗品',
  weapon: '武器',
  armor: '防具',
  accessory: '饰品',
  key: '关键道具',
  material: '素材',
  fish: '鱼类',
};

export const SKILL_KIND_LABELS: Record<(typeof SKILL_KINDS)[number], string> = {
  physical: '物理',
  magic: '魔法',
  heal: '治疗',
  revive: '复活',
  guard: '守护',
};

export const SKILL_TARGET_LABELS: Record<(typeof SKILL_TARGETS)[number], string> = {
  enemy: '单个敌人',
  'all-enemies': '全体敌人',
  ally: '单个队友',
  'all-allies': '全体队友',
  self: '自身',
};

const ITEM_KIND_OPTIONS = ITEM_KINDS.map((value) => ({ value, label: ITEM_KIND_LABELS[value] }));
const SKILL_KIND_OPTIONS = SKILL_KINDS.map((value) => ({ value, label: SKILL_KIND_LABELS[value] }));
const SKILL_TARGET_OPTIONS = SKILL_TARGETS.map((value) => ({
  value,
  label: SKILL_TARGET_LABELS[value],
}));

export type FieldType = 'text' | 'textarea' | 'number' | 'boolean' | 'select';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  step?: number;
  min?: number;
  max?: number;
  hint?: string;
  /** 下拉框允许留空（不写入该字段） */
  optional?: boolean;
}

export const ITEM_FIELDS: readonly FieldDef[] = [
  { key: 'id', label: 'ID', type: 'text', hint: '保存时作为数据键' },
  { key: 'name', label: '名称', type: 'text' },
  { key: 'kind', label: '类型', type: 'select', options: ITEM_KIND_OPTIONS },
  { key: 'icon', label: '图标', type: 'text', hint: '图标资源名' },
  { key: 'price', label: '价格', type: 'number', min: 0, step: 1 },
  { key: 'description', label: '描述', type: 'textarea' },
  { key: 'sellable', label: '可出售', type: 'boolean', hint: '缺省 true' },
  { key: 'stackable', label: '可堆叠', type: 'boolean', hint: '缺省 true' },
  { key: 'usableInBattle', label: '战斗可用', type: 'boolean' },
  { key: 'usableInField', label: '场景可用', type: 'boolean' },
  { key: 'healHp', label: '回复 HP', type: 'number', min: 0, step: 1 },
  { key: 'healMp', label: '回复 MP', type: 'number', min: 0, step: 1 },
  { key: 'curePoison', label: '解除中毒', type: 'boolean', hint: '兼容字段，与解除状态 poison 同步' },
  { key: 'reviveRatio', label: '复活比例', type: 'number', min: 0, max: 1, step: 0.1 },
  { key: 'damage', label: '道具伤害', type: 'number', min: 0, step: 1 },
  { key: 'damageElement', label: '伤害属性', type: 'select', options: ELEMENT_OPTIONS, optional: true },
  { key: 'damageAll', label: '全体伤害', type: 'boolean' },
];

export const SKILL_FIELDS: readonly FieldDef[] = [
  { key: 'id', label: 'ID', type: 'text', hint: '保存时作为数据键' },
  { key: 'name', label: '名称', type: 'text' },
  { key: 'kind', label: '类型', type: 'select', options: SKILL_KIND_OPTIONS },
  { key: 'target', label: '目标', type: 'select', options: SKILL_TARGET_OPTIONS },
  { key: 'element', label: '属性', type: 'select', options: ELEMENT_OPTIONS },
  { key: 'mpCost', label: 'MP 消耗', type: 'number', min: 0, step: 1 },
  { key: 'cooldown', label: '冷却回合', type: 'number', min: 0, step: 1, hint: '非负整数，缺省 0' },
  { key: 'power', label: '倍率', type: 'number', min: 0, step: 0.05 },
  { key: 'accuracy', label: '命中率', type: 'number', min: 0, max: 1, step: 0.05 },
  { key: 'critBonus', label: '暴击加成', type: 'number', min: 0, max: 1, step: 0.05 },
  { key: 'poisonChance', label: '中毒概率', type: 'number', min: 0, max: 1, step: 0.05 },
  { key: 'icon', label: '图标', type: 'text', hint: '图标资源名' },
  { key: 'description', label: '描述', type: 'textarea' },
];

export const ENEMY_FIELDS: readonly FieldDef[] = [
  { key: 'id', label: 'ID', type: 'text', hint: '保存时作为数据键' },
  { key: 'name', label: '名称', type: 'text' },
  { key: 'sprite', label: '贴图', type: 'text', hint: '敌人图片资源名' },
  { key: 'element', label: '属性', type: 'select', options: ELEMENT_OPTIONS },
  { key: 'weakness', label: '弱点', type: 'select', options: ELEMENT_OPTIONS, optional: true },
  { key: 'resist', label: '抗性', type: 'select', options: ELEMENT_OPTIONS, optional: true },
  { key: 'exp', label: '经验', type: 'number', min: 0, step: 1 },
  { key: 'gold', label: '金币', type: 'number', min: 0, step: 1 },
  { key: 'boss', label: 'BOSS', type: 'boolean' },
  { key: 'description', label: '描述', type: 'textarea' },
];

export const SHOP_FIELDS: readonly FieldDef[] = [
  { key: 'id', label: 'ID', type: 'text', hint: '保存时作为数据键' },
  { key: 'name', label: '名称', type: 'text' },
  {
    key: 'restock',
    label: '补货周期',
    type: 'select',
    options: [
      { value: 'never', label: '不补货（never）' },
      { value: 'daily', label: '每日补货（daily）' },
    ],
    optional: true,
    hint: '缺省 never',
  },
  {
    key: 'buyMultiplier',
    label: '购买价格倍率',
    type: 'number',
    min: 0.01,
    step: 0.05,
    hint: '缺省 1，必须大于 0',
  },
  {
    key: 'sellMultiplier',
    label: '出售价格倍率',
    type: 'number',
    min: 0.01,
    step: 0.05,
    hint: '缺省 0.5，必须大于 0',
  },
  {
    key: 'hours',
    label: '营业时间',
    type: 'text',
    optional: true,
    hint: '例如 08:00-20:00；缺省全天营业；支持逗号分隔多个时段与跨午夜',
  },
  {
    key: 'stockGroup',
    label: '共享库存组',
    type: 'text',
    optional: true,
    hint: '同组商店共享库存；缺省按商店 ID 独立',
  },
  {
    key: 'currencyItemId',
    label: '特殊货币物品',
    type: 'text',
    optional: true,
    hint: '缺省使用金币；可从物品下拉提示中选择',
  },
];

export const RECIPE_FIELDS: readonly FieldDef[] = [
  { key: 'id', label: 'ID', type: 'text', hint: '保存时作为数据键' },
  { key: 'name', label: '名称', type: 'text' },
  { key: 'description', label: '描述', type: 'textarea' },
  { key: 'category', label: '分类', type: 'text', optional: true },
  { key: 'gold', label: '金币消耗', type: 'number', min: 0, step: 1, hint: '缺省 0' },
  {
    key: 'unlockLevel',
    label: '解锁等级',
    type: 'number',
    min: 1,
    step: 1,
    optional: true,
    hint: '队长达到该等级后解锁；必须为正整数',
  },
  {
    key: 'unlockFlag',
    label: '解锁旗帜',
    type: 'text',
    optional: true,
    hint: '需要该旗帜为 true；可从旗帜下拉提示中选择',
  },
  { key: 'unlockHint', label: '解锁提示', type: 'text', optional: true },
];

export const FIELDS: Record<TableKind, readonly FieldDef[]> = {
  items: ITEM_FIELDS,
  skills: SKILL_FIELDS,
  enemies: ENEMY_FIELDS,
  shops: SHOP_FIELDS,
  recipes: RECIPE_FIELDS,
};

/** 非顶层标量、在界面中单独编辑的字段 */
export const LIST_FIELDS: Record<TableKind, readonly string[]> = {
  items: ['stats', 'curesStatuses'],
  skills: ['inflicts'],
  enemies: ['stats', 'actions', 'drops', 'phases'],
  shops: ['items'],
  recipes: ['output', 'materials'],
};

export function isTableKind(value: string): value is TableKind {
  return (TABLE_KINDS as readonly string[]).includes(value);
}

export function isCsvTableKind(kind: TableKind): kind is CsvTableKind {
  return (CSV_TABLE_KINDS as readonly string[]).includes(kind);
}

function emptyStats(): Stats {
  return { maxHp: 0, maxMp: 0, attack: 0, defense: 0, magic: 0, spirit: 0, speed: 0, luck: 0 };
}

export function createEntry(kind: TableKind, id: string): TableEntry {
  if (kind === 'items') {
    const itemKind: ItemKind = 'consumable';
    return {
      id,
      name: '新物品',
      description: '',
      kind: itemKind,
      icon: id,
      price: 0,
      // 只有消耗品默认标记为可在战斗/场景使用，装备类保持缺省
      ...(itemKind === 'consumable' ? { usableInBattle: true, usableInField: true } : {}),
    } satisfies ItemDef;
  }
  if (kind === 'skills') {
    return {
      id,
      name: '新技能',
      description: '',
      mpCost: 0,
      cooldown: 0,
      target: 'enemy',
      kind: 'physical',
      element: 'physical',
      power: 1,
      icon: 'physical',
    } satisfies SkillDef;
  }
  if (kind === 'shops') {
    return {
      id,
      name: '新商店',
      restock: 'never',
      items: [],
    } satisfies ShopDef;
  }
  if (kind === 'recipes') {
    return {
      id,
      name: '新配方',
      description: '',
      output: { itemId: '', count: 1 },
      materials: [],
      gold: 0,
    } satisfies CraftingRecipeDef;
  }
  return {
    id,
    name: '新敌人',
    description: '',
    sprite: id,
    stats: emptyStats(),
    element: 'physical',
    exp: 0,
    gold: 0,
    actions: [],
    drops: [],
  } satisfies EnemyDef;
}

function asRecord(entry: TableEntry): Record<string, unknown> {
  return entry as unknown as Record<string, unknown>;
}

export function fieldValue(entry: TableEntry, key: string): unknown {
  return asRecord(entry)[key];
}

export function withFieldValue(entry: TableEntry, key: string, value: unknown): TableEntry {
  return { ...asRecord(entry), [key]: value } as unknown as TableEntry;
}

function normalizeStatusIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return [
    ...new Set(
      value
        .filter((entry): entry is string => typeof entry === 'string')
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
}

/**
 * 同步解毒兼容字段与解除状态列表：
 * - `curesStatuses` 含 `poison` 时 `curePoison` 必须为 true；
 * - 仅旧字段 `curePoison=true` 时补全 `poison` 到列表；
 * - 列表不含 `poison` 时移除 `curePoison`。
 */
export function syncItemCureStatuses(item: ItemDef): ItemDef {
  const next: ItemDef = { ...item };
  const statuses = normalizeStatusIds(next.curesStatuses);
  if (next.curePoison === true && !statuses.includes('poison')) {
    statuses.push('poison');
  }
  if (statuses.includes('poison')) {
    next.curePoison = true;
  } else {
    delete next.curePoison;
  }
  if (statuses.length > 0) {
    next.curesStatuses = statuses;
  } else {
    delete next.curesStatuses;
  }
  return next;
}

/** 在界面上勾选/取消单个解除状态，并同步解毒兼容字段 */
export function setItemCuredStatus(
  item: ItemDef,
  statusId: string,
  checked: boolean,
): ItemDef {
  const normalizedId = statusId.trim();
  if (!normalizedId) {
    return item;
  }
  const statuses = normalizeStatusIds(item.curesStatuses);
  if (item.curePoison === true && !statuses.includes('poison')) {
    statuses.push('poison');
  }
  const nextStatuses = checked
    ? [...new Set([...statuses, normalizedId])]
    : statuses.filter((id) => id !== normalizedId);
  const next: ItemDef = { ...item, curesStatuses: nextStatuses };
  if (nextStatuses.includes('poison')) {
    next.curePoison = true;
  } else {
    delete next.curePoison;
  }
  if (nextStatuses.length === 0) {
    delete next.curesStatuses;
  }
  return next;
}

/** 修改物品类型；离开消耗品时清理战斗/场景可用标志 */
export function setItemKind(item: ItemDef, kind: ItemKind): ItemDef {
  const next: ItemDef = { ...item, kind };
  if (kind !== 'consumable') {
    delete next.usableInBattle;
    delete next.usableInField;
  }
  return next;
}

function sanitizeOptionalNumbers(record: Record<string, unknown>, keys: readonly string[]): void {
  for (const key of keys) {
    if (!(key in record)) {
      continue;
    }
    const value = record[key];
    if (value === undefined) {
      delete record[key];
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      delete record[key];
    }
  }
}

function sanitizeItemStats(record: Record<string, unknown>): void {
  if (!('stats' in record)) {
    return;
  }
  const rawStats = record.stats;
  if (!rawStats || typeof rawStats !== 'object' || Array.isArray(rawStats)) {
    delete record.stats;
    return;
  }
  const stats = rawStats as Record<string, unknown>;
  for (const [statKey, value] of Object.entries(stats)) {
    if (
      !(STAT_KEYS as readonly string[]).includes(statKey) ||
      typeof value !== 'number' ||
      !Number.isFinite(value)
    ) {
      delete stats[statKey];
    }
  }
  if (Object.keys(stats).length === 0) {
    delete record.stats;
  }
}

function normalizeActionList(rawActions: unknown, filterEmpty: boolean): EnemyActionDef[] {
  if (!Array.isArray(rawActions)) {
    return [];
  }
  const actions: EnemyActionDef[] = [];
  for (const rawAction of rawActions) {
    if (!rawAction || typeof rawAction !== 'object') {
      continue;
    }
    const action = rawAction as Record<string, unknown>;
    const skillId = typeof action.skillId === 'string' ? action.skillId.trim() : '';
    if (filterEmpty && !skillId) {
      continue;
    }
    const weight =
      typeof action.weight === 'number' && Number.isFinite(action.weight)
        ? Math.max(0, action.weight)
        : 0;
    actions.push({ skillId, weight });
  }
  return actions;
}

function normalizeDropList(rawDrops: unknown): EnemyDef['drops'] {
  if (!Array.isArray(rawDrops)) {
    return [];
  }
  const drops: NonNullable<EnemyDef['drops']> = [];
  for (const rawDrop of rawDrops) {
    if (!rawDrop || typeof rawDrop !== 'object') {
      continue;
    }
    const drop = rawDrop as Record<string, unknown>;
    const itemId = typeof drop.itemId === 'string' ? drop.itemId.trim() : '';
    if (!itemId) {
      continue;
    }
    const chance =
      typeof drop.chance === 'number' && Number.isFinite(drop.chance)
        ? clamp01(drop.chance)
        : 0;
    drops.push({ itemId, chance });
  }
  return drops;
}

function normalizeEnemyPhase(rawPhase: unknown): EnemyPhaseDef | null {
  if (!rawPhase || typeof rawPhase !== 'object') {
    return null;
  }
  const source = rawPhase as Record<string, unknown>;
  const phase: EnemyPhaseDef = {
    id: typeof source.id === 'string' ? source.id.trim() : '',
  };
  if (typeof source.name === 'string') {
    phase.name = source.name.trim();
  }
  if (source.hpBelow !== undefined) {
    if (typeof source.hpBelow === 'number' && Number.isFinite(source.hpBelow)) {
      phase.hpBelow = clamp01(source.hpBelow);
    }
  }
  if (typeof source.message === 'string') {
    phase.message = source.message.trim();
  }
  if (Array.isArray(source.actions)) {
    phase.actions = normalizeActionList(source.actions, true);
  }
  if (typeof source.weakness === 'string') {
    phase.weakness = source.weakness as EnemyPhaseDef['weakness'];
  }
  if (typeof source.resist === 'string') {
    phase.resist = source.resist as EnemyPhaseDef['resist'];
  }
  return phase;
}

function phaseSortValue(phase: EnemyPhaseDef): number {
  if (phase.hpBelow === undefined) {
    return Number.POSITIVE_INFINITY;
  }
  return Number.isFinite(phase.hpBelow) ? phase.hpBelow : Number.NEGATIVE_INFINITY;
}

/**
 * 按 `hpBelow` 从高到低排列战术阶段（未设置阈值的阶段视为任意 HP，排在最前）。
 * 运行时取最后一个满足条件的阶段，因此低阈值阶段应排在后面以覆盖高阈值阶段。
 */
export function sortPhasesByHpBelowDesc(phases: EnemyPhaseDef[]): EnemyPhaseDef[] {
  return [...phases].sort((first, second) => {
    const firstValue = phaseSortValue(first);
    const secondValue = phaseSortValue(second);
    if (firstValue === secondValue) {
      return 0;
    }
    return secondValue - firstValue;
  });
}

/** 为敌人战术阶段生成不与现有阶段冲突的 ID */
export function nextPhaseId(phases: EnemyPhaseDef[]): string {
  const used = new Set(phases.map((phase) => phase.id.trim()));
  let index = phases.length + 1;
  let candidate = `phase_${index}`;
  while (used.has(candidate)) {
    index += 1;
    candidate = `phase_${index}`;
  }
  return candidate;
}

function normalizeShopEntry(id: string, raw: ShopDef): ShopDef {
  const record: Record<string, unknown> = { ...asRecord(raw as TableEntry) };
  record.id = id.trim();
  record.name = typeof record.name === 'string' ? record.name.trim() : '';
  // 保留非法 restock 值，交给校验统一报告；缺省表示 never
  if (record.restock === undefined) {
    delete record.restock;
  }
  for (const key of ['buyMultiplier', 'sellMultiplier'] as const) {
    if (!(key in record)) {
      continue;
    }
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      record[key] = value;
    } else {
      delete record[key];
    }
  }
  for (const key of ['stockGroup', 'currencyItemId', 'hours'] as const) {
    if (!(key in record)) {
      continue;
    }
    const value = record[key];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) {
        record[key] = trimmed;
      } else {
        delete record[key];
      }
    } else {
      delete record[key];
    }
  }
  const rawItems = Array.isArray(record.items) ? record.items : [];
  const legacyItemIds = Array.isArray(record.itemIds) ? record.itemIds : [];
  const sourceItems: unknown[] =
    rawItems.length > 0 ? rawItems : legacyItemIds.map((itemId) => ({ itemId }));
  const items: ShopEntry[] = [];
  for (const rawItem of sourceItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      continue;
    }
    const itemSource = rawItem as Record<string, unknown>;
    const entry: ShopEntry = {
      itemId: typeof itemSource.itemId === 'string' ? itemSource.itemId.trim() : '',
    };
    if (
      typeof itemSource.price === 'number' &&
      Number.isFinite(itemSource.price)
    ) {
      entry.price = itemSource.price;
    }
    if (
      typeof itemSource.stock === 'number' &&
      Number.isFinite(itemSource.stock)
    ) {
      entry.stock = itemSource.stock;
    }
    items.push(entry);
  }
  // 旧版 itemIds 在读取/保存时统一纳入 items，规范化后移除旧字段
  record.items = items;
  delete record.itemIds;
  return record as unknown as ShopDef;
}

function normalizeRecipeEntry(id: string, raw: CraftingRecipeDef): CraftingRecipeDef {
  const record: Record<string, unknown> = { ...asRecord(raw as TableEntry) };
  record.id = id.trim();
  record.name = typeof record.name === 'string' ? record.name.trim() : '';
  record.description = typeof record.description === 'string' ? record.description.trim() : '';
  for (const key of ['category', 'unlockFlag', 'unlockHint'] as const) {
    if (!(key in record)) {
      continue;
    }
    const value = record[key];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) {
        record[key] = trimmed;
      } else {
        delete record[key];
      }
    } else {
      delete record[key];
    }
  }
  const rawOutput =
    record.output && typeof record.output === 'object' && !Array.isArray(record.output)
      ? (record.output as Record<string, unknown>)
      : {};
  record.output = {
    itemId: typeof rawOutput.itemId === 'string' ? rawOutput.itemId.trim() : '',
    count:
      typeof rawOutput.count === 'number' && Number.isFinite(rawOutput.count)
        ? rawOutput.count
        : 0,
  };
  const rawMaterials = Array.isArray(record.materials) ? record.materials : [];
  const materials: { itemId: string; count: number }[] = [];
  for (const rawMaterial of rawMaterials) {
    if (!rawMaterial || typeof rawMaterial !== 'object' || Array.isArray(rawMaterial)) {
      continue;
    }
    const material = rawMaterial as Record<string, unknown>;
    materials.push({
      itemId: typeof material.itemId === 'string' ? material.itemId.trim() : '',
      count:
        typeof material.count === 'number' && Number.isFinite(material.count)
          ? material.count
          : 0,
    });
  }
  record.materials = materials;
  for (const key of ['gold', 'unlockLevel'] as const) {
    if (!(key in record)) {
      continue;
    }
    const value = record[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      delete record[key];
    }
  }
  return record as unknown as CraftingRecipeDef;
}

export function normalizeEntries(
  kind: TableKind,
  entries: Record<string, TableEntry>,
): Record<string, TableEntry> {
  const result: Record<string, TableEntry> = {};
  for (const [id, raw] of Object.entries(entries ?? {})) {
    const key = id.trim();
    if (!key) {
      continue;
    }
    result[key] = normalizeEntry(kind, key, raw);
  }
  return result;
}

export function normalizeEntry(kind: TableKind, id: string, raw: TableEntry): TableEntry {
  const source = asRecord(raw);
  if (kind === 'items') {
    const item = { ...source, id: id.trim() } as unknown as ItemDef;
    item.name = (item.name ?? '').trim();
    item.description = (item.description ?? '').trim();
    item.icon = (item.icon ?? '').trim();
    item.price = Number.isFinite(item.price) ? Math.max(0, Math.round(item.price)) : 0;
    if (!item.kind) {
      item.kind = 'consumable';
    }
    let normalized = setItemKind(item, item.kind);
    normalized = syncItemCureStatuses(normalized);
    const normalizedRecord = asRecord(normalized);
    sanitizeOptionalNumbers(normalizedRecord, ['healHp', 'healMp', 'damage', 'reviveRatio']);
    sanitizeItemStats(normalizedRecord);
    return normalizedRecord as unknown as ItemDef;
  }
  if (kind === 'skills') {
    const skill = { ...source, id: id.trim() } as unknown as SkillDef;
    skill.name = (skill.name ?? '').trim();
    skill.description = (skill.description ?? '').trim();
    skill.icon = (skill.icon ?? '').trim();
    skill.mpCost = Number.isFinite(skill.mpCost) ? Math.max(0, Math.round(skill.mpCost)) : 0;
    skill.power = Number.isFinite(skill.power) ? Math.max(0, skill.power) : 0;
    const skillRecord = asRecord(skill);
    if ('cooldown' in skillRecord) {
      const cooldown = skillRecord.cooldown;
      if (typeof cooldown === 'number' && Number.isFinite(cooldown)) {
        skillRecord.cooldown = Math.max(0, Math.round(cooldown));
      } else {
        delete skillRecord.cooldown;
      }
    }
    sanitizeOptionalNumbers(skillRecord, ['accuracy', 'critBonus', 'poisonChance']);
    if (skill.inflicts !== undefined) {
      if (!Array.isArray(skill.inflicts)) {
        delete skillRecord.inflicts;
      } else {
        const inflicts: StatusApplicationDef[] = [];
        for (const rawInflict of skill.inflicts) {
          if (!rawInflict || typeof rawInflict !== 'object') {
            continue;
          }
          const inflict = rawInflict as unknown as Record<string, unknown>;
          const statusId = typeof inflict.statusId === 'string' ? inflict.statusId.trim() : '';
          if (!statusId) {
            continue;
          }
          const chance =
            typeof inflict.chance === 'number' && Number.isFinite(inflict.chance)
              ? clamp01(inflict.chance)
              : undefined;
          const duration =
            typeof inflict.duration === 'number' && Number.isFinite(inflict.duration)
              ? Math.max(1, Math.round(inflict.duration))
              : undefined;
          inflicts.push({
            statusId,
            ...(chance !== undefined ? { chance } : {}),
            ...(duration !== undefined ? { duration } : {}),
          });
        }
        if (inflicts.length > 0) {
          skill.inflicts = inflicts;
        } else {
          delete skillRecord.inflicts;
        }
      }
    }
    return skill;
  }
  if (kind === 'shops') {
    return normalizeShopEntry(id, raw as ShopDef);
  }
  if (kind === 'recipes') {
    return normalizeRecipeEntry(id, raw as CraftingRecipeDef);
  }
  const enemy = { ...source, id: id.trim() } as unknown as EnemyDef;
  enemy.name = (enemy.name ?? '').trim();
  enemy.description = (enemy.description ?? '').trim();
  enemy.sprite = (enemy.sprite ?? '').trim();
  const rawStats = (typeof source.stats === 'object' && source.stats !== null
    ? source.stats
    : {}) as Partial<Stats>;
  enemy.stats = {
    ...emptyStats(),
    ...Object.fromEntries(
      STAT_KEYS.map((statKey) => [
        statKey,
        Number.isFinite(rawStats[statKey]) ? Math.max(0, Number(rawStats[statKey])) : 0,
      ]),
    ),
  } as Stats;
  enemy.exp = Number.isFinite(enemy.exp) ? Math.max(0, Math.round(enemy.exp)) : 0;
  enemy.gold = Number.isFinite(enemy.gold) ? Math.max(0, Math.round(enemy.gold)) : 0;
  enemy.actions = normalizeActionList(enemy.actions, true);
  enemy.drops = normalizeDropList(enemy.drops);
  const enemyRecord = asRecord(enemy);
  if (enemy.phases !== undefined) {
    if (!Array.isArray(enemy.phases)) {
      delete enemyRecord.phases;
    } else {
      const phases = enemy.phases
        .map(normalizeEnemyPhase)
        .filter((phase): phase is EnemyPhaseDef => phase !== null);
      if (phases.length > 0) {
        enemy.phases = sortPhasesByHpBelowDesc(phases);
      } else {
        delete enemyRecord.phases;
      }
    }
  }
  return enemy;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function referenceIds(options: ReferenceOption[]): Set<string> {
  return new Set(options.map((option) => option.id));
}

function addTableReferenceIds(
  options: ReferenceOption[],
  entries: Record<string, TableEntry> | undefined,
): ReferenceOption[] {
  if (!entries) {
    return options;
  }
  const byId = new Map(options.map((option) => [option.id, option]));
  for (const [id, entry] of Object.entries(entries)) {
    const key = id.trim();
    if (!key || byId.has(key)) {
      continue;
    }
    byId.set(key, { id: key, name: entry?.name?.trim() || key });
  }
  return [...byId.values()];
}

/** 将当前表（含未保存的新条目）并入引用选项，用于校验新物品/新技能引用 */
export function mergeReferencesWithTables(
  references: DataReferences,
  tables?: Partial<DataTables>,
): DataReferences {
  if (!tables) {
    return references;
  }
  return {
    items: addTableReferenceIds(
      references.items,
      tables.items as Record<string, TableEntry> | undefined,
    ),
    skills: addTableReferenceIds(
      references.skills,
      tables.skills as Record<string, TableEntry> | undefined,
    ),
    enemies: addTableReferenceIds(
      references.enemies,
      tables.enemies as Record<string, TableEntry> | undefined,
    ),
    statuses: references.statuses,
    flags: references.flags,
  };
}

export function validateEntries(
  kind: TableKind,
  entries: Record<string, TableEntry>,
  references: DataReferences,
  resources?: DataResources,
  tables?: Partial<DataTables>,
): string[] {
  const issues: string[] = [];
  const effectiveReferences = mergeReferencesWithTables(references, tables);
  const itemIds = referenceIds(effectiveReferences.items);
  const skillIds = referenceIds(effectiveReferences.skills);
  const statusIds = referenceIds(effectiveReferences.statuses);
  const icons = resources ? new Set(resources.icons) : null;
  const sprites = resources ? new Set(resources.enemySprites) : null;

  for (const [key, entry] of Object.entries(entries ?? {})) {
    const label = `${TABLE_LABELS[kind]}「${key || '未命名'}」`;
    if (!key.trim()) {
      issues.push(`${TABLE_LABELS[kind]}存在空 ID`);
      continue;
    }
    if (entry.id !== key) {
      issues.push(`${label} 的 id 与数据键不一致（${entry.id}）`);
    }
    if (!entry.name?.trim()) {
      issues.push(`${label} 缺少名称`);
    }

    if (kind === 'items') {
      const item = entry as ItemDef;
      if (!(ITEM_KINDS as readonly string[]).includes(item.kind)) {
        issues.push(`${label} 的物品类型无效：${item.kind}`);
      }
      if (!item.icon?.trim()) {
        issues.push(`${label} 缺少图标资源名`);
      } else if (icons && !icons.has(item.icon.trim())) {
        issues.push(`${label} 的图标资源不存在：${item.icon}`);
      }
      if (!Number.isFinite(item.price) || item.price < 0) {
        issues.push(`${label} 的价格必须为非负数`);
      }
      for (const [fieldKey, fieldLabel] of [
        ['healHp', '回复 HP'],
        ['healMp', '回复 MP'],
        ['damage', '道具伤害'],
      ] as const) {
        const value = item[fieldKey];
        if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
          issues.push(`${label} 的${fieldLabel}必须为非负数`);
        }
      }
      if (
        item.reviveRatio !== undefined &&
        (!Number.isFinite(item.reviveRatio) || item.reviveRatio < 0 || item.reviveRatio > 1)
      ) {
        issues.push(`${label} 的复活比例必须在 0–1 之间`);
      }
      if (
        item.damageElement !== undefined &&
        !(ELEMENTS as readonly string[]).includes(item.damageElement)
      ) {
        issues.push(`${label} 的伤害属性无效：${item.damageElement}`);
      }
      if (item.curesStatuses !== undefined && !Array.isArray(item.curesStatuses)) {
        issues.push(`${label} 的解除状态必须是数组`);
      } else {
        for (const statusId of item.curesStatuses ?? []) {
          if (!statusIds.has(statusId)) {
            issues.push(`${label} 解除了不存在的状态：${statusId}`);
          }
        }
      }
      for (const [statKey, value] of Object.entries(item.stats ?? {})) {
        if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
          issues.push(`${label} 的属性加成 ${statKey} 必须为非负数`);
        }
      }
    }

    if (kind === 'skills') {
      const skill = entry as SkillDef;
      if (!(SKILL_KINDS as readonly string[]).includes(skill.kind)) {
        issues.push(`${label} 的技能类型无效：${skill.kind}`);
      }
      if (!(SKILL_TARGETS as readonly string[]).includes(skill.target)) {
        issues.push(`${label} 的技能目标无效：${skill.target}`);
      }
      if (!(ELEMENTS as readonly string[]).includes(skill.element)) {
        issues.push(`${label} 的属性无效：${skill.element}`);
      }
      if (!skill.icon?.trim()) {
        issues.push(`${label} 缺少图标资源名`);
      } else if (icons && !icons.has(skill.icon.trim())) {
        issues.push(`${label} 的图标资源不存在：${skill.icon}`);
      }
      if (!Number.isFinite(skill.mpCost) || skill.mpCost < 0) {
        issues.push(`${label} 的 MP 消耗必须为非负数`);
      }
      if (
        skill.cooldown !== undefined &&
        (!Number.isFinite(skill.cooldown) ||
          !Number.isInteger(skill.cooldown) ||
          skill.cooldown < 0)
      ) {
        issues.push(`${label} 的冷却回合必须为非负整数`);
      }
      if (!Number.isFinite(skill.power) || skill.power < 0) {
        issues.push(`${label} 的倍率必须为非负数`);
      }
      for (const rateKey of ['accuracy', 'critBonus', 'poisonChance'] as const) {
        const rate = skill[rateKey];
        if (rate !== undefined && (!Number.isFinite(rate) || rate < 0 || rate > 1)) {
          issues.push(`${label} 的 ${rateKey} 必须在 0–1 之间`);
        }
      }
      for (const inflict of skill.inflicts ?? []) {
        if (!statusIds.has(inflict.statusId)) {
          issues.push(`${label} 附加了不存在的状态：${inflict.statusId}`);
        }
        if (
          inflict.chance !== undefined &&
          (!Number.isFinite(inflict.chance) || inflict.chance < 0 || inflict.chance > 1)
        ) {
          issues.push(`${label} 的状态概率必须在 0–1 之间`);
        }
        if (
          inflict.duration !== undefined &&
          (!Number.isFinite(inflict.duration) ||
            !Number.isInteger(inflict.duration) ||
            inflict.duration < 1)
        ) {
          issues.push(`${label} 的状态持续回合必须为正整数`);
        }
      }
    }

    if (kind === 'enemies') {
      const enemy = entry as EnemyDef;
      if (!(ELEMENTS as readonly string[]).includes(enemy.element)) {
        issues.push(`${label} 的属性无效：${enemy.element}`);
      }
      for (const elementKey of ['weakness', 'resist'] as const) {
        const element = enemy[elementKey];
        if (element !== undefined && !(ELEMENTS as readonly string[]).includes(element)) {
          issues.push(`${label} 的 ${elementKey} 属性无效：${element}`);
        }
      }
      if (!enemy.sprite?.trim()) {
        issues.push(`${label} 缺少贴图资源名`);
      } else if (sprites && !sprites.has(enemy.sprite.trim())) {
        issues.push(`${label} 的贴图资源不存在：${enemy.sprite}`);
      }
      for (const statKey of STAT_KEYS) {
        const value = enemy.stats?.[statKey];
        if (!Number.isFinite(value) || value < 0) {
          issues.push(`${label} 的属性 ${statKey} 必须为非负数`);
        }
      }
      if (!Number.isFinite(enemy.exp) || enemy.exp < 0) {
        issues.push(`${label} 的经验必须为非负数`);
      }
      if (!Number.isFinite(enemy.gold) || enemy.gold < 0) {
        issues.push(`${label} 的金币必须为非负数`);
      }
      for (const action of enemy.actions ?? []) {
        if (!skillIds.has(action.skillId)) {
          issues.push(`${label} 引用了不存在的技能：${action.skillId}`);
        }
        if (!Number.isFinite(action.weight) || action.weight <= 0) {
          issues.push(`${label} 的技能权重必须大于 0`);
        }
      }
      for (const drop of enemy.drops ?? []) {
        if (!itemIds.has(drop.itemId)) {
          issues.push(`${label} 掉落了不存在的物品：${drop.itemId}`);
        }
        if (!Number.isFinite(drop.chance) || drop.chance < 0 || drop.chance > 1) {
          issues.push(`${label} 的掉落概率必须在 0–1 之间`);
        }
      }
      if (enemy.phases !== undefined && !Array.isArray(enemy.phases)) {
        issues.push(`${label} 的战术阶段必须是数组`);
      }
      const phaseIds = new Set<string>();
      (Array.isArray(enemy.phases) ? enemy.phases : []).forEach((rawPhase, phaseIndex) => {
        const phaseLabel = `${label} 的第 ${phaseIndex + 1} 个阶段`;
        if (!rawPhase || typeof rawPhase !== 'object') {
          issues.push(`${phaseLabel} 配置无效`);
          return;
        }
        const phaseId = typeof rawPhase.id === 'string' ? rawPhase.id.trim() : '';
        if (!phaseId) {
          issues.push(`${phaseLabel} 缺少阶段 ID`);
        } else if (phaseIds.has(phaseId)) {
          issues.push(`${label} 的阶段 ID 重复：${phaseId}`);
        } else {
          phaseIds.add(phaseId);
        }
        const display = phaseId ? `${label} 的阶段「${phaseId}」` : phaseLabel;
        if (
          rawPhase.hpBelow !== undefined &&
          (!Number.isFinite(rawPhase.hpBelow) || rawPhase.hpBelow < 0 || rawPhase.hpBelow > 1)
        ) {
          issues.push(`${display} HP 阈值必须在 0–1 之间`);
        }
        for (const elementKey of ['weakness', 'resist'] as const) {
          const element = rawPhase[elementKey];
          if (element !== undefined && !(ELEMENTS as readonly string[]).includes(element)) {
            issues.push(`${display} 的 ${elementKey} 属性无效：${element}`);
          }
        }
        if (rawPhase.actions !== undefined && !Array.isArray(rawPhase.actions)) {
          issues.push(`${display} 的技能列表必须是数组`);
        }
        for (const action of Array.isArray(rawPhase.actions) ? rawPhase.actions : []) {
          if (!skillIds.has(action.skillId)) {
            issues.push(`${display} 引用了不存在的技能：${action.skillId}`);
          }
          if (!Number.isFinite(action.weight) || action.weight <= 0) {
            issues.push(`${display} 的技能权重必须大于 0`);
          }
        }
      });
    }

    if (kind === 'shops') {
      const rawShop = entry as unknown as Record<string, unknown>;
      if (
        rawShop.restock !== undefined &&
        rawShop.restock !== 'never' &&
        rawShop.restock !== 'daily'
      ) {
        issues.push(
          `${label} 的补货周期无效：${String(rawShop.restock)}（仅支持 never / daily）`,
        );
      }
      for (const [fieldKey, fieldLabel] of [
        ['buyMultiplier', '购买价格倍率'],
        ['sellMultiplier', '出售价格倍率'],
      ] as const) {
        const value = rawShop[fieldKey];
        if (
          value !== undefined &&
          (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
        ) {
          issues.push(`${label} 的${fieldLabel}必须大于 0`);
        }
      }
      if (rawShop.stockGroup !== undefined && typeof rawShop.stockGroup !== 'string') {
        issues.push(`${label} 的共享库存组必须是字符串`);
      }
      if (rawShop.hours !== undefined) {
        if (typeof rawShop.hours !== 'string') {
          issues.push(`${label} 的营业时间必须是字符串`);
        } else if (!isValidActiveHours(rawShop.hours)) {
          issues.push(`${label} 的营业时间格式无效：${rawShop.hours}（示例 08:00-20:00）`);
        }
      }
      if (rawShop.currencyItemId !== undefined) {
        if (typeof rawShop.currencyItemId !== 'string') {
          issues.push(`${label} 的特殊货币物品必须是字符串`);
        } else {
          const currencyId = rawShop.currencyItemId.trim();
          if (currencyId && !itemIds.has(currencyId)) {
            issues.push(`${label} 的货币物品不存在：${currencyId}`);
          }
        }
      }
      if (rawShop.items !== undefined && !Array.isArray(rawShop.items)) {
        issues.push(`${label} 的商品列表必须是数组`);
      }
      if (rawShop.itemIds !== undefined && !Array.isArray(rawShop.itemIds)) {
        issues.push(`${label} 的旧版商品列表 itemIds 必须是数组`);
      }
      const rawItems = Array.isArray(rawShop.items) ? rawShop.items : [];
      const legacyItemIds = Array.isArray(rawShop.itemIds) ? rawShop.itemIds : [];
      const effectiveItems: unknown[] =
        rawItems.length > 0 ? rawItems : legacyItemIds.map((itemId) => ({ itemId }));
      const seenItemIds = new Set<string>();
      effectiveItems.forEach((rawItem, index) => {
        const itemLabel = `${label} 的第 ${index + 1} 个商品`;
        if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
          issues.push(`${itemLabel}配置无效`);
          return;
        }
        const itemRecord = rawItem as Record<string, unknown>;
        const itemId = typeof itemRecord.itemId === 'string' ? itemRecord.itemId.trim() : '';
        if (!itemId) {
          issues.push(`${itemLabel}缺少物品 ID`);
        } else {
          if (!itemIds.has(itemId)) {
            issues.push(`${label} 的商品不存在：${itemId}`);
          }
          if (seenItemIds.has(itemId)) {
            issues.push(`${label} 的商品重复：${itemId}`);
          }
          seenItemIds.add(itemId);
        }
        if (
          itemRecord.price !== undefined &&
          (typeof itemRecord.price !== 'number' ||
            !Number.isFinite(itemRecord.price) ||
            itemRecord.price <= 0)
        ) {
          issues.push(`${label} 的商品价格必须大于 0：${itemId || `#${index + 1}`}`);
        }
        if (
          itemRecord.stock !== undefined &&
          (typeof itemRecord.stock !== 'number' ||
            !Number.isFinite(itemRecord.stock) ||
            !Number.isInteger(itemRecord.stock) ||
            itemRecord.stock < 0)
        ) {
          issues.push(
            `${label} 的商品库存必须是非负整数：${itemId || `#${index + 1}`}`,
          );
        }
      });
    }

    if (kind === 'recipes') {
      const rawRecipe = entry as unknown as Record<string, unknown>;
      for (const [fieldKey, fieldLabel] of [
        ['description', '描述'],
        ['category', '分类'],
        ['unlockFlag', '解锁旗帜'],
        ['unlockHint', '解锁提示'],
      ] as const) {
        if (rawRecipe[fieldKey] !== undefined && typeof rawRecipe[fieldKey] !== 'string') {
          issues.push(`${label} 的${fieldLabel}必须是字符串`);
        }
      }
      const rawOutput = rawRecipe.output;
      if (!rawOutput || typeof rawOutput !== 'object' || Array.isArray(rawOutput)) {
        issues.push(`${label} 缺少产物配置`);
      } else {
        const output = rawOutput as Record<string, unknown>;
        const outputItemId = typeof output.itemId === 'string' ? output.itemId.trim() : '';
        if (!outputItemId) {
          issues.push(`${label} 缺少产物物品`);
        } else if (!itemIds.has(outputItemId)) {
          issues.push(`${label} 的产物不存在：${outputItemId}`);
        }
        if (
          typeof output.count !== 'number' ||
          !Number.isFinite(output.count) ||
          output.count <= 0
        ) {
          issues.push(`${label} 的产物数量必须大于 0`);
        }
      }
      if (
        rawRecipe.gold !== undefined &&
        (typeof rawRecipe.gold !== 'number' ||
          !Number.isFinite(rawRecipe.gold) ||
          rawRecipe.gold < 0)
      ) {
        issues.push(`${label} 的配方金币消耗必须为非负数`);
      }
      if (
        rawRecipe.unlockLevel !== undefined &&
        (typeof rawRecipe.unlockLevel !== 'number' ||
          !Number.isFinite(rawRecipe.unlockLevel) ||
          !Number.isInteger(rawRecipe.unlockLevel) ||
          rawRecipe.unlockLevel < 1)
      ) {
        issues.push(`${label} 的解锁等级必须为正整数`);
      }
      if (rawRecipe.materials !== undefined && !Array.isArray(rawRecipe.materials)) {
        issues.push(`${label} 的材料列表必须是数组`);
      } else if (rawRecipe.materials === undefined) {
        issues.push(`${label} 缺少材料列表`);
      } else {
        rawRecipe.materials.forEach((rawMaterial, index) => {
          const materialLabel = `${label} 的第 ${index + 1} 个材料`;
          if (!rawMaterial || typeof rawMaterial !== 'object' || Array.isArray(rawMaterial)) {
            issues.push(`${materialLabel}配置无效`);
            return;
          }
          const material = rawMaterial as Record<string, unknown>;
          const materialId =
            typeof material.itemId === 'string' ? material.itemId.trim() : '';
          if (!materialId) {
            issues.push(`${materialLabel}缺少物品 ID`);
          } else if (!itemIds.has(materialId)) {
            issues.push(`${label} 的材料不存在：${materialId}`);
          }
          if (
            typeof material.count !== 'number' ||
            !Number.isFinite(material.count) ||
            material.count <= 0
          ) {
            issues.push(`${materialLabel}数量必须大于 0`);
          }
        });
      }
    }
  }
  return issues;
}

function referenceOptionsFromEntries(
  entries: Record<string, TableEntry> | undefined,
): ReferenceOption[] | undefined {
  if (!entries) {
    return undefined;
  }
  const options: ReferenceOption[] = [];
  for (const [id, entry] of Object.entries(entries)) {
    const key = id.trim();
    if (!key) {
      continue;
    }
    options.push({ id: key, name: entry?.name?.trim() || key });
  }
  return options;
}

export function validateTables(
  tables: DataTables,
  references: DataReferences,
  resources?: DataResources,
  currentTables?: Partial<DataTables>,
): string[] {
  const scopedTables = currentTables ?? tables;
  const scopedReferences: DataReferences = {
    items:
      referenceOptionsFromEntries(scopedTables.items as Record<string, TableEntry> | undefined) ??
      references.items,
    skills:
      referenceOptionsFromEntries(scopedTables.skills as Record<string, TableEntry> | undefined) ??
      references.skills,
    enemies:
      referenceOptionsFromEntries(scopedTables.enemies as Record<string, TableEntry> | undefined) ??
      references.enemies,
    statuses: references.statuses,
    flags: references.flags,
  };
  return TABLE_KINDS.flatMap((kind) => {
    const entries = (tables[kind] ?? {}) as unknown as Record<string, TableEntry>;
    return validateEntries(kind, entries, scopedReferences, resources, scopedTables);
  });
}

/* ------------------------------------------------------------------ */
/* CSV 导入 / 导出                                                      */
/* ------------------------------------------------------------------ */

export function csvColumns(kind: CsvTableKind): string[] {
  const columns = FIELDS[kind].map((field) => field.key);
  if (kind !== 'skills') {
    columns.push(...STAT_KEYS.map((statKey) => `stats.${statKey}`));
  }
  if (kind === 'items') {
    columns.push('curesStatuses');
  }
  if (kind === 'skills') {
    columns.push('inflicts');
  }
  if (kind === 'enemies') {
    columns.push('actions', 'drops', 'phases');
  }
  return columns;
}

function cellValue(entry: TableEntry, column: string): string {
  const record = asRecord(entry);
  if (column.startsWith('stats.')) {
    const statKey = column.slice('stats.'.length) as StatKey;
    const stats = (record.stats ?? {}) as Partial<Stats>;
    const value = stats[statKey];
    return value === undefined ? '' : String(value);
  }
  const value = record[column];
  if (value === undefined || value === null) {
    return '';
  }
  if (Array.isArray(value) || typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

function escapeCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function toCsv(kind: CsvTableKind, entries: Record<string, TableEntry>): string {
  const columns = csvColumns(kind);
  const lines = [columns.join(',')];
  for (const entry of Object.values(entries)) {
    lines.push(columns.map((column) => escapeCell(cellValue(entry, column))).join(','));
  }
  return lines.join('\r\n');
}

/** 支持引号、逗号、CRLF 与双引号转义的最小 CSV 解析器 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

function parseBooleanCell(value: string): boolean | undefined {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === '是' || normalized === 'yes') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === '否' || normalized === 'no') {
    return false;
  }
  return undefined;
}

const REQUIRED_CSV_FIELDS: Record<CsvTableKind, readonly string[]> = {
  items: ['name', 'kind', 'icon'],
  skills: ['name', 'kind', 'target', 'element', 'icon'],
  enemies: ['name', 'sprite', 'element'],
};

export function fromCsv(
  kind: CsvTableKind,
  text: string,
): { entries: Record<string, TableEntry>; issues: string[] } {
  const rows = parseCsv(text);
  const issues: string[] = [];
  if (rows.length === 0) {
    return { entries: {}, issues: ['CSV 为空'] };
  }
  let headerIndex = -1;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    if (row.every((value) => value.trim() === '')) {
      issues.push(`第 ${index + 1} 行为空行，已跳过`);
      continue;
    }
    headerIndex = index;
    break;
  }
  if (headerIndex < 0) {
    return { entries: {}, issues: ['CSV 为空'] };
  }
  const header = (rows[headerIndex] ?? []).map((column) => column.trim());
  const idIndex = header.indexOf('id');
  if (idIndex < 0) {
    return { entries: {}, issues: [...issues, 'CSV 缺少 id 列'] };
  }
  const entries: Record<string, TableEntry> = {};

  for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] ?? [];
    const lineNumber = rowIndex + 1;
    if (row.every((value) => value.trim() === '')) {
      issues.push(`第 ${lineNumber} 行为空行，已跳过`);
      continue;
    }
    const id = (row[idIndex] ?? '').trim();
    if (!id) {
      issues.push(`第 ${lineNumber} 行缺少 id，已跳过`);
      continue;
    }
    if (entries[id]) {
      issues.push(`第 ${lineNumber} 行 id 重复：${id}，已跳过`);
      continue;
    }
    // 从空对象按 CSV 显式单元格构造，避免默认值覆盖空名、空图标或缺省语义
    let entry = { id } as unknown as TableEntry;
    let stats: Partial<Stats> | undefined;

    header.forEach((column, columnIndex) => {
      if (column === '' || column === 'id') {
        return;
      }
      const raw = row[columnIndex] ?? '';
      const value = raw.trim();
      const field = FIELDS[kind].find((candidate) => candidate.key === column);
      if (field) {
        if (value === '') {
          return;
        }
        if (field.type === 'boolean') {
          const parsed = parseBooleanCell(value);
          if (parsed === undefined) {
            issues.push(`第 ${lineNumber} 行的 ${column} 布尔值无法解析：${value}，已忽略`);
            return;
          }
          entry = withFieldValue(entry, column, parsed);
          return;
        }
        if (field.type === 'number') {
          const number = Number(value);
          if (!Number.isFinite(number)) {
            issues.push(`第 ${lineNumber} 行的 ${column} 不是合法数字：${value}，已忽略`);
            return;
          }
          entry = withFieldValue(entry, column, number);
          return;
        }
        entry = withFieldValue(entry, column, value);
        return;
      }
      if (column.startsWith('stats.')) {
        const statKey = column.slice('stats.'.length) as StatKey;
        if (!STAT_KEYS.includes(statKey) || value === '') {
          return;
        }
        const number = Number(value);
        if (!Number.isFinite(number)) {
          issues.push(`第 ${lineNumber} 行的 ${column} 不是合法数字：${value}，已忽略`);
          return;
        }
        stats = { ...(stats ?? {}), [statKey]: number };
        return;
      }
      if (column === 'curesStatuses') {
        if (value === '') {
          return;
        }
        if (value.startsWith('[') || value.startsWith('{')) {
          try {
            const parsed: unknown = JSON.parse(value);
            if (Array.isArray(parsed)) {
              entry = withFieldValue(entry, column, parsed.map(String));
            } else {
              issues.push(`第 ${lineNumber} 行的 curesStatuses 必须是字符串数组，已忽略`);
            }
          } catch {
            issues.push(`第 ${lineNumber} 行的 curesStatuses 不是合法 JSON，已忽略`);
          }
        } else {
          entry = withFieldValue(
            entry,
            column,
            value
              .split(/[，,]/)
              .map((part) => part.trim())
              .filter(Boolean),
          );
        }
        return;
      }
      if (
        column === 'inflicts' ||
        column === 'actions' ||
        column === 'drops' ||
        column === 'phases'
      ) {
        if (value === '') {
          return;
        }
        try {
          const parsed: unknown = JSON.parse(value);
          if (Array.isArray(parsed)) {
            entry = withFieldValue(entry, column, parsed);
          } else {
            issues.push(`第 ${lineNumber} 行的 ${column} 必须是 JSON 数组，已忽略`);
          }
        } catch {
          issues.push(`第 ${lineNumber} 行的 ${column} 不是合法 JSON，已忽略`);
        }
      }
    });

    if (stats && Object.keys(stats).length > 0) {
      entry = withFieldValue(entry, 'stats', stats);
    }
    const record = asRecord(entry);
    for (const fieldKey of REQUIRED_CSV_FIELDS[kind]) {
      const value = record[fieldKey];
      if (value === undefined || (typeof value === 'string' && value.trim() === '')) {
        issues.push(`第 ${lineNumber} 行缺少必需字段：${fieldKey}`);
      }
    }
    entries[id] = normalizeEntry(kind, id, entry);
  }

  return { entries, issues };
}
