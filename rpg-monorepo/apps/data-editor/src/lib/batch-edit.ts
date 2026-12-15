import type { EnemyDef, StatKey, Stats } from '@sylvie/types';

import { STAT_KEYS, STAT_LABELS } from './table-model';
import type { TableEntry, TableKind } from './table-model';

export type BatchOperation = 'add' | 'multiply' | 'set';

export interface BatchFieldDef {
  key: string;
  label: string;
  min?: number;
  max?: number;
  /** 保留小数位；0 表示整数 */
  precision: number;
  step: number;
}

const ITEM_BATCH_FIELDS: readonly BatchFieldDef[] = [
  { key: 'price', label: '价格', min: 0, precision: 0, step: 1 },
  { key: 'healHp', label: '回复 HP', min: 0, precision: 0, step: 1 },
  { key: 'healMp', label: '回复 MP', min: 0, precision: 0, step: 1 },
  { key: 'damage', label: '道具伤害', min: 0, precision: 0, step: 1 },
  { key: 'reviveRatio', label: '复活比例', min: 0, max: 1, precision: 4, step: 0.05 },
];

const SKILL_BATCH_FIELDS: readonly BatchFieldDef[] = [
  { key: 'mpCost', label: 'MP 消耗', min: 0, precision: 0, step: 1 },
  { key: 'power', label: '倍率', min: 0, precision: 4, step: 0.05 },
  { key: 'accuracy', label: '命中率', min: 0, max: 1, precision: 4, step: 0.05 },
  { key: 'critBonus', label: '暴击加成', min: 0, max: 1, precision: 4, step: 0.05 },
  { key: 'poisonChance', label: '中毒概率', min: 0, max: 1, precision: 4, step: 0.05 },
  { key: 'cooldown', label: '冷却回合', min: 0, precision: 0, step: 1 },
];

const ENEMY_BATCH_FIELDS: readonly BatchFieldDef[] = [
  ...STAT_KEYS.map((statKey) => ({
    key: `stats.${statKey}`,
    label: `基础属性 · ${STAT_LABELS[statKey]}`,
    min: 0,
    precision: 0,
    step: 1,
  })),
  { key: 'exp', label: '经验', min: 0, precision: 0, step: 1 },
  { key: 'gold', label: '金币', min: 0, precision: 0, step: 1 },
];

export const BATCH_FIELDS: Record<TableKind, readonly BatchFieldDef[]> = {
  items: ITEM_BATCH_FIELDS,
  skills: SKILL_BATCH_FIELDS,
  enemies: ENEMY_BATCH_FIELDS,
  shops: [],
  recipes: [],
};

export const BATCH_OPERATION_LABELS: Record<BatchOperation, string> = {
  add: '加减（+ / -）',
  multiply: '按比例（×）',
  set: '设定为（=）',
};

export interface BatchEditConfig {
  field: string;
  operation: BatchOperation;
  value: number;
  /** 强制将结果取整；缺省按字段精度处理 */
  round?: boolean;
}

export interface BatchChange {
  id: string;
  field: string;
  before: number | undefined;
  after: number;
}

export interface BatchPreview {
  field: string;
  operation: BatchOperation;
  value: number;
  changes: BatchChange[];
  unchanged: string[];
  skipped: string[];
  issues: string[];
}

function asRecord(entry: TableEntry): Record<string, unknown> {
  return entry as unknown as Record<string, unknown>;
}

export function findBatchField(kind: TableKind, fieldKey: string): BatchFieldDef | undefined {
  return BATCH_FIELDS[kind].find((field) => field.key === fieldKey);
}

function statKeyFromField(fieldKey: string): StatKey | undefined {
  if (!fieldKey.startsWith('stats.')) {
    return undefined;
  }
  const statKey = fieldKey.slice('stats.'.length) as StatKey;
  return STAT_KEYS.includes(statKey) ? statKey : undefined;
}

export function readBatchField(
  kind: TableKind,
  entry: TableEntry,
  fieldKey: string,
): number | undefined {
  if (!findBatchField(kind, fieldKey)) {
    return undefined;
  }
  const statKey = statKeyFromField(fieldKey);
  if (statKey) {
    const stats = (asRecord(entry).stats ?? {}) as Partial<Stats>;
    const value = stats[statKey];
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  }
  const value = asRecord(entry)[fieldKey];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function writeBatchField(
  kind: TableKind,
  entry: TableEntry,
  fieldKey: string,
  value: number,
): TableEntry {
  if (!findBatchField(kind, fieldKey)) {
    return entry;
  }
  const statKey = statKeyFromField(fieldKey);
  if (statKey) {
    const enemy = entry as EnemyDef;
    return {
      ...enemy,
      stats: { ...(enemy.stats ?? {}), [statKey]: value },
    } as EnemyDef;
  }
  return { ...asRecord(entry), [fieldKey]: value } as unknown as TableEntry;
}

function constrainValue(field: BatchFieldDef, raw: number, round?: boolean): number {
  let next = raw;
  if (field.min !== undefined) {
    next = Math.max(field.min, next);
  }
  if (field.max !== undefined) {
    next = Math.min(field.max, next);
  }
  const precision = round ? 0 : field.precision;
  if (precision <= 0) {
    next = Math.round(next);
  } else {
    const factor = 10 ** precision;
    next = Math.round(next * factor) / factor;
  }
  if (field.min !== undefined) {
    next = Math.max(field.min, next);
  }
  if (field.max !== undefined) {
    next = Math.min(field.max, next);
  }
  return next === 0 ? 0 : next;
}

function computeNextValue(
  field: BatchFieldDef,
  operation: BatchOperation,
  current: number | undefined,
  value: number,
  round?: boolean,
): number | undefined {
  let raw: number;
  if (operation === 'set') {
    raw = value;
  } else {
    if (current === undefined) {
      return undefined;
    }
    raw = operation === 'add' ? current + value : current * value;
  }
  if (!Number.isFinite(raw)) {
    return undefined;
  }
  return constrainValue(field, raw, round);
}

/** 计算批量调整预览，不修改传入数据 */
export function previewBatchEdit(
  kind: TableKind,
  entries: Record<string, TableEntry>,
  ids: readonly string[],
  config: BatchEditConfig,
): BatchPreview {
  const preview: BatchPreview = {
    field: config.field,
    operation: config.operation,
    value: config.value,
    changes: [],
    unchanged: [],
    skipped: [],
    issues: [],
  };
  const field = findBatchField(kind, config.field);
  if (!field) {
    preview.skipped = [...ids];
    preview.issues.push(`不支持的批量字段：${config.field}`);
    return preview;
  }
  if (!Number.isFinite(config.value)) {
    preview.skipped = [...ids];
    preview.issues.push('批量数值必须是有限数字');
    return preview;
  }
  if (config.operation !== 'add' && config.operation !== 'multiply' && config.operation !== 'set') {
    preview.skipped = [...ids];
    preview.issues.push(`不支持的批量操作：${String(config.operation)}`);
    return preview;
  }
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    const entry = entries[id];
    if (!entry) {
      preview.skipped.push(id);
      continue;
    }
    const current = readBatchField(kind, entry, field.key);
    if (
      current === undefined &&
      config.operation !== 'set'
    ) {
      preview.skipped.push(id);
      continue;
    }
    const next = computeNextValue(
      field,
      config.operation,
      current,
      config.value,
      config.round,
    );
    if (next === undefined) {
      preview.skipped.push(id);
      preview.issues.push(`条目「${id}」的计算结果无效，已跳过`);
      continue;
    }
    if (current === next) {
      preview.unchanged.push(id);
      continue;
    }
    preview.changes.push({ id, field: field.key, before: current, after: next });
  }
  return preview;
}

/** 应用批量调整并返回新表；调用方负责把返回值写入一次撤销历史 */
export function applyBatchEdit(
  kind: TableKind,
  entries: Record<string, TableEntry>,
  ids: readonly string[],
  config: BatchEditConfig,
): { entries: Record<string, TableEntry>; preview: BatchPreview; changed: boolean } {
  const preview = previewBatchEdit(kind, entries, ids, config);
  if (preview.changes.length === 0) {
    return { entries, preview, changed: false };
  }
  const next: Record<string, TableEntry> = { ...entries };
  for (const change of preview.changes) {
    const entry = next[change.id];
    if (!entry) {
      continue;
    }
    next[change.id] = writeBatchField(kind, entry, change.field, change.after);
  }
  return { entries: next, preview, changed: true };
}
