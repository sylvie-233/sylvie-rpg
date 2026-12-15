'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  CraftingRecipeDef,
  DropDef,
  EnemyActionDef,
  EnemyDef,
  EnemyPhaseDef,
  ItemDef,
  ItemKind,
  SkillDef,
  ShopDef,
  ShopEntry,
  Stats,
  StatKey,
  StatusApplicationDef,
} from '@sylvie/types';

import {
  applyBatchEdit,
  BATCH_FIELDS,
} from '@/lib/batch-edit';
import type { BatchEditConfig, BatchOperation } from '@/lib/batch-edit';
import {
  applyCsvImport as applyCsvImportEntries,
  diffCsvImport,
} from '@/lib/csv-diff';
import type { CsvDiff, CsvImportMode } from '@/lib/csv-diff';
import {
  createEntry,
  FIELDS,
  fieldValue,
  fromCsv,
  isCsvTableKind,
  ITEM_KIND_LABELS,
  nextPhaseId,
  normalizeEntries,
  setItemCuredStatus,
  setItemKind,
  SKILL_KIND_LABELS,
  SKILL_TARGET_LABELS,
  sortPhasesByHpBelowDesc,
  STAT_KEYS,
  STAT_LABELS,
  TABLE_FILES,
  TABLE_KINDS,
  TABLE_LABELS,
  toCsv,
  validateTables,
  withFieldValue,
} from '@/lib/table-model';
import { BattlePreviewPanel } from '@/components/BattlePreviewPanel';
import { BatchEditPanel } from '@/components/BatchEditPanel';
import { CsvImportPreview } from '@/components/CsvImportPreview';
import {
  RecipeMaterialsEditor,
  RecipeOutputEditor,
  ShopItemsEditor,
} from '@/components/ShopRecipeEditors';
import { usageHref } from '@/lib/editor-links';
import type {
  CsvTableKind,
  DataReferences,
  DataResources,
  DataTables,
  FieldDef,
  ReferenceOption,
  TableEntry,
  TableKind,
} from '@/lib/table-model';
import type { DataUsageIndex } from '@/lib/usage-index';

interface DataEditorProps {
  initialTables: DataTables;
  initialVersion: string;
  initialKind: TableKind;
  initialSelected: string;
  references: DataReferences;
  usageIndex: DataUsageIndex;
  resources: DataResources;
}

type MutableTables = Record<TableKind, Record<string, TableEntry>>;

interface PendingCsvImport {
  kind: CsvTableKind;
  fileName: string;
  incoming: Record<string, TableEntry>;
  diff: CsvDiff;
  mode: CsvImportMode;
}

interface SaveResponse {
  ok: boolean;
  version?: string;
  issues?: string[];
  conflict?: boolean;
  currentVersion?: string;
}

function emptyStats(): Stats {
  return { maxHp: 0, maxMp: 0, attack: 0, defense: 0, magic: 0, spirit: 0, speed: 0, luck: 0 };
}

const NEW_ID_BASE: Record<TableKind, string> = {
  items: 'new_item',
  skills: 'new_skill',
  enemies: 'new_enemy',
  shops: 'new_shop',
  recipes: 'new_recipe',
};

function defaultNewId(tables: MutableTables, kind: TableKind): string {
  const base = NEW_ID_BASE[kind];
  let id = base;
  let suffix = 2;
  while (tables[kind][id]) {
    id = `${base}_${suffix}`;
    suffix += 1;
  }
  return id;
}

function entryKindLabel(kind: TableKind, entry: TableEntry): string {
  if (kind === 'items') {
    const item = entry as ItemDef;
    return ITEM_KIND_LABELS[item.kind] ?? item.kind;
  }
  if (kind === 'skills') {
    const skill = entry as SkillDef;
    return `${SKILL_KIND_LABELS[skill.kind] ?? skill.kind} · ${SKILL_TARGET_LABELS[skill.target] ?? skill.target}`;
  }
  if (kind === 'enemies') {
    return (entry as EnemyDef).boss ? 'BOSS' : '普通';
  }
  if (kind === 'shops') {
    const shop = entry as ShopDef;
    const restock = shop.restock === 'daily' ? '每日补货' : '不补货';
    return shop.currencyItemId ? `${restock} · 特殊货币` : restock;
  }
  const recipe = entry as CraftingRecipeDef;
  return recipe.category || '配方';
}

const ELEMENT_LABELS: Record<string, string> = {
  physical: '物理',
  fire: '火',
  ice: '冰',
  thunder: '雷',
  holy: '光',
  dark: '暗',
};

const ELEMENT_OPTIONS = ['physical', 'fire', 'ice', 'thunder', 'holy', 'dark'] as const;

function EnemyPhasesEditor({
  phases,
  skills,
  onChange,
}: {
  phases: EnemyPhaseDef[];
  skills: { id: string; name: string }[];
  onChange: (phases: EnemyPhaseDef[] | undefined) => void;
}) {
  const emit = (next: EnemyPhaseDef[], sort = true): void => {
    const ordered = sort ? sortPhasesByHpBelowDesc(next) : next;
    onChange(ordered.length > 0 ? ordered : undefined);
  };
  const updatePhase = (
    index: number,
    patch: Partial<EnemyPhaseDef>,
    sort = true,
  ): void => {
    emit(
      phases.map((phase, current) => (current === index ? { ...phase, ...patch } : phase)),
      sort,
    );
  };
  const addPhase = (): void => {
    emit([
      ...phases,
      {
        id: nextPhaseId(phases),
        name: '新阶段',
        hpBelow: 0.5,
        actions: [],
      },
    ]);
  };
  const removePhase = (index: number): void => {
    emit(phases.filter((_, current) => current !== index));
  };
  const updateAction = (
    phaseIndex: number,
    actionIndex: number,
    patch: { skillId?: string; weight?: number },
  ): void => {
    const phase = phases[phaseIndex];
    if (!phase) {
      return;
    }
    updatePhase(phaseIndex, {
      actions: (phase.actions ?? []).map((action, current) =>
        current === actionIndex ? { ...action, ...patch } : action,
      ),
    });
  };
  const addAction = (phaseIndex: number): void => {
    const phase = phases[phaseIndex];
    if (!phase) {
      return;
    }
    updatePhase(phaseIndex, {
      actions: [...(phase.actions ?? []), { skillId: skills[0]?.id ?? '', weight: 1 }],
    });
  };
  const removeAction = (phaseIndex: number, actionIndex: number): void => {
    const phase = phases[phaseIndex];
    if (!phase) {
      return;
    }
    updatePhase(phaseIndex, {
      actions: (phase.actions ?? []).filter((_, current) => current !== actionIndex),
    });
  };

  return (
    <div className="phase-editor">
      {phases.map((phase, index) => (
        <div className="phase-block" key={`${phase.id}-${index}`}>
          <div className="phase-head">
            <strong>阶段 {index + 1}</strong>
            <button
              type="button"
              className="editor-button is-danger"
              onClick={() => removePhase(index)}
            >
              删除阶段
            </button>
          </div>
          <div className="editor-row">
            <label>
              阶段 ID
              <input
                className="editor-input"
                value={phase.id}
                onChange={(event) => updatePhase(index, { id: event.target.value })}
              />
            </label>
            <label>
              名称
              <input
                className="editor-input"
                value={phase.name ?? ''}
                onChange={(event) => updatePhase(index, { name: event.target.value })}
              />
            </label>
            <label>
              HP 阈值
              <input
                className="editor-input"
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={phase.hpBelow === undefined ? '' : String(phase.hpBelow)}
                onChange={(event) =>
                  updatePhase(
                    index,
                    {
                      hpBelow: numberOrUndefined(event.target.value),
                    },
                    false,
                  )
                }
                onBlur={(event) => {
                  const nextPhases = phases.map((phase, current) =>
                    current === index
                      ? { ...phase, hpBelow: numberOrUndefined(event.target.value) }
                      : phase,
                  );
                  const ordered = sortPhasesByHpBelowDesc(nextPhases);
                  if (ordered.some((phase, current) => phase !== nextPhases[current])) {
                    emit(ordered, false);
                  }
                }}
              />
            </label>
            <label>
              弱点
              <select
                className="editor-input"
                value={phase.weakness ?? ''}
                onChange={(event) =>
                  updatePhase(index, {
                    weakness: (event.target.value || undefined) as
                      | EnemyPhaseDef['weakness']
                      | undefined,
                  })
                }
              >
                <option value="">（不变）</option>
                {ELEMENT_OPTIONS.map((element) => (
                  <option key={element} value={element}>
                    {ELEMENT_LABELS[element]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              抗性
              <select
                className="editor-input"
                value={phase.resist ?? ''}
                onChange={(event) =>
                  updatePhase(index, {
                    resist: (event.target.value || undefined) as
                      | EnemyPhaseDef['resist']
                      | undefined,
                  })
                }
              >
                <option value="">（不变）</option>
                {ELEMENT_OPTIONS.map((element) => (
                  <option key={element} value={element}>
                    {ELEMENT_LABELS[element]}
                  </option>
                ))}
              </select>
            </label>
            <label className="editor-field is-wide">
              进入提示
              <textarea
                className="editor-input"
                value={phase.message ?? ''}
                onChange={(event) => updatePhase(index, { message: event.target.value })}
              />
            </label>
          </div>
          <div className="editor-list-rows">
            {(phase.actions ?? []).map((action, actionIndex) => (
              <div className="editor-list-row" key={`${action.skillId}-${actionIndex}`}>
                <label className="editor-grow">
                  技能
                  <select
                    className="editor-input"
                    value={action.skillId}
                    onChange={(event) =>
                      updateAction(index, actionIndex, { skillId: event.target.value })
                    }
                  >
                    {skills.map((skill) => (
                      <option key={skill.id} value={skill.id}>
                        {skill.name}（{skill.id}）
                      </option>
                    ))}
                  </select>
                </label>
                <label className="editor-narrow">
                  权重
                  <input
                    className="editor-input"
                    type="number"
                    min={0.1}
                    step={0.1}
                    value={String(action.weight)}
                    onChange={(event) =>
                      updateAction(index, actionIndex, {
                        weight: numberOrUndefined(event.target.value) ?? 0,
                      })
                    }
                  />
                </label>
                <button
                  type="button"
                  className="editor-icon-button is-danger"
                  onClick={() => removeAction(index, actionIndex)}
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              className="editor-button"
              onClick={() => addAction(index)}
            >
              添加阶段技能
            </button>
            {(phase.actions ?? []).length === 0 ? (
              <p className="editor-hint">未配置技能时沿用敌人的基础行动表。</p>
            ) : null}
          </div>
        </div>
      ))}
      <button type="button" className="editor-button" onClick={addPhase}>
        添加阶段
      </button>
      <p className="editor-hint">
        阶段按 HP 阈值从高到低排列；运行时会取最后一个满足条件的阶段（更低阈值覆盖更高阈值）。
      </p>
      {phases.length === 0 ? (
        <p className="editor-hint">没有战术阶段；敌人始终使用基础行动表。</p>
      ) : null}
    </div>
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

function numberOrUndefined(raw: string): number | undefined {
  if (raw.trim() === '') {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export function DataEditor({
  initialTables,
  initialVersion,
  initialKind,
  initialSelected,
  references,
  usageIndex,
  resources,
}: DataEditorProps) {
  const [tables, setTables] = useState<MutableTables>(
    () => initialTables as unknown as MutableTables,
  );
  const [version, setVersion] = useState(initialVersion);
  const [kind, setKind] = useState<TableKind>(initialKind);
  const [view, setView] = useState<'table' | 'battle'>('table');
  const [selected, setSelected] = useState<string>(
    initialSelected || (Object.keys(initialTables[initialKind])[0] ?? ''),
  );
  const [idDraft, setIdDraft] = useState<string>(
    initialSelected || (Object.keys(initialTables[initialKind])[0] ?? ''),
  );
  const [search, setSearch] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [batchField, setBatchField] = useState(
    () => BATCH_FIELDS[initialKind][0]?.key ?? '',
  );
  const [batchOperation, setBatchOperation] = useState<BatchOperation>('add');
  const [batchValue, setBatchValue] = useState('0');
  const [batchRound, setBatchRound] = useState(false);
  const [pendingCsv, setPendingCsv] = useState<PendingCsvImport | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const initialJson = useMemo(() => JSON.stringify(initialTables), [initialTables]);
  const [savedJson, setSavedJson] = useState(initialJson);
  const [undoStack, setUndoStack] = useState<MutableTables[]>([]);
  const [redoStack, setRedoStack] = useState<MutableTables[]>([]);
  const tablesRef = useRef<MutableTables>(initialTables as unknown as MutableTables);
  tablesRef.current = tables;

  const entries = tables[kind];
  const entry = entries[selected];
  const usages = usageIndex[kind][selected] ?? [];
  const fields = FIELDS[kind];
  const csvKind = isCsvTableKind(kind);
  const effectiveReferences = useMemo<DataReferences>(() => {
    const toOptions = (record: Record<string, TableEntry>) =>
      Object.entries(record)
        .map(([id, item]) => ({ id: id.trim(), name: item?.name ?? id }))
        .filter((option) => option.id.length > 0);
    const flagMap = new Map<string, ReferenceOption>();
    for (const flag of references.flags ?? []) {
      if (flag.id) {
        flagMap.set(flag.id, flag);
      }
    }
    for (const recipe of Object.values(tables.recipes)) {
      const flag = (recipe as CraftingRecipeDef).unlockFlag?.trim();
      if (flag && !flagMap.has(flag)) {
        flagMap.set(flag, { id: flag, name: flag });
      }
    }
    return {
      items: toOptions(tables.items),
      skills: toOptions(tables.skills),
      enemies: toOptions(tables.enemies),
      statuses: references.statuses,
      flags: [...flagMap.values()].sort((left, right) => left.id.localeCompare(right.id)),
    };
  }, [references.flags, references.statuses, tables]);
  const clientIssues = useMemo(
    () => validateTables(tables as unknown as DataTables, effectiveReferences, resources),
    [tables, effectiveReferences, resources],
  );
  const visibleEntries = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return Object.entries(entries).filter(([id, candidate]) => {
      if (!keyword) {
        return true;
      }
      return (
        id.toLowerCase().includes(keyword) ||
        candidate.name.toLowerCase().includes(keyword) ||
        ('description' in candidate &&
          typeof candidate.description === 'string' &&
          candidate.description.toLowerCase().includes(keyword))
      );
    });
  }, [entries, search]);
  const checkedEntries = useMemo(
    () => checkedIds.filter((id) => Boolean(entries[id])),
    [checkedIds, entries],
  );
  const checkedSet = useMemo(() => new Set(checkedEntries), [checkedEntries]);
  const dirty = useMemo(() => JSON.stringify(tables) !== savedJson, [tables, savedJson]);
  const shownIssues = issues.length > 0 ? issues : clientIssues;

  const commitTables = useCallback(
    (updater: (current: MutableTables) => MutableTables): void => {
      const current = tablesRef.current;
      const next = updater(current);
      if (next === current) {
        return;
      }
      tablesRef.current = next;
      setUndoStack((stack) => [...stack.slice(-49), current]);
      setRedoStack([]);
      setTables(next);
      // 新编辑后清除上一次保存 / 导入失败留下的旧错误
      setIssues([]);
    },
    [],
  );

  const replaceKindEntries = (next: Record<string, TableEntry>): void => {
    commitTables((current) => ({ ...current, [kind]: next }));
  };

  const replaceEntry = (next: TableEntry): void => {
    commitTables((current) => ({
      ...current,
      [kind]: { ...current[kind], [selected]: next },
    }));
  };

  const selectEntry = (id: string): void => {
    setSelected(id);
    setIdDraft(id);
    setIssues([]);
    setNotice('');
  };

  const switchKind = (next: TableKind): void => {
    setKind(next);
    setView('table');
    setSearch('');
    const first = Object.keys(tables[next])[0] ?? '';
    setSelected(first);
    setIdDraft(first);
    setIssues([]);
    setNotice('');
    setCheckedIds([]);
    setPendingCsv(null);
    setBatchField(BATCH_FIELDS[next][0]?.key ?? '');
    setBatchOperation('add');
    setBatchValue('0');
    setBatchRound(false);
  };

  const addEntry = (): void => {
    const id = defaultNewId(tables, kind);
    let next = createEntry(kind, id);
    const firstItemId = effectiveReferences.items[0]?.id ?? '';
    if (kind === 'shops' && firstItemId) {
      next = { ...(next as ShopDef), items: [{ itemId: firstItemId }] } as ShopDef;
    }
    if (kind === 'recipes' && firstItemId) {
      next = {
        ...(next as CraftingRecipeDef),
        output: { itemId: firstItemId, count: 1 },
        materials: [{ itemId: firstItemId, count: 1 }],
      } as CraftingRecipeDef;
    }
    commitTables((current) => ({
      ...current,
      [kind]: { ...current[kind], [id]: next },
    }));
    setSelected(id);
    setIdDraft(id);
    setIssues([]);
    setNotice('');
  };

  const duplicateEntry = (): void => {
    if (!entry) {
      return;
    }
    const id = defaultNewId(tables, kind);
    const copy = { ...structuredClone(entry), id } as TableEntry;
    replaceKindEntries({ ...entries, [id]: copy });
    setSelected(id);
    setIdDraft(id);
    setIssues([]);
    setNotice('');
  };

  const deleteEntry = (): void => {
    if (!entry) {
      return;
    }
    const usageHint =
      usages.length > 0
        ? `\n该${TABLE_LABELS[kind]}仍被 ${usages.length} 处内容引用，删除后这些引用会失效。${usages
            .slice(0, 3)
            .map((usage) => `\n· ${usage.label}`)
            .join('')}${usages.length > 3 ? '\n· …' : ''}`
        : '';
    if (!window.confirm(`确定删除${TABLE_LABELS[kind]}「${entry.name}」吗？${usageHint}`)) {
      return;
    }
    const next = { ...entries };
    delete next[selected];
    const nextId = Object.keys(next)[0] ?? '';
    replaceKindEntries(next);
    setCheckedIds((current) => current.filter((id) => id !== selected));
    setSelected(nextId);
    setIdDraft(nextId);
    setIssues([]);
  };

  const renameEntry = (): void => {
    if (!entry) {
      return;
    }
    const nextId = idDraft.trim();
    if (!nextId || nextId === selected) {
      return;
    }
    if (entries[nextId]) {
      setIssues([`ID 已存在：${nextId}`]);
      return;
    }
    const next: Record<string, TableEntry> = {};
    for (const [id, candidate] of Object.entries(entries)) {
      next[id === selected ? nextId : id] =
        id === selected ? ({ ...candidate, id: nextId } as TableEntry) : candidate;
    }
    replaceKindEntries(next);
    setCheckedIds((current) =>
      current.map((id) => (id === selected ? nextId : id)),
    );
    setSelected(nextId);
    setIdDraft(nextId);
    setIssues([]);
    setNotice('ID 已修改；其它数据表中的旧引用需要手动同步');
  };

  const updateField = (field: FieldDef, raw: string | boolean): void => {
    if (!entry) {
      return;
    }
    if (field.key === 'id') {
      return;
    }
    if (field.key === 'kind' && kind === 'items' && typeof raw === 'string') {
      replaceEntry(setItemKind(entry as ItemDef, raw as ItemKind));
      return;
    }
    if (field.key === 'curePoison' && kind === 'items' && typeof raw === 'boolean') {
      replaceEntry(setItemCuredStatus(entry as ItemDef, 'poison', raw));
      return;
    }
    if (typeof raw === 'boolean') {
      replaceEntry(withFieldValue(entry, field.key, raw));
      return;
    }
    if (field.type === 'number') {
      if (raw.trim() === '') {
        const record = { ...(entry as unknown as Record<string, unknown>) };
        delete record[field.key];
        replaceEntry(record as unknown as TableEntry);
        return;
      }
      const value = Number(raw);
      if (Number.isFinite(value)) {
        replaceEntry(withFieldValue(entry, field.key, value));
      }
      return;
    }
    if (raw === '' && field.optional) {
      const record = { ...(entry as unknown as Record<string, unknown>) };
      delete record[field.key];
      replaceEntry(record as unknown as TableEntry);
      return;
    }
    replaceEntry(withFieldValue(entry, field.key, raw));
  };

  const updateStat = (statKey: StatKey, raw: string): void => {
    if (!entry) {
      return;
    }
    const record = entry as unknown as Record<string, unknown>;
    const stats = { ...((record.stats ?? {}) as Partial<Stats>) };
    if (raw.trim() === '') {
      if (kind === 'enemies') {
        stats[statKey] = 0;
      } else {
        delete stats[statKey];
      }
    } else {
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        return;
      }
      stats[statKey] = Math.max(0, value);
    }
    const nextStats = kind === 'enemies' ? { ...emptyStats(), ...stats } : stats;
    replaceEntry(
      withFieldValue(entry, 'stats', Object.keys(nextStats).length > 0 ? nextStats : undefined),
    );
  };

  const clearItemStats = (): void => {
    if (!entry) {
      return;
    }
    const record = { ...(entry as unknown as Record<string, unknown>) };
    delete record.stats;
    replaceEntry(record as unknown as TableEntry);
  };

  const toggleCuresStatus = (statusId: string, checked: boolean): void => {
    if (!entry) {
      return;
    }
    replaceEntry(setItemCuredStatus(entry as ItemDef, statusId, checked));
  };

  const inflicts = (entry as SkillDef | undefined)?.inflicts ?? [];
  const actions = (entry as EnemyDef | undefined)?.actions ?? [];
  const drops = (entry as EnemyDef | undefined)?.drops ?? [];
  const shop = kind === 'shops' ? (entry as ShopDef | undefined) : undefined;
  const shopLegacyItemIds = Array.isArray(shop?.itemIds) ? shop?.itemIds ?? [] : [];
  const shopItems: ShopEntry[] =
    shop && (shop.items?.length ?? 0) > 0
      ? shop.items ?? []
      : shopLegacyItemIds.map((itemId) => ({ itemId }));
  const recipe = kind === 'recipes' ? (entry as CraftingRecipeDef | undefined) : undefined;
  const recipeOutput = recipe?.output ?? { itemId: '', count: 1 };
  const recipeMaterials = recipe?.materials ?? [];

  const updateShopItems = (nextItems: ShopEntry[]): void => {
    if (!entry || kind !== 'shops') {
      return;
    }
    const record = { ...(entry as unknown as Record<string, unknown>) };
    delete record.itemIds;
    record.items = nextItems;
    replaceEntry(record as unknown as TableEntry);
  };

  const updateRecipeOutput = (output: { itemId: string; count: number }): void => {
    if (!entry || kind !== 'recipes') {
      return;
    }
    replaceEntry(withFieldValue(entry, 'output', output));
  };

  const updateRecipeMaterials = (materials: CraftingRecipeDef['materials']): void => {
    if (!entry || kind !== 'recipes') {
      return;
    }
    replaceEntry(withFieldValue(entry, 'materials', materials));
  };

  const updateInflict = (index: number, patch: Partial<StatusApplicationDef>): void => {
    if (!entry) {
      return;
    }
    const next = inflicts.map((inflict, current) =>
      current === index ? { ...inflict, ...patch } : inflict,
    );
    replaceEntry(withFieldValue(entry, 'inflicts', next));
  };

  const addInflict = (): void => {
    if (!entry) {
      return;
    }
    const statusId = effectiveReferences.statuses[0]?.id ?? '';
    replaceEntry(
      withFieldValue(entry, 'inflicts', [
        ...inflicts,
        { statusId, chance: 1, duration: 1 },
      ]),
    );
  };

  const removeInflict = (index: number): void => {
    if (!entry) {
      return;
    }
    const next = inflicts.filter((_, current) => current !== index);
    replaceEntry(
      withFieldValue(entry, 'inflicts', next.length > 0 ? next : undefined),
    );
  };

  const updateAction = (index: number, patch: Partial<EnemyActionDef>): void => {
    if (!entry) {
      return;
    }
    replaceEntry(
      withFieldValue(
        entry,
        'actions',
        actions.map((action, current) =>
          current === index ? { ...action, ...patch } : action,
        ),
      ),
    );
  };

  const addAction = (): void => {
    if (!entry) {
      return;
    }
    const skillId = effectiveReferences.skills[0]?.id ?? '';
    replaceEntry(withFieldValue(entry, 'actions', [...actions, { skillId, weight: 1 }]));
  };

  const removeAction = (index: number): void => {
    if (!entry) {
      return;
    }
    replaceEntry(
      withFieldValue(entry, 'actions', actions.filter((_, current) => current !== index)),
    );
  };

  const updateDrop = (index: number, patch: Partial<DropDef>): void => {
    if (!entry) {
      return;
    }
    replaceEntry(
      withFieldValue(
        entry,
        'drops',
        drops.map((drop, current) => (current === index ? { ...drop, ...patch } : drop)),
      ),
    );
  };

  const addDrop = (): void => {
    if (!entry) {
      return;
    }
    const itemId = effectiveReferences.items[0]?.id ?? '';
    replaceEntry(withFieldValue(entry, 'drops', [...drops, { itemId, chance: 0.5 }]));
  };

  const removeDrop = (index: number): void => {
    if (!entry) {
      return;
    }
    replaceEntry(
      withFieldValue(entry, 'drops', drops.filter((_, current) => current !== index)),
    );
  };

  const toggleChecked = (id: string): void => {
    setCheckedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const selectVisible = (): void => {
    setCheckedIds((current) => [
      ...new Set([...current, ...visibleEntries.map(([id]) => id)]),
    ]);
  };

  const applyBatch = (config: BatchEditConfig): void => {
    if (!isCsvTableKind(kind)) {
      return;
    }
    const currentEntries = tablesRef.current[kind];
    const result = applyBatchEdit(kind, currentEntries, checkedEntries, config);
    if (!result.changed) {
      setNotice('批量调整没有产生变化');
      return;
    }
    commitTables((current) => ({ ...current, [kind]: result.entries }));
    setNotice(`已批量调整 ${result.preview.changes.length} 条${TABLE_LABELS[kind]}`);
  };

  const prepareCsvImport = async (file: File): Promise<void> => {
    if (!isCsvTableKind(kind)) {
      return;
    }
    const csvTableKind = kind;
    try {
      setIssues([]);
      const text = await file.text();
      const result = fromCsv(csvTableKind, text);
      const current = tablesRef.current[csvTableKind];
      const diff = diffCsvImport(csvTableKind, current, result.entries, result.issues);
      setPendingCsv({
        kind: csvTableKind,
        fileName: file.name,
        incoming: result.entries,
        diff,
        mode: 'merge',
      });
      setNotice('');
    } catch (error) {
      setIssues([error instanceof Error ? error.message : '读取 CSV 失败']);
    }
  };

  const confirmCsvImport = (): void => {
    const pending = pendingCsv;
    if (!pending || pending.kind !== kind) {
      setPendingCsv(null);
      return;
    }
    const currentEntries = tablesRef.current[pending.kind];
    const applied = applyCsvImportEntries(
      pending.kind,
      currentEntries,
      pending.incoming,
      pending.mode,
      pending.diff.issues,
    );
    commitTables((current) => ({ ...current, [pending.kind]: applied.entries }));
    setIssues(applied.diff.issues);
    setCheckedIds([]);
    setPendingCsv(null);
    const first = Object.keys(applied.entries)[0] ?? '';
    setSelected(first);
    setIdDraft(first);
    const message =
      pending.mode === 'replace'
        ? `已整表替换 ${Object.keys(applied.entries).length} 条${TABLE_LABELS[pending.kind]}`
        : `已合并导入：新增 ${applied.diff.added.length} / 更新 ${applied.diff.updated.length}`;
    setNotice(`${message}（尚未保存）`);
  };

  const save = useCallback(async (): Promise<void> => {
    if (saving) {
      return;
    }
    setSaving(true);
    setNotice('');
    const currentAtStart = tablesRef.current;
    const rawSnapshot = Object.fromEntries(
      TABLE_KINDS.map((tableKind) => [tableKind, JSON.stringify(currentAtStart[tableKind])]),
    ) as Record<TableKind, string>;
    const normalized: DataTables = {
      items: normalizeEntries('items', currentAtStart.items) as Record<string, ItemDef>,
      skills: normalizeEntries('skills', currentAtStart.skills) as Record<string, SkillDef>,
      enemies: normalizeEntries('enemies', currentAtStart.enemies) as Record<string, EnemyDef>,
      shops: normalizeEntries('shops', currentAtStart.shops) as Record<string, ShopDef>,
      recipes: normalizeEntries(
        'recipes',
        currentAtStart.recipes,
      ) as Record<string, CraftingRecipeDef>,
    };
    const normalizedSnapshot = JSON.stringify(normalized);
    try {
      const response = await fetch('/api/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tables: normalized, baseVersion: version }),
      });
      const result = (await response.json()) as SaveResponse;
      if (response.ok && result.ok) {
        const latest = tablesRef.current;
        let editedDuringSave = false;
        const merged: MutableTables = { ...latest };
        for (const tableKind of TABLE_KINDS) {
          if (JSON.stringify(latest[tableKind]) === rawSnapshot[tableKind]) {
            merged[tableKind] = normalized[tableKind] as Record<string, TableEntry>;
          } else {
            editedDuringSave = true;
          }
        }
        tablesRef.current = merged;
        setTables(merged);
        setSavedJson(normalizedSnapshot);
        if (editedDuringSave) {
          // 保留保存期间的新编辑与撤销历史，仅更新磁盘基线
          setNotice('已保存；保存期间的新编辑尚未保存');
        } else {
          setUndoStack([]);
          setRedoStack([]);
          setNotice(
            `已保存 ${TABLE_KINDS.map((tableKind) => TABLE_FILES[tableKind]).join(' / ')}`,
          );
        }
        setIssues([]);
        if (result.version) {
          setVersion(result.version);
        }
      } else if (response.status === 409 || result.conflict) {
        setIssues([
          `内容文件已被其它编辑器或标签页修改，请刷新后重试${
            result.currentVersion ? `（当前磁盘版本 ${result.currentVersion.slice(0, 12)}…）` : ''
          }`,
        ]);
      } else {
        setIssues(result.issues ?? ['保存失败']);
      }
    } catch (error) {
      setIssues([error instanceof Error ? error.message : '保存失败']);
    } finally {
      setSaving(false);
    }
  }, [saving, version]);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const focusExisting = useCallback((next: MutableTables, preferred: string): void => {
    if (next[kind][preferred]) {
      return;
    }
    const first = Object.keys(next[kind])[0] ?? '';
    setSelected(first);
    setIdDraft(first);
  }, [kind]);

  const undo = useCallback(() => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) {
      return;
    }
    const current = tablesRef.current;
    tablesRef.current = previous;
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack.slice(-49), current]);
    setTables(previous);
    focusExisting(previous, selected);
    setIssues([]);
    setNotice('已撤销');
  }, [focusExisting, selected, undoStack]);

  const redo = useCallback(() => {
    const next = redoStack[redoStack.length - 1];
    if (!next) {
      return;
    }
    const current = tablesRef.current;
    tablesRef.current = next;
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack.slice(-49), current]);
    setTables(next);
    focusExisting(next, selected);
    setIssues([]);
    setNotice('已重做');
  }, [focusExisting, redoStack, selected]);

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (modifier && key === 's') {
        event.preventDefault();
        if (!saving && clientIssues.length === 0) {
          void save();
        }
        return;
      }
      if (isEditableTarget(event.target) || !modifier) {
        return;
      }
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }
      if (key === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [clientIssues.length, redo, save, saving, undo]);

  const exportCsv = (): void => {
    if (!isCsvTableKind(kind)) {
      return;
    }
    const content = '\uFEFF' + toCsv(kind, entries);
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = TABLE_FILES[kind].replace('.json', '.csv');
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const renderField = (field: FieldDef) => {
    if (!entry || field.key === 'id') {
      return null;
    }
    const value = fieldValue(entry, field.key);

    if (field.type === 'boolean') {
      const defaultChecked = field.key === 'sellable' || field.key === 'stackable';
      let checked = value === undefined ? defaultChecked : value === true;
      if (field.key === 'curePoison' && kind === 'items') {
        const item = entry as ItemDef;
        checked = (item.curesStatuses ?? []).includes('poison') || value === true;
      }
      return (
        <label className="editor-check" key={field.key}>
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => updateField(field, event.target.checked)}
          />
          {field.label}
          {field.hint ? <small>{field.hint}</small> : null}
        </label>
      );
    }

    if (field.type === 'select') {
      return (
        <label key={field.key}>
          {field.label}
          <select
            className="editor-input"
            value={typeof value === 'string' ? value : ''}
            onChange={(event) => updateField(field, event.target.value)}
          >
            {field.optional ? (
              <option value="">{field.key === 'restock' ? '（默认 never）' : '（无）'}</option>
            ) : null}
            {field.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      );
    }

    if (field.type === 'textarea') {
      return (
        <label className="editor-field is-wide" key={field.key}>
          {field.label}
          <textarea
            className="editor-input"
            value={typeof value === 'string' ? value : ''}
            onChange={(event) => updateField(field, event.target.value)}
          />
        </label>
      );
    }

    return (
      <label key={field.key}>
        {field.label}
        <input
          className="editor-input"
          type={field.type === 'number' ? 'number' : 'text'}
          step={field.step}
          min={field.min}
          max={field.max}
          list={
            field.key === 'icon'
              ? 'data-icon-options'
              : field.key === 'sprite'
                ? 'data-sprite-options'
                : field.key === 'currencyItemId'
                  ? 'data-item-options'
                  : field.key === 'unlockFlag'
                    ? 'data-flag-options'
                    : field.key === 'stockGroup'
                      ? 'data-stock-group-options'
                      : undefined
          }
          value={value === undefined || value === null ? '' : String(value)}
          onChange={(event) => updateField(field, event.target.value)}
        />
      </label>
    );
  };

  const stats = ((entry as EnemyDef | ItemDef | undefined)?.stats ?? {}) as Partial<Stats>;
  const stockGroupOptions = [
    ...new Set(
      Object.values(tables.shops)
        .map((shopEntry) => (shopEntry as ShopDef).stockGroup?.trim())
        .filter((value): value is string => Boolean(value)),
    ),
  ].sort();

  return (
    <div className="editor-shell">
      <header className="editor-top">
        <div>
          <p className="editor-kicker">DATA TABLE EDITOR</p>
          <h1>数据表编辑器</h1>
          <p className="editor-muted">
            直接读写 items.json / skills.json / enemies.json / shops.json / recipes.json · 批量数值编辑 · CSV 差异合并 · 商店与配方编辑 · 引用分析 · 战斗预览 · Ctrl+Z/Ctrl+Y 撤销重做 · Ctrl+S 保存
          </p>
        </div>
        <div className="editor-actions">
          {dirty ? <span className="editor-dirty">未保存更改</span> : null}
          {notice ? <span className="editor-saved">{notice}</span> : null}
          <button
            type="button"
            className="editor-button"
            title="撤销 Ctrl+Z"
            disabled={undoStack.length === 0}
            onClick={undo}
          >
            ↶ 撤销
          </button>
          <button
            type="button"
            className="editor-button"
            title="重做 Ctrl+Shift+Z / Ctrl+Y"
            disabled={redoStack.length === 0}
            onClick={redo}
          >
            ↷ 重做
          </button>
          <button
            type="button"
            className="editor-button"
            onClick={() => {
              if (!dirty || window.confirm('有未保存更改，确定刷新页面吗？')) {
                window.location.reload();
              }
            }}
          >
            刷新
          </button>
          {view === 'table' ? (
            <>
              <button type="button" className="editor-button" onClick={addEntry}>
                新建{TABLE_LABELS[kind]}
              </button>
              {csvKind ? (
                <>
                  <button type="button" className="editor-button" onClick={exportCsv}>
                    导出 CSV
                  </button>
                  <label className="editor-button editor-file">
                    导入 CSV
                    <input
                      ref={fileInput}
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file) {
                          void prepareCsvImport(file);
                        }
                      }}
                    />
                  </label>
                </>
              ) : null}
            </>
          ) : null}
          <button
            type="button"
            className="editor-button is-primary"
            disabled={saving || clientIssues.length > 0}
            onClick={save}
          >
            {saving ? '保存中…' : '保存全部'}
          </button>
        </div>
      </header>

      <nav className="editor-tabs">
        {TABLE_KINDS.map((candidate) => (
          <button
            key={candidate}
            type="button"
            className={`editor-tab${view === 'table' && candidate === kind ? ' is-active' : ''}`}
            onClick={() => switchKind(candidate)}
          >
            {TABLE_LABELS[candidate]}
            <span className="editor-tab-count">{Object.keys(tables[candidate]).length}</span>
          </button>
        ))}
        <button
          type="button"
          className={`editor-tab${view === 'battle' ? ' is-active' : ''}`}
          onClick={() => {
            setView('battle');
            setSearch('');
            setIssues([]);
            setNotice('');
            setPendingCsv(null);
          }}
        >
          战斗预览
        </button>
      </nav>

      {shownIssues.length > 0 ? (
        <div className="editor-issues">
          <strong>需要处理（{shownIssues.length}）</strong>
          <ul>
            {shownIssues.slice(0, 12).map((issue, index) => (
              <li key={`${issue}-${index}`}>{issue}</li>
            ))}
            {shownIssues.length > 12 ? <li>…以及另外 {shownIssues.length - 12} 项</li> : null}
          </ul>
        </div>
      ) : null}

      {notice && !dirty ? <div className="editor-notice">{notice}</div> : null}

      {pendingCsv ? (
        <CsvImportPreview
          kind={pendingCsv.kind}
          fileName={pendingCsv.fileName}
          diff={pendingCsv.diff}
          mode={pendingCsv.mode}
          incomingCount={Object.keys(pendingCsv.incoming).length}
          onModeChange={(mode: CsvImportMode) =>
            setPendingCsv((current) => (current ? { ...current, mode } : current))
          }
          onApply={confirmCsvImport}
          onCancel={() => setPendingCsv(null)}
        />
      ) : null}

      {view === 'battle' ? (
        <BattlePreviewPanel tables={tables} />
      ) : (
      <div className="editor-body">
        <aside className="editor-list">
          <div className="editor-list-search">
            <input
              className="editor-input"
              placeholder={`搜索${TABLE_LABELS[kind]} ID / 名称`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {csvKind ? (
              <div className="editor-list-tools">
                <span>已选 {checkedEntries.length}</span>
                <button
                  type="button"
                  className="editor-mini-button"
                  disabled={visibleEntries.length === 0}
                  onClick={selectVisible}
                >
                  勾选筛选
                </button>
                <button
                  type="button"
                  className="editor-mini-button"
                  disabled={checkedEntries.length === 0}
                  onClick={() => setCheckedIds([])}
                >
                  清空
                </button>
              </div>
            ) : null}
          </div>
          {visibleEntries.map(([id, candidate]) => (
            <div
              key={id}
              className={`editor-list-item${id === selected ? ' is-active' : ''}`}
            >
              {csvKind ? (
                <input
                  type="checkbox"
                  className="editor-list-check"
                  checked={checkedSet.has(id)}
                  aria-label={`选择 ${id}`}
                  onChange={() => toggleChecked(id)}
                />
              ) : null}
              <button
                type="button"
                className="editor-list-main"
                onClick={() => selectEntry(id)}
              >
                <span className="editor-kind">{entryKindLabel(kind, candidate)}</span>
                <span>
                  <strong>{candidate.name || '未命名'}</strong>
                  <small>{id}</small>
                </span>
              </button>
            </div>
          ))}
          {visibleEntries.length === 0 ? (
            <p className="editor-empty">没有匹配的{TABLE_LABELS[kind]}</p>
          ) : null}
        </aside>

        <section className="editor-panel">
          {csvKind && checkedEntries.length > 0 ? (
            <BatchEditPanel
              kind={kind}
              entries={entries}
              checkedIds={checkedEntries}
              fieldKey={batchField}
              operation={batchOperation}
              valueInput={batchValue}
              round={batchRound}
              onFieldChange={setBatchField}
              onOperationChange={setBatchOperation}
              onValueChange={setBatchValue}
              onRoundChange={setBatchRound}
              onClearSelection={() => setCheckedIds([])}
              onApply={applyBatch}
            />
          ) : null}
          {!entry ? (
            <div className="editor-empty">选择或新建一条{TABLE_LABELS[kind]}数据</div>
          ) : (
            <>
              <div className="editor-card">
                <div className="editor-card-head">
                  <h2>
                    {TABLE_LABELS[kind]} · {entry.name || '未命名'}
                  </h2>
                  <div className="editor-card-head-tools">
                    <button type="button" className="editor-button" onClick={duplicateEntry}>
                      复制
                    </button>
                    <button
                      type="button"
                      className="editor-button is-danger"
                      onClick={deleteEntry}
                    >
                      删除
                    </button>
                  </div>
                </div>
                <label>
                  数据 ID
                  <div className="editor-inline">
                    <input
                      className="editor-input"
                      value={idDraft}
                      onChange={(event) => setIdDraft(event.target.value)}
                    />
                    <button
                      type="button"
                      className="editor-button"
                      disabled={!idDraft.trim() || idDraft.trim() === selected}
                      onClick={renameEntry}
                    >
                      应用 ID
                    </button>
                  </div>
                  <small className="editor-hint">
                    ID 是数据键；改名不会自动更新任务、成就、对话、商店、遭遇等数据表中的引用
                  </small>
                </label>
                <div className="editor-row">
                  {fields.filter((field) => field.key !== 'id').map(renderField)}
                </div>
              </div>

              <div className="editor-card">
                <div className="editor-card-head">
                  <h2>引用位置</h2>
                  <span className="editor-hint">{usages.length} 处</span>
                </div>
                {usages.length > 0 ? (
                  <ul className="usage-list">
                    {usages.map((usage, index) => {
                      const href = usageHref(usage);
                      return (
                        <li key={`${usage.label}-${index}`}>
                          {href ? (
                            <a href={href} target="_blank" rel="noreferrer">
                              {usage.label} ↗
                            </a>
                          ) : (
                            <span>{usage.label}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="editor-hint">
                    当前没有被任务、成就、商店、配方、对话或地图宝箱引用。
                  </p>
                )}
              </div>

              {kind === 'items' || kind === 'enemies' ? (
                <div className="editor-card">
                  <div className="editor-card-head">
                    <h2>{kind === 'items' ? '装备属性加成' : '基础属性'}</h2>
                    {kind === 'items' ? (
                      <button type="button" className="editor-button" onClick={clearItemStats}>
                        清空属性
                      </button>
                    ) : null}
                  </div>
                  <div className="editor-stats">
                    {STAT_KEYS.map((statKey) => (
                      <label key={statKey}>
                        {STAT_LABELS[statKey]}
                        <input
                          className="editor-input"
                          type="number"
                          min={0}
                          step={1}
                          value={stats[statKey] === undefined ? '' : String(stats[statKey])}
                          onChange={(event) => updateStat(statKey, event.target.value)}
                        />
                      </label>
                    ))}
                  </div>
                  {kind === 'items' ? (
                    <p className="editor-hint">仅武器 / 防具 / 饰品使用；其它类型留空即可。</p>
                  ) : null}
                </div>
              ) : null}

              {kind === 'items' ? (
                <div className="editor-card">
                  <h2>解除状态</h2>
                  <p className="editor-hint">勾选后，使用该物品会移除对应状态。</p>
                  <div className="editor-status-grid">
                    {effectiveReferences.statuses.map((status) => {
                      const item = entry as ItemDef;
                      const checked =
                        (item.curesStatuses ?? []).includes(status.id) ||
                        (status.id === 'poison' && item.curePoison === true);
                      return (
                        <label className="editor-check" key={status.id}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) =>
                              toggleCuresStatus(status.id, event.target.checked)
                            }
                          />
                          {status.name}
                          <small>{status.id}</small>
                        </label>
                      );
                    })}
                    {effectiveReferences.statuses.length === 0 ? (
                      <p className="editor-hint">内容包中没有状态定义。</p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {kind === 'skills' ? (
                <div className="editor-card">
                  <div className="editor-card-head">
                    <h2>附加状态</h2>
                    <button type="button" className="editor-button" onClick={addInflict}>
                      添加状态
                    </button>
                  </div>
                  <div className="editor-list-rows">
                    {inflicts.map((inflict, index) => (
                      <div className="editor-list-row" key={`${inflict.statusId}-${index}`}>
                        <label className="editor-grow">
                          状态
                          <select
                            className="editor-input"
                            value={inflict.statusId}
                            onChange={(event) =>
                              updateInflict(index, { statusId: event.target.value })
                            }
                          >
                            {effectiveReferences.statuses.map((status) => (
                              <option key={status.id} value={status.id}>
                                {status.name}（{status.id}）
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="editor-narrow">
                          概率
                          <input
                            className="editor-input"
                            type="number"
                            min={0}
                            max={1}
                            step={0.05}
                            value={inflict.chance === undefined ? '' : String(inflict.chance)}
                            onChange={(event) =>
                              updateInflict(index, {
                                chance: numberOrUndefined(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label className="editor-narrow">
                          持续
                          <input
                            className="editor-input"
                            type="number"
                            min={1}
                            step={1}
                            value={inflict.duration === undefined ? '' : String(inflict.duration)}
                            onChange={(event) =>
                              updateInflict(index, {
                                duration: numberOrUndefined(event.target.value),
                              })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          className="editor-icon-button is-danger"
                          onClick={() => removeInflict(index)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    {inflicts.length === 0 ? (
                      <p className="editor-hint">没有附加状态。</p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {kind === 'enemies' ? (
                <>
                  <div className="editor-card">
                    <div className="editor-card-head">
                      <h2>行动技能</h2>
                      <button type="button" className="editor-button" onClick={addAction}>
                        添加技能
                      </button>
                    </div>
                    <div className="editor-list-rows">
                      {actions.map((action, index) => (
                        <div className="editor-list-row" key={`${action.skillId}-${index}`}>
                          <label className="editor-grow">
                            技能
                            <select
                              className="editor-input"
                              value={action.skillId}
                              onChange={(event) =>
                                updateAction(index, { skillId: event.target.value })
                              }
                            >
                              {effectiveReferences.skills.map((skill) => (
                                <option key={skill.id} value={skill.id}>
                                  {skill.name}（{skill.id}）
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="editor-narrow">
                            权重
                            <input
                              className="editor-input"
                              type="number"
                              min={0.1}
                              step={0.1}
                              value={String(action.weight)}
                              onChange={(event) =>
                                updateAction(index, {
                                  weight: numberOrUndefined(event.target.value) ?? 0,
                                })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className="editor-icon-button is-danger"
                            onClick={() => removeAction(index)}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      {actions.length === 0 ? (
                        <p className="editor-hint">没有主动技能，敌人只会普通攻击。</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="editor-card">
                    <div className="editor-card-head">
                      <h2>战术阶段</h2>
                    </div>
                    <EnemyPhasesEditor
                      phases={(entry as EnemyDef).phases ?? []}
                      skills={effectiveReferences.skills}
                      onChange={(phases) =>
                        replaceEntry(withFieldValue(entry, 'phases', phases))
                      }
                    />
                  </div>

                  <div className="editor-card">
                    <div className="editor-card-head">
                      <h2>掉落物品</h2>
                      <button type="button" className="editor-button" onClick={addDrop}>
                        添加掉落
                      </button>
                    </div>
                    <div className="editor-list-rows">
                      {drops.map((drop, index) => (
                        <div className="editor-list-row" key={`${drop.itemId}-${index}`}>
                          <label className="editor-grow">
                            物品
                            <select
                              className="editor-input"
                              value={drop.itemId}
                              onChange={(event) =>
                                updateDrop(index, { itemId: event.target.value })
                              }
                            >
                              {effectiveReferences.items.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name}（{item.id}）
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="editor-narrow">
                            概率
                            <input
                              className="editor-input"
                              type="number"
                              min={0}
                              max={1}
                              step={0.05}
                              value={String(drop.chance)}
                              onChange={(event) =>
                                updateDrop(index, {
                                  chance: numberOrUndefined(event.target.value) ?? 0,
                                })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className="editor-icon-button is-danger"
                            onClick={() => removeDrop(index)}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      {drops.length === 0 ? (
                        <p className="editor-hint">没有掉落。</p>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : null}

              {kind === 'shops' ? (
                <>
                  {shopLegacyItemIds.length > 0 ? (
                    <div className="editor-notice">
                      检测到旧版 itemIds 字段，已按商品列表显示；保存时会自动转换为 items 列表并移除 itemIds。
                    </div>
                  ) : null}
                  <div className="editor-card">
                    <div className="editor-card-head">
                      <h2>商品列表</h2>
                      <span className="editor-hint">{shopItems.length} 项</span>
                    </div>
                    <ShopItemsEditor
                      items={shopItems}
                      references={effectiveReferences.items}
                      onChange={updateShopItems}
                    />
                    {shop?.stockGroup ? (
                      <p className="editor-hint">
                        共享库存组：{shop.stockGroup}（同组商店共用库存）
                      </p>
                    ) : null}
                  </div>
                </>
              ) : null}

              {kind === 'recipes' ? (
                <>
                  <div className="editor-card">
                    <div className="editor-card-head">
                      <h2>配方产物</h2>
                    </div>
                    <RecipeOutputEditor
                      output={recipeOutput}
                      references={effectiveReferences.items}
                      onChange={updateRecipeOutput}
                    />
                  </div>
                  <div className="editor-card">
                    <div className="editor-card-head">
                      <h2>所需材料</h2>
                      <span className="editor-hint">{recipeMaterials.length} 项</span>
                    </div>
                    <RecipeMaterialsEditor
                      materials={recipeMaterials}
                      references={effectiveReferences.items}
                      onChange={updateRecipeMaterials}
                    />
                  </div>
                </>
              ) : null}
            </>
          )}
        </section>
      </div>
      )}
      <datalist id="data-icon-options">
        {resources.icons.map((icon) => (
          <option key={icon} value={icon} />
        ))}
      </datalist>
      <datalist id="data-sprite-options">
        {resources.enemySprites.map((sprite) => (
          <option key={sprite} value={sprite} />
        ))}
      </datalist>
      <datalist id="data-item-options">
        {effectiveReferences.items.map((item) => (
          <option key={item.id} value={item.id} label={item.name} />
        ))}
      </datalist>
      <datalist id="data-flag-options">
        {(effectiveReferences.flags ?? []).map((flag) => (
          <option key={flag.id} value={flag.id} />
        ))}
      </datalist>
      <datalist id="data-stock-group-options">
        {stockGroupOptions.map((group) => (
          <option key={group} value={group} />
        ))}
      </datalist>
    </div>
  );
}
