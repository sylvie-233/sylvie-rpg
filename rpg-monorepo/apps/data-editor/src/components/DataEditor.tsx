'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  DropDef,
  EnemyActionDef,
  EnemyDef,
  EnemyPhaseDef,
  ItemDef,
  SkillDef,
  Stats,
  StatKey,
  StatusApplicationDef,
} from '@sylvie/types';

import {
  createEntry,
  FIELDS,
  fieldValue,
  fromCsv,
  ITEM_KIND_LABELS,
  normalizeEntries,
  SKILL_KIND_LABELS,
  SKILL_TARGET_LABELS,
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
import { usageHref } from '@/lib/editor-links';
import type {
  DataReferences,
  DataResources,
  DataTables,
  FieldDef,
  TableEntry,
  TableKind,
} from '@/lib/table-model';
import type { DataUsageIndex } from '@/lib/usage-index';

interface DataEditorProps {
  initialTables: DataTables;
  initialKind: TableKind;
  initialSelected: string;
  references: DataReferences;
  usageIndex: DataUsageIndex;
  resources: DataResources;
}

type MutableTables = Record<TableKind, Record<string, TableEntry>>;

function emptyStats(): Stats {
  return { maxHp: 0, maxMp: 0, attack: 0, defense: 0, magic: 0, spirit: 0, speed: 0, luck: 0 };
}

function defaultNewId(tables: MutableTables, kind: TableKind): string {
  const base = kind === 'items' ? 'new_item' : kind === 'skills' ? 'new_skill' : 'new_enemy';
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
  return (entry as EnemyDef).boss ? 'BOSS' : '普通';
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
  const emit = (next: EnemyPhaseDef[]): void => {
    onChange(next.length > 0 ? next : undefined);
  };
  const updatePhase = (index: number, patch: Partial<EnemyPhaseDef>): void => {
    emit(phases.map((phase, current) => (current === index ? { ...phase, ...patch } : phase)));
  };
  const addPhase = (): void => {
    emit([
      ...phases,
      {
        id: `phase_${phases.length + 1}`,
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
                  updatePhase(index, {
                    hpBelow: numberOrUndefined(event.target.value),
                  })
                }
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
  initialKind,
  initialSelected,
  references,
  usageIndex,
  resources,
}: DataEditorProps) {
  const [tables, setTables] = useState<MutableTables>(
    () => initialTables as unknown as MutableTables,
  );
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
  const clientIssues = useMemo(
    () => validateTables(tables as unknown as DataTables, references, resources),
    [tables, references, resources],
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
  };

  const addEntry = (): void => {
    const id = defaultNewId(tables, kind);
    const next = createEntry(kind, id);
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
        ? `\n该${TABLE_LABELS[kind]}仍被 ${usages.length} 处内容引用，删除后这些引用会失效。`
        : '';
    if (!window.confirm(`确定删除${TABLE_LABELS[kind]}「${entry.name}」吗？${usageHint}`)) {
      return;
    }
    const next = { ...entries };
    delete next[selected];
    const nextId = Object.keys(next)[0] ?? '';
    replaceKindEntries(next);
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
    const item = entry as ItemDef;
    const current = item.curesStatuses ?? [];
    const next = checked
      ? [...new Set([...current, statusId])]
      : current.filter((id) => id !== statusId);
    replaceEntry(
      withFieldValue(entry, 'curesStatuses', next.length > 0 ? next : undefined),
    );
  };

  const inflicts = (entry as SkillDef | undefined)?.inflicts ?? [];
  const actions = (entry as EnemyDef | undefined)?.actions ?? [];
  const drops = (entry as EnemyDef | undefined)?.drops ?? [];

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
    const statusId = references.statuses[0]?.id ?? '';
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
    const skillId = references.skills[0]?.id ?? '';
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
    const itemId = references.items[0]?.id ?? '';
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

  const save = useCallback(async (): Promise<void> => {
    setSaving(true);
    setNotice('');
    try {
      const normalized = {
        items: normalizeEntries('items', tables.items),
        skills: normalizeEntries('skills', tables.skills),
        enemies: normalizeEntries('enemies', tables.enemies),
      };
      const response = await fetch('/api/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tables: normalized }),
      });
      const result = (await response.json()) as { ok: boolean; issues?: string[] };
      if (result.ok) {
        setIssues([]);
        tablesRef.current = normalized as unknown as MutableTables;
        setTables(normalized as unknown as MutableTables);
        setUndoStack([]);
        setRedoStack([]);
        setSavedJson(JSON.stringify(normalized));
        setNotice('已保存 items.json / skills.json / enemies.json');
      } else {
        setIssues(result.issues ?? ['保存失败']);
      }
    } catch (error) {
      setIssues([error instanceof Error ? error.message : '保存失败']);
    } finally {
      setSaving(false);
    }
  }, [tables]);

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
    const content = '\uFEFF' + toCsv(kind, entries);
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = TABLE_FILES[kind].replace('.json', '.csv');
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const importCsv = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const result = fromCsv(kind, text);
      if (Object.keys(result.entries).length === 0) {
        setIssues([...result.issues, 'CSV 中没有可导入的记录']);
        return;
      }
      if (
        !window.confirm(
          `将用 CSV 中的 ${Object.keys(result.entries).length} 条记录替换当前「${TABLE_LABELS[kind]}」表，是否继续？`,
        )
      ) {
        return;
      }
      replaceKindEntries(result.entries);
      const first = Object.keys(result.entries)[0] ?? '';
      setSelected(first);
      setIdDraft(first);
      setIssues(result.issues);
      setNotice(`已导入 ${Object.keys(result.entries).length} 条记录（尚未保存）`);
    } catch (error) {
      setIssues([error instanceof Error ? error.message : '读取 CSV 失败']);
    }
  };

  const renderField = (field: FieldDef) => {
    if (!entry || field.key === 'id') {
      return null;
    }
    const value = fieldValue(entry, field.key);

    if (field.type === 'boolean') {
      const defaultChecked = field.key === 'sellable' || field.key === 'stackable';
      const checked = value === undefined ? defaultChecked : value === true;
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
            {field.optional ? <option value="">（无）</option> : null}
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
                : undefined
          }
          value={value === undefined || value === null ? '' : String(value)}
          onChange={(event) => updateField(field, event.target.value)}
        />
      </label>
    );
  };

  const stats = ((entry as EnemyDef | ItemDef | undefined)?.stats ?? {}) as Partial<Stats>;

  return (
    <div className="editor-shell">
      <header className="editor-top">
        <div>
          <p className="editor-kicker">DATA TABLE EDITOR</p>
          <h1>数据表编辑器</h1>
          <p className="editor-muted">
            直接读写 items.json / skills.json / enemies.json · CSV · 引用分析 · 战斗预览 · Ctrl+Z/Ctrl+Y 撤销重做 · Ctrl+S 保存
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
                      void importCsv(file);
                    }
                  }}
                />
              </label>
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
          </div>
          {visibleEntries.map(([id, candidate]) => (
            <button
              key={id}
              type="button"
              className={`editor-list-item${id === selected ? ' is-active' : ''}`}
              onClick={() => selectEntry(id)}
            >
              <span className="editor-kind">{entryKindLabel(kind, candidate)}</span>
              <span>
                <strong>{candidate.name || '未命名'}</strong>
                <small>{id}</small>
              </span>
            </button>
          ))}
          {visibleEntries.length === 0 ? (
            <p className="editor-empty">没有匹配的{TABLE_LABELS[kind]}</p>
          ) : null}
        </aside>

        <section className="editor-panel">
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
                    ID 是数据键；改名不会自动更新任务、商店、遭遇等数据表中的引用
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
                    {references.statuses.map((status) => {
                      const item = entry as ItemDef;
                      const checked = (item.curesStatuses ?? []).includes(status.id);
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
                    {references.statuses.length === 0 ? (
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
                            {references.statuses.map((status) => (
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
                              {references.skills.map((skill) => (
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
                      skills={references.skills}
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
                              {references.items.map((item) => (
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
    </div>
  );
}
