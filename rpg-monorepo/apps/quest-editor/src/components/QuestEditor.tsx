'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { QuestDef, QuestRequirement, QuestStageDef } from '@sylvie/types';

import { QuestFlowPanel } from '@/components/QuestFlowPanel';
import { QuestSimulator } from '@/components/QuestSimulator';
import { QuestTimelinePanel } from '@/components/QuestTimelinePanel';
import { enemyHref, itemHref } from '@/lib/editor-links';
import {
  collectFlowReferenceIssues,
  formatQuestReferenceImpact,
  getQuestReferenceImpact,
} from '@/lib/quest-flow';
import type { QuestFlowDiagnostic, QuestFlowIndex } from '@/lib/quest-flow';
import type { QuestTimelineReport } from '@/lib/quest-timeline';
import {
  augmentQuestReferences,
  createQuest,
  createStage,
  defaultRequirementLabel,
  duplicateStage,
  makeRequirement,
  moveStage,
  normalizeQuest,
  parseQuestImport,
  requirementDisplayLabel,
  requirementKind,
  reorderStage,
  STAGE_REQUIREMENT_KINDS,
  validateQuestMapIssues,
} from '@/lib/quest-model';
import type { QuestIssue, QuestReferences, StageRequirementKind } from '@/lib/quest-model';
import {
  createQuestHistory,
  pushQuestHistory,
  redoQuestHistory,
  undoQuestHistory,
} from '@/lib/quest-history';
import type { QuestHistorySnapshot, QuestHistoryState } from '@/lib/quest-history';
import {
  applyQuestEvent,
  createQuestSimState,
} from '@/lib/quest-simulator';
import type {
  QuestSimEventResult,
  QuestSimState,
} from '@/lib/quest-simulator';

interface QuestEditorProps {
  initialQuests: Record<string, QuestDef>;
  initialVersion: string;
  initialLoadIssues?: string[];
  initialLoadWarnings?: string[];
  references: QuestReferences;
  initialSelected?: string;
  flow: QuestFlowIndex;
  flowDiagnostics: QuestFlowDiagnostic[];
  timeline: QuestTimelineReport;
  projectName?: string;
  dataFilePath?: string;
}

interface SaveResponse {
  ok?: boolean;
  issues?: string[];
  warnings?: string[];
  version?: string;
  quests?: Record<string, QuestDef>;
  conflict?: boolean;
  currentVersion?: string;
}

interface MutationOptions {
  recordHistory?: boolean;
  clearFeedback?: boolean;
  syncIdDraft?: boolean;
}

function parseNumberInput(value: string, fallback: number): number {
  if (value.trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stageRequirement(stage: QuestStageDef): QuestRequirement | undefined {
  return stage.requirement;
}

function requirementValue(
  requirement: QuestRequirement | undefined,
  key: 'flag' | 'itemId' | 'enemyId' | 'label',
): string {
  if (!requirement) {
    return '';
  }
  if (key === 'label') {
    return requirement.label;
  }
  if (requirement.type === 'flag') {
    return key === 'flag' ? requirement.flag : '';
  }
  if (requirement.type === 'item') {
    return key === 'itemId' ? requirement.itemId : '';
  }
  return key === 'enemyId' ? requirement.enemyId : '';
}

function requirementPreviewText(
  requirement: QuestRequirement | undefined,
  references: QuestReferences,
): string {
  if (!requirement) {
    return '';
  }
  const kindLabel =
    STAGE_REQUIREMENT_KINDS.find((kind) => kind.value === requirement.type)?.label ??
    requirement.type;
  const display = requirementDisplayLabel(requirement, references);
  const resolved =
    requirement.type === 'item'
      ? references.items.find((item) => item.id === requirement.itemId)?.name
      : requirement.type === 'kill'
        ? references.enemies.find((enemy) => enemy.id === requirement.enemyId)?.name
        : undefined;
  const resolvedText = resolved && resolved !== display ? `（${resolved}）` : '';
  const countText =
    requirement.type === 'item' || requirement.type === 'kill'
      ? ` × ${requirement.count}`
      : '';
  return `${kindLabel} · ${display}${resolvedText}${countText}`;
}

export function QuestEditor({
  initialQuests,
  initialVersion,
  initialLoadIssues,
  initialLoadWarnings,
  references,
  initialSelected,
  flow,
  flowDiagnostics,
  timeline,
  projectName,
  dataFilePath = 'quests.json',
}: QuestEditorProps) {
  const initialSelectedId = initialSelected ?? Object.keys(initialQuests)[0] ?? '';
  const [quests, setQuests] = useState<Record<string, QuestDef>>(initialQuests);
  const questsRef = useRef<Record<string, QuestDef>>(initialQuests);
  const [selected, setSelected] = useState(initialSelectedId);
  const selectedRef = useRef(initialSelectedId);
  const [idDraft, setIdDraft] = useState(initialSelectedId);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'main' | 'side'>('all');
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initialQuests));
  const [baseVersion, setBaseVersion] = useState(initialVersion);
  const baseVersionRef = useRef(initialVersion);
  const [serverIssues, setServerIssues] = useState<string[]>(() => initialLoadIssues ?? []);
  const [serverWarnings, setServerWarnings] = useState<string[]>(
    () => initialLoadWarnings ?? [],
  );
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [conflictVersion, setConflictVersion] = useState<string | null>(null);
  const [history, setHistory] = useState<QuestHistoryState>(() => createQuestHistory());
  const [simState, setSimState] = useState<QuestSimState>(() => createQuestSimState());
  const simStateRef = useRef<QuestSimState>(simState);
  const [simLog, setSimLog] = useState<QuestSimEventResult[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const quest = quests[selected];
  const effectiveReferences = useMemo(
    () => augmentQuestReferences(references, quests),
    [references, quests],
  );
  const validationIssues = useMemo(
    () => validateQuestMapIssues(quests, effectiveReferences),
    [quests, effectiveReferences],
  );
  const localFlowIssues = useMemo(
    () => collectFlowReferenceIssues(quests, flow),
    [quests, flow],
  );
  const displayIssues = useMemo(() => {
    const merged = new Map<string, QuestIssue>();
    const add = (issue: QuestIssue): void => {
      const existing = merged.get(issue.message);
      if (!existing || (existing.severity === 'warning' && issue.severity === 'error')) {
        merged.set(issue.message, issue);
      }
    };
    for (const issue of serverIssues) {
      add({ severity: 'error', message: issue });
    }
    for (const warning of serverWarnings) {
      add({ severity: 'warning', message: warning });
    }
    for (const issue of validationIssues) {
      add(issue);
    }
    for (const issue of localFlowIssues) {
      add({ severity: issue.severity, message: issue.message });
    }
    return [...merged.values()].sort((left, right) => {
      if (left.severity === right.severity) {
        return 0;
      }
      return left.severity === 'error' ? -1 : 1;
    });
  }, [localFlowIssues, serverIssues, serverWarnings, validationIssues]);
  const errorCount = displayIssues.filter((issue) => issue.severity === 'error').length;
  const warningCount = displayIssues.length - errorCount;
  const dirty = useMemo(() => JSON.stringify(quests) !== savedJson, [quests, savedJson]);
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const visibleQuests = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return Object.entries(quests)
      .filter(([id, entry]) => {
        if (kindFilter !== 'all' && entry.kind !== kindFilter) {
          return false;
        }
        if (!keyword) {
          return true;
        }
        return (
          id.toLowerCase().includes(keyword) ||
          entry.title.toLowerCase().includes(keyword) ||
          entry.summary.toLowerCase().includes(keyword)
        );
      })
      .sort(([, a], [, b]) => a.title.localeCompare(b.title, 'zh-CN'));
  }, [kindFilter, quests, search]);

  const draftId = idDraft.trim();
  const renameImpact = useMemo(() => {
    if (!selected || !draftId || draftId === selected) {
      return null;
    }
    return getQuestReferenceImpact(selected, flow);
  }, [draftId, flow, selected]);
  const selectedImpact = useMemo(
    () => (selected ? getQuestReferenceImpact(selected, flow) : null),
    [flow, selected],
  );

  const clearFeedback = useCallback((): void => {
    setServerIssues([]);
    setServerWarnings([]);
    setNotice('');
    setConflictVersion(null);
  }, []);

  const applyMutation = useCallback(
    (
      nextQuests: Record<string, QuestDef>,
      nextSelected: string,
      options: MutationOptions = {},
    ): void => {
      if (options.recordHistory ?? true) {
        const snapshot: QuestHistorySnapshot = {
          quests: questsRef.current,
          selected: selectedRef.current,
        };
        setHistory((current) => pushQuestHistory(current, snapshot));
      }
      const previousSelected = selectedRef.current;
      questsRef.current = nextQuests;
      selectedRef.current = nextSelected;
      setQuests(nextQuests);
      setSelected(nextSelected);
      if (options.syncIdDraft || nextSelected !== previousSelected) {
        setIdDraft(nextSelected);
      }
      if (options.clearFeedback ?? true) {
        clearFeedback();
      }
    },
    [clearFeedback],
  );

  const restoreSnapshot = useCallback(
    (snapshot: QuestHistorySnapshot): void => {
      const nextQuests = snapshot.quests;
      const nextSelected = nextQuests[snapshot.selected]
        ? snapshot.selected
        : (Object.keys(nextQuests)[0] ?? '');
      questsRef.current = nextQuests;
      selectedRef.current = nextSelected;
      setQuests(nextQuests);
      setSelected(nextSelected);
      setIdDraft(nextSelected);
      clearFeedback();
    },
    [clearFeedback],
  );

  const undo = useCallback((): void => {
    const result = undoQuestHistory(history, {
      quests: questsRef.current,
      selected: selectedRef.current,
    });
    if (!result) {
      return;
    }
    setHistory(result.history);
    restoreSnapshot(result.snapshot);
  }, [history, restoreSnapshot]);

  const redo = useCallback((): void => {
    const result = redoQuestHistory(history, {
      quests: questsRef.current,
      selected: selectedRef.current,
    });
    if (!result) {
      return;
    }
    setHistory(result.history);
    restoreSnapshot(result.snapshot);
  }, [history, restoreSnapshot]);

  const updateQuest = (patch: Partial<QuestDef>): void => {
    const currentId = selectedRef.current;
    const currentQuest = questsRef.current[currentId];
    if (!currentQuest) {
      return;
    }
    const next = {
      ...questsRef.current,
      [currentId]: { ...currentQuest, ...patch },
    };
    applyMutation(next, currentId);
  };

  const updateStage = (index: number, patch: Partial<QuestStageDef>): void => {
    const currentId = selectedRef.current;
    const currentQuest = questsRef.current[currentId];
    if (!currentQuest) {
      return;
    }
    const nextStages = currentQuest.stages.map((stage, stageIndex) =>
      stageIndex === index ? { ...stage, ...patch } : stage,
    );
    const next = {
      ...questsRef.current,
      [currentId]: { ...currentQuest, stages: nextStages },
    };
    applyMutation(next, currentId);
  };

  const selectQuest = (id: string): void => {
    selectedRef.current = id;
    setSelected(id);
    setIdDraft(id);
    clearFeedback();
  };

  const addQuest = (): void => {
    const current = questsRef.current;
    let id = 'new_quest';
    let suffix = 2;
    while (current[id]) {
      id = `new_quest_${suffix}`;
      suffix += 1;
    }
    const next = { ...current, [id]: createQuest(id) };
    applyMutation(next, id, { syncIdDraft: true });
  };

  const duplicateQuest = (): void => {
    const currentId = selectedRef.current;
    const currentQuest = questsRef.current[currentId];
    if (!currentQuest) {
      return;
    }
    let id = `${currentId}_copy`;
    let suffix = 2;
    while (questsRef.current[id]) {
      id = `${currentId}_copy_${suffix}`;
      suffix += 1;
    }
    const copy: QuestDef = {
      ...structuredClone(currentQuest),
      id,
      title: `${currentQuest.title}（副本）`,
    };
    applyMutation({ ...questsRef.current, [id]: copy }, id, { syncIdDraft: true });
  };

  const downloadJson = (): void => {
    const normalized = Object.fromEntries(
      Object.entries(questsRef.current).map(([id, entry]) => [
        id,
        normalizeQuest(id, entry),
      ]),
    );
    const blob = new Blob([`${JSON.stringify(normalized, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'quests.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice('已导出 quests.json');
  };

  const importJson = async (file: File): Promise<void> => {
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text()) as unknown;
    } catch (error) {
      setServerIssues([
        `JSON 解析失败：${error instanceof Error ? error.message : '格式错误'}`,
      ]);
      setServerWarnings([]);
      setNotice('');
      setConflictVersion(null);
      return;
    }
    if (dirty && !window.confirm('导入会替换当前所有任务，确定继续？')) {
      return;
    }
    const parsed = parseQuestImport(raw);
    const ids = Object.keys(parsed.quests);
    if (ids.length === 0) {
      setServerIssues(
        parsed.issues.length > 0 ? parsed.issues : ['导入失败：没有可导入的任务'],
      );
      setServerWarnings(parsed.warnings);
      setNotice('');
      setConflictVersion(null);
      return;
    }
    applyMutation(parsed.quests, ids[0] ?? '', { syncIdDraft: true });
    setServerIssues(parsed.issues);
    setServerWarnings(parsed.warnings);
    setNotice(`已导入 ${ids.length} 个任务（尚未保存）`);
  };

  const deleteQuest = (): void => {
    const currentId = selectedRef.current;
    const currentQuest = questsRef.current[currentId];
    if (!currentQuest) {
      return;
    }
    const impact = getQuestReferenceImpact(currentId, flow);
    const summary = formatQuestReferenceImpact(impact, 5);
    const questCount = Object.keys(questsRef.current).length;
    const firstMessage =
      impact.total > 0
        ? `确定删除任务「${currentQuest.title || currentId}」吗？\n\n以下内容仍引用该任务（共 ${impact.total} 处）：\n${summary}\n\n删除后这些引用会变成悬空引用；保存会被服务端阻止，直到在对应编辑器中同步引用。`
        : `确定删除任务「${currentQuest.title || currentId}」吗？${questCount === 1 ? '\n\n这是最后一个任务，删除后需新建任务才能保存。' : ''}`;
    if (!window.confirm(firstMessage)) {
      return;
    }
    if (impact.total > 0) {
      const second = window.confirm(
        `二次确认：任务「${currentId}」仍被 ${impact.total} 处内容引用，删除将使这些引用失效。\n\n${summary}\n\n仍要删除吗？`,
      );
      if (!second) {
        return;
      }
    }
    const next = { ...questsRef.current };
    delete next[currentId];
    const nextId = Object.keys(next)[0] ?? '';
    applyMutation(next, nextId, { syncIdDraft: true });
  };

  const renameQuest = (): void => {
    const currentId = selectedRef.current;
    const currentQuest = questsRef.current[currentId];
    if (!currentQuest) {
      return;
    }
    const nextId = idDraft.trim();
    if (!nextId || nextId === currentId) {
      return;
    }
    if (!/^[a-z0-9_-]+$/i.test(nextId)) {
      setServerIssues(['任务 ID 只能包含字母、数字、下划线与短横线']);
      setNotice('');
      return;
    }
    if (questsRef.current[nextId]) {
      setServerIssues([`任务 ID 已存在：${nextId}`]);
      setNotice('');
      return;
    }
    const impact = getQuestReferenceImpact(currentId, flow);
    if (impact.total > 0) {
      const summary = formatQuestReferenceImpact(impact, 5);
      const confirmed = window.confirm(
        `任务 ID 将从「${currentId}」改为「${nextId}」。\n\n以下内容仍引用旧 ID（共 ${impact.total} 处）：\n${summary}\n\n这些引用不会自动更新；保存前需在对话/成就/遭遇/演出/伙伴/初始配置中手动同步，否则保存会被阻止。确定继续改名吗？`,
      );
      if (!confirmed) {
        return;
      }
    }
    const next: Record<string, QuestDef> = {};
    for (const [id, entry] of Object.entries(questsRef.current)) {
      if (id === currentId) {
        next[nextId] = { ...entry, id: nextId };
      } else {
        next[id] = entry;
      }
    }
    applyMutation(next, nextId, { syncIdDraft: true });
  };

  const save = useCallback(async (): Promise<void> => {
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setNotice('');
    setServerIssues([]);
    setServerWarnings([]);
    setConflictVersion(null);
    const rawSnapshot = questsRef.current;
    const rawSnapshotJson = JSON.stringify(rawSnapshot);
    const versionAtStart = baseVersionRef.current;
    try {
      const response = await fetch('/api/quests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quests: rawSnapshot, baseVersion: versionAtStart }),
      });
      let result: SaveResponse;
      try {
        result = (await response.json()) as SaveResponse;
      } catch {
        throw new Error(`服务器返回异常（HTTP ${response.status}）`);
      }
      if (response.status === 409 || result.conflict) {
        setConflictVersion(result.currentVersion ?? null);
        setServerIssues(
          result.issues && result.issues.length > 0
            ? result.issues
            : ['内容文件已被其它编辑器或标签页修改，请刷新后重试'],
        );
        setServerWarnings(result.warnings ?? []);
        setNotice('');
        return;
      }
      if (!response.ok || !result.ok || typeof result.version !== 'string') {
        setServerIssues(
          result.issues && result.issues.length > 0
            ? result.issues
            : [`保存失败（HTTP ${response.status}）`],
        );
        setServerWarnings(result.warnings ?? []);
        setNotice('');
        return;
      }
      const normalizedQuests =
        result.quests ??
        Object.fromEntries(
          Object.entries(rawSnapshot).map(([id, entry]) => [
            id,
            normalizeQuest(id, entry),
          ]),
        );
      const savedVersion = result.version;
      baseVersionRef.current = savedVersion;
      setBaseVersion(savedVersion);
      setSavedJson(JSON.stringify(normalizedQuests));
      setServerIssues([]);
      setServerWarnings(result.warnings ?? []);
      setConflictVersion(null);
      setHistory((current) => ({ ...current, future: [] }));
      if (JSON.stringify(questsRef.current) === rawSnapshotJson) {
        const normalizedJson = JSON.stringify(normalizedQuests);
        if (normalizedJson !== rawSnapshotJson) {
          const nextSelected = normalizedQuests[selectedRef.current]
            ? selectedRef.current
            : (Object.keys(normalizedQuests)[0] ?? '');
          questsRef.current = normalizedQuests;
          selectedRef.current = nextSelected;
          setQuests(normalizedQuests);
          setSelected(nextSelected);
          setIdDraft(nextSelected);
        }
        setNotice('已保存到 quests.json');
      } else {
        setNotice('已保存当前快照；保存期间的后续编辑仍未保存');
      }
    } catch (error) {
      setServerIssues([error instanceof Error ? error.message : '保存失败']);
      setServerWarnings([]);
      setNotice('');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, []);

  const refreshPage = (): void => {
    if (!dirty || window.confirm('有未保存更改，确定刷新页面吗？')) {
      window.location.reload();
    }
  };

  const dispatchSimEvent = useCallback(
    (event: { type: string; questId?: string; source?: string }): void => {
      const result = applyQuestEvent(
        simStateRef.current,
        questsRef.current,
        event,
        references,
      );
      simStateRef.current = result.state;
      setSimState(result.state);
      setSimLog((current) => [result, ...current].slice(0, 20));
    },
    [references],
  );

  const updateSimState = useCallback((next: QuestSimState): void => {
    simStateRef.current = next;
    setSimState(next);
  }, []);

  const resetSimulator = useCallback((): void => {
    const next = createQuestSimState();
    simStateRef.current = next;
    setSimState(next);
    setSimLog([]);
  }, []);

  const handleFlowTrigger = useCallback(
    (
      eventType: 'startQuest' | 'advanceQuest' | 'completeQuest',
      source: string,
    ): void => {
      dispatchSimEvent({
        type: eventType,
        questId: selectedRef.current,
        source,
      });
    },
    [dispatchSimEvent],
  );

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

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey)) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        if (!savingRef.current) {
          void save();
        }
        return;
      }
      const target = event.target;
      const editing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (editing) {
        return;
      }
      if (key === 'z' && event.shiftKey) {
        event.preventDefault();
        redo();
      } else if (key === 'z') {
        event.preventDefault();
        undo();
      } else if (key === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [redo, save, undo]);

  const changeRequirement = (index: number, kind: StageRequirementKind): void => {
    updateStage(index, { requirement: makeRequirement(kind) });
  };

  const updateFlagValue = (
    index: number,
    requirement: Extract<QuestRequirement, { type: 'flag' }>,
    flag: string,
  ): void => {
    const previousAuto = requirement.flag;
    const label =
      !requirement.label.trim() || requirement.label === previousAuto
        ? flag
        : requirement.label;
    updateStage(index, { requirement: { ...requirement, flag, label } });
  };

  const updateItemValue = (
    index: number,
    requirement: Extract<QuestRequirement, { type: 'item' }>,
    itemId: string,
  ): void => {
    const previousAuto = defaultRequirementLabel(requirement, references);
    const name = references.items.find((item) => item.id === itemId)?.name ?? '';
    const label =
      !requirement.label.trim() || requirement.label === previousAuto
        ? name
        : requirement.label;
    updateStage(index, { requirement: { ...requirement, itemId, label } });
  };

  const updateEnemyValue = (
    index: number,
    requirement: Extract<QuestRequirement, { type: 'kill' }>,
    enemyId: string,
  ): void => {
    const previousAuto = defaultRequirementLabel(requirement, references);
    const name = references.enemies.find((enemy) => enemy.id === enemyId)?.name ?? '';
    const label =
      !requirement.label.trim() || requirement.label === previousAuto
        ? name
        : requirement.label;
    updateStage(index, { requirement: { ...requirement, enemyId, label } });
  };

  return (
    <div className="editor-shell">
      <header className="editor-top">
        <div>
          <p className="editor-kicker">
            QUEST EDITOR{projectName ? ` · ${projectName}` : ''}
          </p>
          <h1>任务编辑器</h1>
          <p className="editor-muted">
            直接读写 {dataFilePath} · 阶段 / 目标 / 奖励 · 引用可跳转数据表 · Ctrl+S 保存 · 版本{' '}
            {baseVersion.slice(0, 8)}
          </p>
        </div>
        <div className="editor-actions">
          {dirty ? <span className="editor-dirty">未保存更改</span> : null}
          {notice ? <span className="editor-saved">{notice}</span> : null}
          <button
            type="button"
            className="editor-button"
            disabled={!canUndo}
            title="撤销（Ctrl+Z；输入框内保留原生撤销）"
            onClick={undo}
          >
            撤销
          </button>
          <button
            type="button"
            className="editor-button"
            disabled={!canRedo}
            title="重做（Ctrl+Shift+Z / Ctrl+Y）"
            onClick={redo}
          >
            重做
          </button>
          <button type="button" className="editor-button" onClick={refreshPage}>
            刷新
          </button>
          <button type="button" className="editor-button" onClick={downloadJson}>
            导出 JSON
          </button>
          <label className="editor-button editor-file">
            导入 JSON
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) {
                  void importJson(file);
                }
              }}
            />
          </label>
          <button type="button" className="editor-button" onClick={addQuest}>
            新建任务
          </button>
          <button
            type="button"
            className="editor-button is-primary"
            disabled={saving}
            onClick={() => void save()}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </header>

      {conflictVersion ? (
        <div className="editor-conflict">
          <div>
            <strong>保存冲突</strong>
            <p>
              {dataFilePath} 已被其它编辑器或标签页修改（磁盘版本{' '}
              {conflictVersion.slice(0, 8)}）。请刷新页面读取最新内容后重新编辑，避免覆盖他人修改。
            </p>
          </div>
          <button type="button" className="editor-button is-primary" onClick={refreshPage}>
            刷新页面
          </button>
        </div>
      ) : null}

      {displayIssues.length > 0 ? (
        <div className="editor-issues">
          <strong>
            需要处理（{errorCount} 个错误
            {warningCount > 0 ? ` · ${warningCount} 个警告` : ''}）
          </strong>
          <ul>
            {displayIssues.map((issue) => (
              <li key={`${issue.severity}-${issue.message}`} className={`is-${issue.severity}`}>
                <span>{issue.severity === 'error' ? '错误' : '警告'}</span>
                {issue.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="editor-body">
        <aside className="editor-list">
          <div className="editor-list-search">
            <input
              className="editor-input"
              placeholder="搜索任务 ID / 标题 / 简介"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="editor-filter-row">
              {(
                [
                  ['all', '全部'],
                  ['main', '主线'],
                  ['side', '支线'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`editor-filter-chip${kindFilter === value ? ' is-active' : ''}`}
                  onClick={() => setKindFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {visibleQuests.map(([id, entry]) => (
            <button
              type="button"
              key={id}
              className={`editor-list-item ${id === selected ? 'is-active' : ''}`}
              onClick={() => selectQuest(id)}
            >
              <span className={`editor-kind ${entry.kind}`}>
                {entry.kind === 'main' ? '主线' : '支线'}
              </span>
              <span>
                <strong>{entry.title || id}</strong>
                <small>
                  {id} · {entry.stages.length} 阶段
                </small>
              </span>
            </button>
          ))}
          {visibleQuests.length === 0 ? (
            <p className="editor-empty">没有匹配的任务。</p>
          ) : null}
        </aside>

        <main className="editor-panel">
          {quest ? (
            <>
              <section className="editor-card">
                <div className="editor-row">
                  <label>
                    任务 ID
                    <span className="editor-inline">
                      <input
                        className="editor-input"
                        value={idDraft}
                        onChange={(event) => setIdDraft(event.target.value)}
                      />
                      <button type="button" className="editor-button" onClick={renameQuest}>
                        应用 ID
                      </button>
                    </span>
                  </label>
                  <label>
                    类型
                    <select
                      className="editor-input"
                      value={quest.kind}
                      onChange={(event) =>
                        updateQuest({ kind: event.target.value === 'main' ? 'main' : 'side' })
                      }
                    >
                      <option value="main">主线</option>
                      <option value="side">支线</option>
                    </select>
                  </label>
                </div>
                {renameImpact ? (
                  <div
                    className={`rename-impact${renameImpact.total > 0 ? ' has-refs' : ''}`}
                  >
                    <strong>
                      {renameImpact.total > 0
                        ? `改名影响：旧 ID「${selected}」仍被 ${renameImpact.total} 处内容引用`
                        : `改名影响：旧 ID「${selected}」未被其它内容引用`}
                    </strong>
                    {renameImpact.total > 0 ? (
                      <pre>{formatQuestReferenceImpact(renameImpact, 8)}</pre>
                    ) : null}
                  </div>
                ) : null}
                <label>
                  标题
                  <input
                    className="editor-input"
                    value={quest.title}
                    onChange={(event) => updateQuest({ title: event.target.value })}
                  />
                </label>
                <label>
                  简介
                  <textarea
                    className="editor-input"
                    rows={3}
                    value={quest.summary}
                    onChange={(event) => updateQuest({ summary: event.target.value })}
                  />
                </label>
              </section>

              <section className="editor-card">
                <div className="editor-card-head">
                  <h2>阶段</h2>
                  <button
                    type="button"
                    className="editor-button"
                    onClick={() => updateQuest({ stages: [...quest.stages, createStage()] })}
                  >
                    添加阶段
                  </button>
                </div>
                <div className="editor-stages">
                  {quest.stages.map((stage, index) => {
                    const requirement = stageRequirement(stage);
                    const kind = requirementKind(requirement);
                    return (
                      <div
                        className="editor-stage"
                        key={index}
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = 'move';
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          const from = Number(event.dataTransfer.getData('text/plain'));
                          if (Number.isInteger(from)) {
                            updateQuest({ stages: reorderStage(quest.stages, from, index) });
                          }
                        }}
                      >
                        <div className="editor-stage-head">
                          <span
                            className="editor-stage-handle"
                            draggable
                            title="拖拽调整阶段顺序"
                            onDragStart={(event) => {
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setData('text/plain', String(index));
                            }}
                          >
                            ⋮⋮
                          </span>
                          <strong>阶段 {index + 1}</strong>
                          <div className="editor-stage-tools">
                            <button
                              type="button"
                              className="editor-icon-button"
                              title="复制阶段"
                              onClick={() =>
                                updateQuest({ stages: duplicateStage(quest.stages, index) })
                              }
                            >
                              ⧉
                            </button>
                            <button
                              type="button"
                              className="editor-icon-button"
                              disabled={index === 0}
                              onClick={() =>
                                updateQuest({ stages: moveStage(quest.stages, index, -1) })
                              }
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="editor-icon-button"
                              disabled={index === quest.stages.length - 1}
                              onClick={() =>
                                updateQuest({ stages: moveStage(quest.stages, index, 1) })
                              }
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              className="editor-icon-button is-danger"
                              disabled={quest.stages.length <= 1}
                              onClick={() =>
                                updateQuest({
                                  stages: quest.stages.filter(
                                    (_, stageIndex) => stageIndex !== index,
                                  ),
                                })
                              }
                            >
                              ×
                            </button>
                          </div>
                        </div>
                        <label>
                          目标文本
                          <input
                            className="editor-input"
                            value={stage.objective}
                            onChange={(event) =>
                              updateStage(index, { objective: event.target.value })
                            }
                          />
                        </label>
                        <div className="editor-row">
                          <label>
                            目标条件
                            <select
                              className="editor-input"
                              value={kind}
                              onChange={(event) =>
                                changeRequirement(
                                  index,
                                  event.target.value as StageRequirementKind,
                                )
                              }
                            >
                              {STAGE_REQUIREMENT_KINDS.map((entry) => (
                                <option key={entry.value} value={entry.value}>
                                  {entry.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            条件说明
                            <input
                              className="editor-input"
                              list="requirement-labels"
                              placeholder={
                                requirement
                                  ? defaultRequirementLabel(requirement, references)
                                  : ''
                              }
                              value={requirementValue(requirement, 'label')}
                              onChange={(event) =>
                                updateStage(index, {
                                  requirement: requirement
                                    ? { ...requirement, label: event.target.value }
                                    : undefined,
                                })
                              }
                              disabled={!requirement}
                            />
                          </label>
                        </div>
                        {requirement?.type === 'flag' ? (
                          <label>
                            旗帜
                            <input
                              className="editor-input"
                              list="quest-flags"
                              value={requirement.flag}
                              onChange={(event) =>
                                updateFlagValue(index, requirement, event.target.value)
                              }
                            />
                          </label>
                        ) : null}
                        {requirement?.type === 'item' ? (
                          <div className="editor-row">
                            <label>
                              物品
                              <input
                                className="editor-input"
                                list="quest-items"
                                value={requirement.itemId}
                                onChange={(event) =>
                                  updateItemValue(index, requirement, event.target.value)
                                }
                              />
                              {requirement.itemId ? (
                                <a
                                  className="editor-link"
                                  href={itemHref(requirement.itemId)}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  在数据表中查看 ↗
                                </a>
                              ) : null}
                            </label>
                            <label>
                              数量
                              <input
                                className="editor-input"
                                type="number"
                                min={1}
                                step={1}
                                value={requirement.count}
                                onChange={(event) =>
                                  updateStage(index, {
                                    requirement: {
                                      ...requirement,
                                      count: parseNumberInput(event.target.value, 1),
                                    },
                                  })
                                }
                              />
                            </label>
                          </div>
                        ) : null}
                        {requirement?.type === 'kill' ? (
                          <div className="editor-row">
                            <label>
                              敌人
                              <input
                                className="editor-input"
                                list="quest-enemies"
                                value={requirement.enemyId}
                                onChange={(event) =>
                                  updateEnemyValue(index, requirement, event.target.value)
                                }
                              />
                              {requirement.enemyId ? (
                                <a
                                  className="editor-link"
                                  href={enemyHref(requirement.enemyId)}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  在数据表中查看 ↗
                                </a>
                              ) : null}
                            </label>
                            <label>
                              数量
                              <input
                                className="editor-input"
                                type="number"
                                min={1}
                                step={1}
                                value={requirement.count}
                                onChange={(event) =>
                                  updateStage(index, {
                                    requirement: {
                                      ...requirement,
                                      count: parseNumberInput(event.target.value, 1),
                                    },
                                  })
                                }
                              />
                            </label>
                          </div>
                        ) : null}
                        <div className="editor-row">
                          <label>
                            地图目标（可选）
                            <select
                              className="editor-input"
                              value={stage.marker?.mapId ?? ''}
                              onChange={(event) => {
                                const mapId = event.target.value;
                                if (!mapId) {
                                  updateStage(index, { marker: undefined });
                                  return;
                                }
                                updateStage(index, {
                                  marker: {
                                    mapId,
                                    x: stage.marker?.x ?? 0,
                                    y: stage.marker?.y ?? 0,
                                    ...(stage.marker?.label
                                      ? { label: stage.marker.label }
                                      : {}),
                                  },
                                });
                              }}
                            >
                              <option value="">不显示地图标记</option>
                              {(references.maps ?? []).map((map) => (
                                <option key={map.id} value={map.id}>
                                  {map.name}（{map.id} · {map.width}×{map.height}）
                                </option>
                              ))}
                            </select>
                          </label>
                          {stage.marker ? (
                            <>
                              <label>
                                目标 X 格
                                <input
                                  className="editor-input"
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={stage.marker.x}
                                  onChange={(event) =>
                                    updateStage(index, {
                                      marker: {
                                        ...stage.marker!,
                                        x: parseNumberInput(event.target.value, 0),
                                      },
                                    })
                                  }
                                />
                              </label>
                              <label>
                                目标 Y 格
                                <input
                                  className="editor-input"
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={stage.marker.y}
                                  onChange={(event) =>
                                    updateStage(index, {
                                      marker: {
                                        ...stage.marker!,
                                        y: parseNumberInput(event.target.value, 0),
                                      },
                                    })
                                  }
                                />
                              </label>
                              <label>
                                标记说明（可选）
                                <input
                                  className="editor-input"
                                  value={stage.marker.label ?? ''}
                                  onChange={(event) => {
                                    const label = event.target.value;
                                    updateStage(index, {
                                      marker: {
                                        ...stage.marker!,
                                        ...(label.trim() ? { label } : { label: undefined }),
                                      },
                                    });
                                  }}
                                />
                              </label>
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="editor-card">
                <h2>奖励</h2>
                <div className="editor-row">
                  <label>
                    金币
                    <input
                      className="editor-input"
                      type="number"
                      min={0}
                      step={1}
                      value={quest.rewards?.gold ?? 0}
                      onChange={(event) =>
                        updateQuest({
                          rewards: {
                            ...quest.rewards,
                            gold: parseNumberInput(event.target.value, 0),
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    经验
                    <input
                      className="editor-input"
                      type="number"
                      min={0}
                      step={1}
                      value={quest.rewards?.exp ?? 0}
                      onChange={(event) =>
                        updateQuest({
                          rewards: {
                            ...quest.rewards,
                            exp: parseNumberInput(event.target.value, 0),
                          },
                        })
                      }
                    />
                  </label>
                </div>
                <div className="editor-items">
                  {(quest.rewards?.items ?? []).map((item, index) => (
                    <div className="editor-item-row" key={index}>
                      <input
                        className="editor-input"
                        list="quest-items"
                        placeholder="itemId"
                        value={item.itemId}
                        onChange={(event) =>
                          updateQuest({
                            rewards: {
                              ...quest.rewards,
                              items: (quest.rewards?.items ?? []).map((entry, itemIndex) =>
                                itemIndex === index
                                  ? { ...entry, itemId: event.target.value }
                                  : entry,
                              ),
                            },
                          })
                        }
                      />
                      <input
                        className="editor-input is-number"
                        type="number"
                        min={1}
                        step={1}
                        value={item.count}
                        onChange={(event) =>
                          updateQuest({
                            rewards: {
                              ...quest.rewards,
                              items: (quest.rewards?.items ?? []).map((entry, itemIndex) =>
                                itemIndex === index
                                  ? {
                                      ...entry,
                                      count: parseNumberInput(event.target.value, 1),
                                    }
                                  : entry,
                              ),
                            },
                          })
                        }
                      />
                      {item.itemId ? (
                        <a
                          className="editor-link"
                          href={itemHref(item.itemId)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          查看
                        </a>
                      ) : null}
                      <button
                        type="button"
                        className="editor-icon-button is-danger"
                        onClick={() =>
                          updateQuest({
                            rewards: {
                              ...quest.rewards,
                              items: (quest.rewards?.items ?? []).filter(
                                (_, itemIndex) => itemIndex !== index,
                              ),
                            },
                          })
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="editor-button"
                    onClick={() =>
                      updateQuest({
                        rewards: {
                          ...quest.rewards,
                          items: [...(quest.rewards?.items ?? []), { itemId: '', count: 1 }],
                        },
                      })
                    }
                  >
                    添加奖励物品
                  </button>
                </div>
              </section>

              <section className="editor-card quest-preview-card">
                <div className="editor-card-head">
                  <h2>游戏内预览</h2>
                  <span className={`quest-kind-badge ${quest.kind}`}>
                    {quest.kind === 'main' ? '主线' : '支线'}
                  </span>
                </div>
                <div className="quest-preview">
                  <strong>{quest.title || '未命名任务'}</strong>
                  <p>{quest.summary || '暂无简介。'}</p>
                  <ol className="quest-preview-stages">
                    {quest.stages.map((stage, index) => (
                      <li key={index}>
                        <span>{stage.objective || '未填写目标'}</span>
                        {stage.requirement ? (
                          <small>{requirementPreviewText(stage.requirement, references)}</small>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                  <div className="quest-preview-rewards">
                    <span>金币 {quest.rewards?.gold ?? 0}</span>
                    <span>经验 {quest.rewards?.exp ?? 0}</span>
                    {(quest.rewards?.items ?? []).map((item, index) => (
                      <span key={`${item.itemId}-${index}`}>
                        {references.items.find((entry) => entry.id === item.itemId)?.name ||
                          item.itemId}{' '}
                        × {item.count}
                      </span>
                    ))}
                  </div>
                </div>
              </section>

              <QuestSimulator
                key={selected}
                quest={quest}
                state={simState}
                log={simLog}
                references={effectiveReferences}
                links={flow[selected]}
                onStateChange={updateSimState}
                onDispatch={dispatchSimEvent}
                onReset={resetSimulator}
              />

              <QuestFlowPanel
                quest={quest}
                links={flow[selected]}
                flowDiagnostics={flowDiagnostics}
                localFlowIssues={localFlowIssues}
                onSimulateTrigger={handleFlowTrigger}
              />

              <QuestTimelinePanel
                quests={quests}
                selectedQuestId={selected}
                timeline={timeline}
                onSelectQuest={selectQuest}
              />

              <div className="editor-footer">
                {selectedImpact && selectedImpact.total > 0 ? (
                  <span className="editor-warning-text">
                    删除影响：仍被 {selectedImpact.total} 处内容引用，删除前需二次确认
                  </span>
                ) : null}
                <button type="button" className="editor-button" onClick={duplicateQuest}>
                  复制任务
                </button>
                <button
                  type="button"
                  className="editor-button is-danger"
                  title={
                    selectedImpact && selectedImpact.total > 0
                      ? '删除前会列出并二次确认引用位置'
                      : undefined
                  }
                  onClick={deleteQuest}
                >
                  删除任务
                </button>
              </div>
            </>
          ) : (
            <p className="editor-empty">选择左侧任务，或新建一个任务。</p>
          )}
        </main>
      </div>

      <datalist id="quest-items">
        {references.items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </datalist>
      <datalist id="quest-flags">
        {(effectiveReferences.flags ?? []).map((flag) => (
          <option key={flag} value={flag} />
        ))}
      </datalist>
      <datalist id="quest-enemies">
        {references.enemies.map((enemy) => (
          <option key={enemy.id} value={enemy.id}>
            {enemy.name}
          </option>
        ))}
      </datalist>
      <datalist id="requirement-labels">
        {references.items.map((item) => (
          <option key={`item-${item.id}`} value={item.name}>
            {item.id}
          </option>
        ))}
        {references.enemies.map((enemy) => (
          <option key={`enemy-${enemy.id}`} value={enemy.name}>
            {enemy.id}
          </option>
        ))}
      </datalist>
    </div>
  );
}
