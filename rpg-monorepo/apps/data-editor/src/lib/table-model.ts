import type { EnemyDef, ItemDef, SkillDef, StatKey, Stats } from '@sylvie/types';

export type TableKind = 'items' | 'skills' | 'enemies';

export interface DataTables {
  items: Record<string, ItemDef>;
  skills: Record<string, SkillDef>;
  enemies: Record<string, EnemyDef>;
}

export type TableEntry = ItemDef | SkillDef | EnemyDef;

export interface ReferenceOption {
  id: string;
  name: string;
}

export interface DataReferences {
  items: ReferenceOption[];
  skills: ReferenceOption[];
  enemies: ReferenceOption[];
  statuses: ReferenceOption[];
}

export interface DataResources {
  icons: string[];
  enemySprites: string[];
}

export const TABLE_KINDS: readonly TableKind[] = ['items', 'skills', 'enemies'];

export const TABLE_LABELS: Record<TableKind, string> = {
  items: '物品',
  skills: '技能',
  enemies: '敌人',
};

export const TABLE_FILES: Record<TableKind, string> = {
  items: 'items.json',
  skills: 'skills.json',
  enemies: 'enemies.json',
};

export const ELEMENTS = ['physical', 'fire', 'ice', 'thunder', 'holy', 'dark'] as const;
export const ITEM_KINDS = ['consumable', 'weapon', 'armor', 'accessory', 'key', 'material'] as const;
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
  { key: 'curePoison', label: '解除中毒', type: 'boolean', hint: '兼容字段，等价于解除 poison' },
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

export const FIELDS: Record<TableKind, readonly FieldDef[]> = {
  items: ITEM_FIELDS,
  skills: SKILL_FIELDS,
  enemies: ENEMY_FIELDS,
};

/** 非顶层标量、在界面中单独编辑的字段 */
export const LIST_FIELDS: Record<TableKind, readonly string[]> = {
  items: ['stats', 'curesStatuses'],
  skills: ['inflicts'],
  enemies: ['stats', 'actions', 'drops'],
};

export function isTableKind(value: string): value is TableKind {
  return (TABLE_KINDS as readonly string[]).includes(value);
}

function emptyStats(): Stats {
  return { maxHp: 0, maxMp: 0, attack: 0, defense: 0, magic: 0, spirit: 0, speed: 0, luck: 0 };
}

export function createEntry(kind: TableKind, id: string): TableEntry {
  if (kind === 'items') {
    return {
      id,
      name: '新物品',
      description: '',
      kind: 'consumable',
      icon: id,
      price: 0,
      usableInBattle: true,
      usableInField: true,
    } satisfies ItemDef;
  }
  if (kind === 'skills') {
    return {
      id,
      name: '新技能',
      description: '',
      mpCost: 0,
      target: 'enemy',
      kind: 'physical',
      element: 'physical',
      power: 1,
      icon: 'physical',
    } satisfies SkillDef;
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

export function normalizeEntries(
  kind: TableKind,
  entries: Record<string, TableEntry>,
): Record<string, TableEntry> {
  const result: Record<string, TableEntry> = {};
  for (const [id, raw] of Object.entries(entries)) {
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
    if (item.curesStatuses) {
      item.curesStatuses = [...new Set(item.curesStatuses.map((entry) => entry.trim()).filter(Boolean))];
    }
    return item;
  }
  if (kind === 'skills') {
    const skill = { ...source, id: id.trim() } as unknown as SkillDef;
    skill.name = (skill.name ?? '').trim();
    skill.description = (skill.description ?? '').trim();
    skill.icon = (skill.icon ?? '').trim();
    skill.mpCost = Number.isFinite(skill.mpCost) ? Math.max(0, Math.round(skill.mpCost)) : 0;
    skill.power = Number.isFinite(skill.power) ? Math.max(0, skill.power) : 0;
    if (skill.inflicts) {
      skill.inflicts = skill.inflicts
        .map((entry) => ({
          ...entry,
          statusId: entry.statusId?.trim() ?? '',
          chance: entry.chance === undefined ? undefined : clamp01(entry.chance),
          duration:
            entry.duration === undefined ? undefined : Math.max(1, Math.round(entry.duration)),
        }))
        .filter((entry) => entry.statusId.length > 0);
    }
    return skill;
  }
  const enemy = { ...source, id: id.trim() } as unknown as EnemyDef;
  enemy.name = (enemy.name ?? '').trim();
  enemy.description = (enemy.description ?? '').trim();
  enemy.sprite = (enemy.sprite ?? '').trim();
  const rawStats = (source.stats ?? {}) as Partial<Stats>;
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
  enemy.actions = (enemy.actions ?? [])
    .map((action) => ({
      skillId: action.skillId?.trim() ?? '',
      weight: Number.isFinite(action.weight) ? Math.max(0, action.weight) : 0,
    }))
    .filter((action) => action.skillId.length > 0);
  enemy.drops = (enemy.drops ?? [])
    .map((drop) => ({
      itemId: drop.itemId?.trim() ?? '',
      chance: Number.isFinite(drop.chance) ? clamp01(drop.chance) : 0,
    }))
    .filter((drop) => drop.itemId.length > 0);
  return enemy;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function referenceIds(options: ReferenceOption[]): Set<string> {
  return new Set(options.map((option) => option.id));
}

export function validateEntries(
  kind: TableKind,
  entries: Record<string, TableEntry>,
  references: DataReferences,
  resources?: DataResources,
): string[] {
  const issues: string[] = [];
  const itemIds = referenceIds(references.items);
  const skillIds = referenceIds(references.skills);
  const statusIds = referenceIds(references.statuses);
  const icons = resources ? new Set(resources.icons) : null;
  const sprites = resources ? new Set(resources.enemySprites) : null;

  for (const [key, entry] of Object.entries(entries)) {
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
      for (const statusId of item.curesStatuses ?? []) {
        if (!statusIds.has(statusId)) {
          issues.push(`${label} 解除了不存在的状态：${statusId}`);
        }
      }
      if (item.reviveRatio !== undefined && (item.reviveRatio < 0 || item.reviveRatio > 1)) {
        issues.push(`${label} 的复活比例必须在 0–1 之间`);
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
      if (!Number.isFinite(skill.power) || skill.power < 0) {
        issues.push(`${label} 的倍率必须为非负数`);
      }
      for (const rateKey of ['accuracy', 'critBonus', 'poisonChance'] as const) {
        const rate = skill[rateKey];
        if (rate !== undefined && (rate < 0 || rate > 1)) {
          issues.push(`${label} 的 ${rateKey} 必须在 0–1 之间`);
        }
      }
      for (const inflict of skill.inflicts ?? []) {
        if (!statusIds.has(inflict.statusId)) {
          issues.push(`${label} 附加了不存在的状态：${inflict.statusId}`);
        }
        if (inflict.chance !== undefined && (inflict.chance < 0 || inflict.chance > 1)) {
          issues.push(`${label} 的状态概率必须在 0–1 之间`);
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
    }
  }
  return issues;
}

export function validateTables(
  tables: DataTables,
  references: DataReferences,
  resources?: DataResources,
): string[] {
  return TABLE_KINDS.flatMap((kind) =>
    validateEntries(
      kind,
      tables[kind] as unknown as Record<string, TableEntry>,
      references,
      resources,
    ),
  );
}

/* ------------------------------------------------------------------ */
/* CSV 导入 / 导出                                                      */
/* ------------------------------------------------------------------ */

export function csvColumns(kind: TableKind): string[] {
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

export function toCsv(kind: TableKind, entries: Record<string, TableEntry>): string {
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
  return rows.filter((line) => line.some((value) => value.trim().length > 0));
}

function coerceScalar(field: FieldDef, raw: string): unknown {
  const value = raw.trim();
  if (value === '') {
    return undefined;
  }
  if (field.type === 'number') {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }
  if (field.type === 'boolean') {
    return value === 'true' || value === '1' || value === '是';
  }
  return value;
}

function parseJsonCell(raw: string): unknown {
  const value = raw.trim();
  if (!value) {
    return undefined;
  }
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

export function fromCsv(
  kind: TableKind,
  text: string,
): { entries: Record<string, TableEntry>; issues: string[] } {
  const rows = parseCsv(text);
  const issues: string[] = [];
  if (rows.length === 0) {
    return { entries: {}, issues: ['CSV 为空'] };
  }
  const header = rows[0] ?? [];
  const idIndex = header.indexOf('id');
  if (idIndex < 0) {
    return { entries: {}, issues: ['CSV 缺少 id 列'] };
  }
  const entries: Record<string, TableEntry> = {};

  rows.slice(1).forEach((row, rowIndex) => {
    const id = (row[idIndex] ?? '').trim();
    if (!id) {
      issues.push(`第 ${rowIndex + 2} 行缺少 id，已跳过`);
      return;
    }
    if (entries[id]) {
      issues.push(`第 ${rowIndex + 2} 行 id 重复：${id}，已跳过`);
      return;
    }
    let entry = createEntry(kind, id);
    header.forEach((column, columnIndex) => {
      const raw = row[columnIndex] ?? '';
      const field = FIELDS[kind].find((candidate) => candidate.key === column);
      if (field) {
        if (column === 'id') {
          return;
        }
        const coerced = coerceScalar(field, raw);
        if (coerced !== undefined) {
          entry = withFieldValue(entry, column, coerced);
        }
        return;
      }
      if (column.startsWith('stats.')) {
        const statKey = column.slice('stats.'.length) as StatKey;
        if (!STAT_KEYS.includes(statKey)) {
          return;
        }
        const number = Number(raw.trim());
        if (raw.trim() !== '' && Number.isFinite(number)) {
          const record = asRecord(entry);
          const stats = { ...((record.stats ?? {}) as Partial<Stats>), [statKey]: number };
          entry = withFieldValue(entry, 'stats', stats);
        }
        return;
      }
      if (column === 'curesStatuses') {
        const parsed = parseJsonCell(raw);
        if (Array.isArray(parsed)) {
          entry = withFieldValue(entry, column, parsed.map(String));
        } else if (raw.trim()) {
          entry = withFieldValue(
            entry,
            column,
            raw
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
        const parsed = parseJsonCell(raw);
        if (Array.isArray(parsed)) {
          entry = withFieldValue(entry, column, parsed);
        } else if (raw.trim()) {
          issues.push(`第 ${rowIndex + 2} 行的 ${column} 不是合法 JSON，已忽略`);
        }
      }
    });
    entries[id] = normalizeEntry(kind, id, entry);
  });

  return { entries, issues };
}
