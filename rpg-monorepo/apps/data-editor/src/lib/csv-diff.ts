import { normalizeEntries } from './table-model';
import type { CsvTableKind, TableEntry } from './table-model';

export type CsvDiffStatus = 'added' | 'updated' | 'removed' | 'unchanged';

export type CsvImportMode = 'merge' | 'replace';

export interface CsvDiffItem {
  id: string;
  status: CsvDiffStatus;
  changedFields: string[];
  before?: TableEntry;
  after?: TableEntry;
}

export interface CsvDiff {
  added: string[];
  updated: string[];
  removed: string[];
  unchanged: string[];
  issues: string[];
  items: CsvDiffItem[];
}

export interface CsvImportApplication {
  entries: Record<string, TableEntry>;
  diff: CsvDiff;
}

function asRecord(entry: TableEntry): Record<string, unknown> {
  return entry as unknown as Record<string, unknown>;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const parts = Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

function sameValue(first: unknown, second: unknown): boolean {
  if (Object.is(first, second)) {
    return true;
  }
  if (first === undefined || second === undefined) {
    return false;
  }
  if (typeof first === 'object' || typeof second === 'object') {
    try {
      return stableStringify(first) === stableStringify(second);
    } catch {
      return false;
    }
  }
  return false;
}

export function changedFields(before: TableEntry, after: TableEntry): string[] {
  const beforeRecord = asRecord(before);
  const afterRecord = asRecord(after);
  const keys = [...new Set([...Object.keys(beforeRecord), ...Object.keys(afterRecord)])];
  return keys.filter((key) => {
    if (key === 'id') {
      return false;
    }
    return !sameValue(beforeRecord[key], afterRecord[key]);
  });
}

/** 比较当前表与 CSV 解析结果，生成干跑差异预览 */
export function diffCsvImport(
  kind: CsvTableKind,
  current: Record<string, TableEntry>,
  incoming: Record<string, TableEntry>,
  issues: readonly string[] = [],
): CsvDiff {
  const normalizedCurrent = normalizeEntries(kind, current);
  const normalizedIncoming = normalizeEntries(kind, incoming);
  const diff: CsvDiff = {
    added: [],
    updated: [],
    removed: [],
    unchanged: [],
    issues: [...issues],
    items: [],
  };

  for (const [id, before] of Object.entries(normalizedCurrent)) {
    const after = normalizedIncoming[id];
    if (!after) {
      diff.removed.push(id);
      diff.items.push({ id, status: 'removed', changedFields: [], before });
      continue;
    }
    const fields = changedFields(before, after);
    if (fields.length > 0) {
      diff.updated.push(id);
      diff.items.push({
        id,
        status: 'updated',
        changedFields: fields,
        before,
        after,
      });
    } else {
      diff.unchanged.push(id);
      diff.items.push({
        id,
        status: 'unchanged',
        changedFields: [],
        before,
        after,
      });
    }
  }
  for (const [id, after] of Object.entries(normalizedIncoming)) {
    if (normalizedCurrent[id]) {
      continue;
    }
    diff.added.push(id);
    diff.items.push({ id, status: 'added', changedFields: [], after });
  }
  return diff;
}

/**
 * 按指定模式把 CSV 记录应用到当前表：
 * - merge：只新增/更新 CSV 中出现的 id，保留当前表中缺失于 CSV 的条目；
 * - replace：整表替换为 CSV 记录，缺失条目会被删除。
 */
export function applyCsvImport(
  kind: CsvTableKind,
  current: Record<string, TableEntry>,
  incoming: Record<string, TableEntry>,
  mode: CsvImportMode,
  issues: readonly string[] = [],
): CsvImportApplication {
  const diff = diffCsvImport(kind, current, incoming, issues);
  const normalizedIncoming = normalizeEntries(kind, incoming);
  if (mode === 'replace') {
    return { entries: { ...normalizedIncoming }, diff };
  }
  const entries: Record<string, TableEntry> = { ...current };
  for (const id of [...diff.added, ...diff.updated]) {
    const entry = normalizedIncoming[id];
    if (entry) {
      entries[id] = entry;
    }
  }
  return { entries, diff };
}
