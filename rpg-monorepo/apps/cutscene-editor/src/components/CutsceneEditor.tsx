'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  CutsceneDef,
  CutsceneStepDef,
  CutsceneTriggerDef,
} from '@sylvie/types';

import { CutscenePreview } from '@/components/CutscenePreview';
import { ReferencePanel } from '@/components/ReferencePanel';
import { StepEditorCard } from '@/components/StepEditorCard';
import { TriggerSimulator } from '@/components/TriggerSimulator';
import { useCutscenePreview } from '@/components/use-cutscene-preview';
import {
  createCutscene,
  createStep,
  createTrigger,
  cutsceneListFromMap,
  cutsceneMapFromList,
  cutsceneMatchesSearch,
  DEFAULT_MEDIA_DIR_HINT,
  describeTrigger,
  duplicateStep,
  isRecord,
  nextCutsceneId,
  parseCommandArgsJson,
  parseEffectsJson,
  reorderStep,
  safeNormalizeCutsceneMap,
  STEP_TYPES,
  TRIGGER_TYPES,
  triggerTypeLabel,
  validateCutscene,
} from '@/lib/cutscene-model';
import type {
  CutsceneIssue,
  CutsceneJsonDraft,
  CutsceneMediaItem,
  CutsceneReferences,
  StepType,
  TriggerType,
} from '@/lib/cutscene-model';
import type { EditorLinks } from '@/lib/editor-links';
import {
  augmentCutsceneReferences,
  buildTriggerProvenance,
  buildUnresolvedUsageIssues,
  collectTriggerProvenanceIssues,
  dedupeCutsceneIssues,
  mergeLocalCutsceneFlagSources,
  mergeLocalCutsceneUsages,
} from '@/lib/reference-index';
import type {
  AchievementInfoIndex,
  CutsceneUsageIndex,
  FlagSourceIndex,
  TriggerProvenance,
} from '@/lib/reference-index';

interface CutsceneEditorProps {
  initialCutscenes: Record<string, CutsceneDef>;
  initialVersion: string;
  initialIssues?: CutsceneIssue[];
  initialSelectedId?: string;
  references: CutsceneReferences;
  media: CutsceneMediaItem[];
  /** 当前项目的媒体目录相对路径提示 */
  mediaDirHint?: string;
  links: EditorLinks;
  usages: CutsceneUsageIndex;
  flagSources: FlagSourceIndex;
  achievementInfo: AchievementInfoIndex;
}

const UNDO_LIMIT = 50;
const MAX_SHOWN_ISSUES = 40;

interface EditorSnapshot {
  cutscenes: CutsceneDef[];
  selected: number;
}

interface SaveResponse {
  ok?: boolean;
  issues?: string[];
  warnings?: string[];
  version?: string;
  cutscenes?: Record<string, CutsceneDef>;
  conflict?: boolean;
  currentVersion?: string;
}

function parseSaveResponse(value: unknown): SaveResponse {
  if (!isRecord(value)) {
    return {};
  }
  return {
    ...(typeof value.ok === 'boolean' ? { ok: value.ok } : {}),
    ...(Array.isArray(value.issues)
      ? {
          issues: value.issues.filter(
            (issue): issue is string => typeof issue === 'string',
          ),
        }
      : {}),
    ...(Array.isArray(value.warnings)
      ? {
          warnings: value.warnings.filter(
            (warning): warning is string => typeof warning === 'string',
          ),
        }
      : {}),
    ...(typeof value.version === 'string' ? { version: value.version } : {}),
    ...(isRecord(value.cutscenes)
      ? { cutscenes: value.cutscenes as Record<string, CutsceneDef> }
      : {}),
    ...(value.conflict === true ? { conflict: true } : {}),
    ...(typeof value.currentVersion === 'string'
      ? { currentVersion: value.currentVersion }
      : {}),
  };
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

function issueKey(issue: CutsceneIssue): string {
  return `${issue.severity}|${issue.path ?? ''}|${issue.message}`;
}

export function CutsceneEditor({
  initialCutscenes,
  initialVersion,
  initialIssues,
  initialSelectedId,
  references,
  media,
  mediaDirHint,
  links,
  usages,
  flagSources,
  achievementInfo,
}: CutsceneEditorProps) {
  const resolvedMediaDirHint = mediaDirHint?.trim() || DEFAULT_MEDIA_DIR_HINT;
  const initialList = useMemo(() => cutsceneListFromMap(initialCutscenes), [initialCutscenes]);
  const initialMapJson = useMemo(
    () => JSON.stringify(cutsceneMapFromList(initialList)),
    [initialList],
  );
  const [cutscenes, setCutscenes] = useState<CutsceneDef[]>(() => initialList);
  const cutscenesRef = useRef(cutscenes);
  cutscenesRef.current = cutscenes;

  const [selected, setSelected] = useState(() => {
    const index = initialSelectedId
      ? initialList.findIndex((cutscene) => cutscene.id === initialSelectedId)
      : -1;
    return index >= 0 ? index : 0;
  });
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const editRevisionRef = useRef(0);
  const [conflictVersion, setConflictVersion] = useState<string | null>(null);
  const [initialJson] = useState(() => JSON.stringify(initialList));
  const [savedJson, setSavedJson] = useState(initialJson);
  const [baseVersion, setBaseVersion] = useState(initialVersion);
  const baseVersionRef = useRef(initialVersion);
  const [serverIssues, setServerIssues] = useState<{
    forJson: string;
    issues: CutsceneIssue[];
  } | null>(() =>
    initialIssues && initialIssues.length > 0
      ? { forJson: initialMapJson, issues: initialIssues }
      : null,
  );
  const [serverWarnings, setServerWarnings] = useState<string[]>([]);
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);
  const [jsonDrafts, setJsonDrafts] = useState<Record<string, CutsceneJsonDraft>>({});
  const [newStepType, setNewStepType] = useState<StepType>('text');
  const [newTriggerType, setNewTriggerType] = useState<TriggerType>('flag');

  const {
    run: previewRun,
    start: startPreviewRun,
    stop: stopPreview,
    advance: advancePreview,
    skip: skipPreview,
    runCommand: runPreviewCommand,
  } = useCutscenePreview();

  const entry = cutscenes[selected];
  const currentMapJson = useMemo(
    () => JSON.stringify(cutsceneMapFromList(cutscenes)),
    [cutscenes],
  );
  const currentRawJson = JSON.stringify(cutscenes);

  const speakerOptions = useMemo(
    () =>
      [
        ...new Set([
          ...references.speakers,
          ...references.characters
            .map((character) => character.name)
            .filter((name) => name.trim().length > 0),
        ]),
      ].sort((left, right) => left.localeCompare(right, 'zh-CN')),
    [references],
  );

  const liveReferences = useMemo(
    () => augmentCutsceneReferences(references, cutscenes),
    [cutscenes, references],
  );
  const liveFlagSources = useMemo(
    () => mergeLocalCutsceneFlagSources(flagSources, cutscenes, links),
    [cutscenes, flagSources, links],
  );
  const liveUsages = useMemo(
    () => mergeLocalCutsceneUsages(usages, cutscenes, links),
    [cutscenes, links, usages],
  );
  const knownCutsceneIds = useMemo(
    () =>
      cutscenes
        .map((def) => def.id.trim())
        .filter((id) => id.length > 0),
    [cutscenes],
  );
  const provenanceContext = useMemo(
    () => ({
      flagSources: liveFlagSources,
      achievementInfo,
      maps: liveReferences.maps,
      links,
    }),
    [achievementInfo, links, liveFlagSources, liveReferences.maps],
  );

  const draftIssues = useMemo<CutsceneIssue[]>(() => {
    const issues: CutsceneIssue[] = [];
    const currentDef = cutscenes[selected];
    const id = currentDef?.id.trim() || '(未命名)';
    for (const [key, draft] of Object.entries(jsonDrafts)) {
      if (!draft.error) {
        continue;
      }
      const [selectedPart, stepPart, field] = key.split(':');
      if (Number(selectedPart) !== selected) {
        continue;
      }
      const stepIndex = Number(stepPart);
      issues.push({
        severity: 'error',
        path: `cutscenes.${id}.steps[${stepIndex}].${field === 'effects' ? 'effects' : 'args'}`,
        message: draft.error,
      });
    }
    return issues;
  }, [cutscenes, jsonDrafts, selected]);

  const clientIssues = useMemo<CutsceneIssue[]>(() => {
    const issues: CutsceneIssue[] = [];
    const seen = new Map<string, number>();
    cutscenes.forEach((def, index) => {
      const id = def.id.trim();
      if (id) {
        const previous = seen.get(id);
        if (previous !== undefined) {
          issues.push({
            severity: 'error',
            path: `cutscenes.${id}.id`,
            message: `剧情演出 ID 重复：${id}（第 ${previous + 1} 项与第 ${index + 1} 项）`,
          });
        } else {
          seen.set(id, index);
        }
      }
      issues.push(
        ...validateCutscene({ ...def, id }, liveReferences, {
          media,
          mediaDirHint: resolvedMediaDirHint,
        }),
      );
      issues.push(
        ...collectTriggerProvenanceIssues(
          buildTriggerProvenance(def, provenanceContext, {
            cutsceneKey: id || '(未命名)',
          }),
        ),
      );
    });
    issues.push(
      ...buildUnresolvedUsageIssues(liveUsages, knownCutsceneIds),
    );
    return dedupeCutsceneIssues([...issues, ...draftIssues]);
  }, [
    cutscenes,
    draftIssues,
    knownCutsceneIds,
    liveReferences,
    liveUsages,
    media,
    resolvedMediaDirHint,
    provenanceContext,
  ]);

  const entryProvenance = useMemo<TriggerProvenance[]>(() => {
    if (!entry) {
      return [];
    }
    const id = entry.id.trim();
    return buildTriggerProvenance(entry, provenanceContext, {
      cutsceneKey: id || '(未命名)',
    });
  }, [entry, provenanceContext]);

  const shownIssues = useMemo(() => {
    const seen = new Set<string>();
    const issues: CutsceneIssue[] = [];
    const add = (issue: CutsceneIssue): void => {
      const key = issueKey(issue);
      if (!seen.has(key)) {
        seen.add(key);
        issues.push(issue);
      }
    };
    if (serverIssues && serverIssues.forJson === currentMapJson) {
      serverIssues.issues.forEach(add);
    }
    clientIssues.forEach(add);
    return [...issues].sort((left, right) => {
      if (left.severity !== right.severity) {
        return left.severity === 'error' ? -1 : 1;
      }
      return (left.path ?? '').localeCompare(right.path ?? '');
    });
  }, [clientIssues, currentMapJson, serverIssues]);

  const errorCount = shownIssues.filter((issue) => issue.severity === 'error').length;
  const warningCount = shownIssues.length - errorCount;
  const hasErrors = errorCount > 0;
  const dirty =
    currentRawJson !== savedJson || draftIssues.length > 0;
  const conflict = conflictVersion !== null;

  const visibleEntries = useMemo(
    () =>
      cutscenes
        .map((cutscene, index) => ({ cutscene, index }))
        .filter(({ cutscene }) => cutsceneMatchesSearch(cutscene, search)),
    [cutscenes, search],
  );

  const clearServerFeedback = useCallback((): void => {
    setServerIssues(null);
    setServerWarnings([]);
    setNotice('');
  }, []);

  const clearJsonDrafts = useCallback((): void => {
    setJsonDrafts({});
  }, []);

  const applyCutscenes = useCallback(
    (
      updater: (current: CutsceneDef[]) => CutsceneDef[],
      nextSelected?: number | ((currentSelected: number) => number),
      options: { clearDrafts?: boolean } = {},
    ): void => {
      const current = cutscenesRef.current;
      const next = updater(current);
      if (next === current) {
        return;
      }
      setUndoStack((stack) => [
        ...stack.slice(-(UNDO_LIMIT - 1)),
        { cutscenes: current, selected: selectedRef.current },
      ]);
      setRedoStack([]);
      cutscenesRef.current = next;
      setCutscenes(next);
      if (nextSelected !== undefined) {
        const resolved =
          typeof nextSelected === 'function'
            ? nextSelected(selectedRef.current)
            : nextSelected;
        const clamped = Math.max(
          0,
          Math.min(resolved, Math.max(0, next.length - 1)),
        );
        selectedRef.current = clamped;
        setSelected(clamped);
      } else if (next.length === 0) {
        selectedRef.current = 0;
        setSelected(0);
      }
      if (options.clearDrafts) {
        setJsonDrafts({});
      }
      editRevisionRef.current += 1;
      clearServerFeedback();
    },
    [clearServerFeedback],
  );

  const updateSelected = useCallback(
    (
      patch:
        | Partial<CutsceneDef>
        | ((def: CutsceneDef) => CutsceneDef),
    ): void => {
      const target = selectedRef.current;
      applyCutscenes((current) =>
        current.map((def, index) => {
          if (index !== target) {
            return def;
          }
          return typeof patch === 'function' ? patch(def) : { ...def, ...patch };
        }),
      );
    },
    [applyCutscenes],
  );

  const selectCutscene = useCallback(
    (index: number): void => {
      selectedRef.current = index;
      setSelected(index);
      setJsonDrafts({});
      clearServerFeedback();
      stopPreview();
    },
    [clearServerFeedback, stopPreview],
  );

  const addCutscene = (): void => {
    const current = cutscenesRef.current;
    const id = nextCutsceneId(
      current.map((cutscene) => cutscene.id.trim()),
      'new_cutscene',
    );
    const next = createCutscene(id);
    stopPreview();
    applyCutscenes(
      (list) => [...list, next],
      current.length,
      { clearDrafts: true },
    );
    if (search.trim() && !cutsceneMatchesSearch(next, search)) {
      setSearch('');
      setNotice('新演出不在当前搜索范围内，已清空搜索');
    }
  };

  const duplicateCutscene = (): void => {
    const current = cutscenesRef.current;
    const sourceIndex = selectedRef.current;
    const source = current[sourceIndex];
    if (!source) {
      return;
    }
    const id = nextCutsceneId(
      current.map((cutscene) => cutscene.id.trim()),
      `${source.id.trim() || 'cutscene'}_copy`,
    );
    const copy = structuredClone(source);
    copy.id = id;
    copy.title = `${source.title || source.id}（副本）`;
    const insertIndex = sourceIndex + 1;
    stopPreview();
    applyCutscenes(
      (list) => [
        ...list.slice(0, insertIndex),
        copy,
        ...list.slice(insertIndex),
      ],
      insertIndex,
      { clearDrafts: true },
    );
    if (search.trim() && !cutsceneMatchesSearch(copy, search)) {
      setSearch('');
      setNotice('副本不在当前搜索范围内，已清空搜索');
    }
  };

  const deleteCutscene = (): void => {
    const current = cutscenesRef.current;
    const targetIndex = selectedRef.current;
    const target = current[targetIndex];
    if (!target) {
      return;
    }
    if (!window.confirm(`确定删除剧情演出「${target.title || target.id || '未命名'}」吗？`)) {
      return;
    }
    const next = current.filter((_, index) => index !== targetIndex);
    const nextSelected = Math.max(
      0,
      Math.min(targetIndex, Math.max(0, next.length - 1)),
    );
    stopPreview();
    applyCutscenes(() => next, nextSelected, { clearDrafts: true });
    setNotice('已删除演出（尚未保存）');
  };

  const addTrigger = (): void => {
    updateSelected((def) => ({
      ...def,
      triggers: [...(def.triggers ?? []), createTrigger(newTriggerType)],
    }));
  };

  const updateTrigger = (
    triggerIndex: number,
    nextTrigger: CutsceneTriggerDef,
  ): void => {
    updateSelected((def) => ({
      ...def,
      triggers: (def.triggers ?? []).map((trigger, index) =>
        index === triggerIndex ? nextTrigger : trigger,
      ),
    }));
  };

  const changeTriggerType = (
    triggerIndex: number,
    type: TriggerType,
  ): void => {
    updateTrigger(triggerIndex, createTrigger(type));
  };

  const removeTrigger = (triggerIndex: number): void => {
    updateSelected((def) => ({
      ...def,
      triggers: (def.triggers ?? []).filter((_, index) => index !== triggerIndex),
    }));
  };

  const updateStep = useCallback(
    (
      stepIndex: number,
      updater: (step: CutsceneStepDef) => CutsceneStepDef,
    ): void => {
      const target = selectedRef.current;
      applyCutscenes((current) =>
        current.map((def, index) => {
          if (index !== target) {
            return def;
          }
          return {
            ...def,
            steps: def.steps.map((step, currentStep) =>
              currentStep === stepIndex ? updater(step) : step,
            ),
          };
        }),
      );
    },
    [applyCutscenes],
  );

  const addStep = (): void => {
    const step = createStep(newStepType);
    applyCutscenes(
      (current) =>
        current.map((def, index) =>
          index === selectedRef.current
            ? { ...def, steps: [...def.steps, step] }
            : def,
        ),
      undefined,
      { clearDrafts: true },
    );
  };

  const moveStep = (stepIndex: number, delta: -1 | 1): void => {
    updateSelected((def) => ({
      ...def,
      steps: reorderStep(def.steps, stepIndex, stepIndex + delta),
    }));
    clearJsonDrafts();
  };

  const duplicateStepAt = (stepIndex: number): void => {
    updateSelected((def) => {
      const source = def.steps[stepIndex];
      if (!source) {
        return def;
      }
      const copy = duplicateStep(source);
      return {
        ...def,
        steps: [
          ...def.steps.slice(0, stepIndex + 1),
          copy,
          ...def.steps.slice(stepIndex + 1),
        ],
      };
    });
    clearJsonDrafts();
  };

  const deleteStepAt = (stepIndex: number): void => {
    updateSelected((def) => ({
      ...def,
      steps: def.steps.filter((_, index) => index !== stepIndex),
    }));
    clearJsonDrafts();
  };

  const changeStepType = (stepIndex: number, type: StepType): void => {
    clearJsonDrafts();
    updateStep(stepIndex, (step) => {
      const next = createStep(type);
      return {
        ...next,
        ...(step.label !== undefined ? { label: step.label } : {}),
        ...(step.skippable !== undefined ? { skippable: step.skippable } : {}),
        ...(step.effects !== undefined ? { effects: step.effects } : {}),
      };
    });
  };

  const draftKey = (
    stepIndex: number,
    field: 'args' | 'effects',
  ): string => `${selectedRef.current}:${stepIndex}:${field}`;

  const handleArgsChange = (stepIndex: number, text: string): void => {
    const key = draftKey(stepIndex, 'args');
    const parsed = parseCommandArgsJson(text);
    if (!parsed.ok) {
      setJsonDrafts((drafts) => ({
        ...drafts,
        [key]: { text, error: parsed.error },
      }));
      return;
    }
    setJsonDrafts((drafts) => ({ ...drafts, [key]: { text } }));
    updateStep(stepIndex, (step) =>
      step.type === 'command' ? { ...step, args: parsed.args } : step,
    );
  };

  const handleEffectsChange = (stepIndex: number, text: string): void => {
    const key = draftKey(stepIndex, 'effects');
    const parsed = parseEffectsJson(text);
    if (!parsed.ok) {
      setJsonDrafts((drafts) => ({
        ...drafts,
        [key]: { text, error: parsed.error },
      }));
      return;
    }
    setJsonDrafts((drafts) => ({ ...drafts, [key]: { text } }));
    updateStep(stepIndex, (step) => ({
      ...step,
      effects: parsed.effects.length > 0 ? parsed.effects : undefined,
    }));
  };

  const clearArgsDraft = (stepIndex: number): void => {
    const key = draftKey(stepIndex, 'args');
    setJsonDrafts((drafts) => {
      if (!(key in drafts)) {
        return drafts;
      }
      const next = { ...drafts };
      delete next[key];
      return next;
    });
  };

  const undo = useCallback((): void => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) {
      return;
    }
    const current: EditorSnapshot = {
      cutscenes: cutscenesRef.current,
      selected: selectedRef.current,
    };
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack.slice(-(UNDO_LIMIT - 1)), current]);
    cutscenesRef.current = previous.cutscenes;
    setCutscenes(previous.cutscenes);
    const clamped = Math.max(
      0,
      Math.min(previous.selected, Math.max(0, previous.cutscenes.length - 1)),
    );
    selectedRef.current = clamped;
    setSelected(clamped);
    setJsonDrafts({});
    editRevisionRef.current += 1;
    clearServerFeedback();
    stopPreview();
    setNotice('已撤销');
  }, [clearServerFeedback, stopPreview, undoStack]);

  const redo = useCallback((): void => {
    const next = redoStack[redoStack.length - 1];
    if (!next) {
      return;
    }
    const current: EditorSnapshot = {
      cutscenes: cutscenesRef.current,
      selected: selectedRef.current,
    };
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack.slice(-(UNDO_LIMIT - 1)), current]);
    cutscenesRef.current = next.cutscenes;
    setCutscenes(next.cutscenes);
    const clamped = Math.max(
      0,
      Math.min(next.selected, Math.max(0, next.cutscenes.length - 1)),
    );
    selectedRef.current = clamped;
    setSelected(clamped);
    setJsonDrafts({});
    editRevisionRef.current += 1;
    clearServerFeedback();
    stopPreview();
    setNotice('已重做');
  }, [clearServerFeedback, redoStack, stopPreview]);

  const downloadJson = (): void => {
    const normalized = cutsceneMapFromList(cutscenesRef.current);
    const blob = new Blob([`${JSON.stringify(normalized, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'cutscenes.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice('已导出 cutscenes.json');
  };

  const importJson = async (file: File): Promise<void> => {
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await file.text()) as unknown;
      } catch {
        throw new Error('JSON 解析失败，请检查文件格式');
      }
      if (!isRecord(parsed)) {
        throw new Error('cutscenes JSON 必须是以演出 ID 为键的对象');
      }
      if (dirty && !window.confirm('导入会替换当前所有剧情演出，确定继续？')) {
        return;
      }
      const normalized = safeNormalizeCutsceneMap(parsed);
      const list = cutsceneListFromMap(normalized.cutscenes);
      if (list.length === 0 && normalized.issues.length > 0) {
        setServerIssues({
          forJson: currentMapJson,
          issues: normalized.issues.map((message) => ({
            severity: 'error' as const,
            message,
          })),
        });
        setNotice('导入失败：没有可导入的演出');
        return;
      }
      const nextMapJson = JSON.stringify(cutsceneMapFromList(list));
      stopPreview();
      setSearch('');
      applyCutscenes(() => list, 0, { clearDrafts: true });
      const importIssues: CutsceneIssue[] = normalized.issues.map((message) => ({
        severity: 'error' as const,
        message,
      }));
      if (importIssues.length > 0) {
        setServerIssues({ forJson: nextMapJson, issues: importIssues });
        setNotice(
          `已导入 ${list.length} 个演出（含 ${importIssues.length} 项待处理，尚未保存）`,
        );
      } else {
        setServerIssues(null);
        setNotice(
          list.length > 0
            ? `已导入 ${list.length} 个演出（尚未保存）`
            : '已导入空的演出列表（尚未保存）',
        );
      }
    } catch (error) {
      setServerIssues({
        forJson: JSON.stringify(cutsceneMapFromList(cutscenesRef.current)),
        issues: [
          {
            severity: 'error',
            message: error instanceof Error ? error.message : '导入失败',
          },
        ],
      });
      setNotice('');
    }
  };

  const startPreview = useCallback((): void => {
    const target = cutscenesRef.current[selectedRef.current];
    if (!target) {
      return;
    }
    if (target.steps.length === 0) {
      setNotice('当前演出没有步骤，无法预览');
      return;
    }
    setNotice('');
    if (!startPreviewRun(target)) {
      setNotice('当前演出没有步骤，无法预览');
    }
  }, [startPreviewRun]);

  const save = useCallback(async (): Promise<void> => {
    if (savingRef.current || conflictVersion !== null) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const requestRevision = editRevisionRef.current;
    const rawSnapshot = cutscenesRef.current;
    const rawSnapshotJson = JSON.stringify(rawSnapshot);
    const normalizedMap = cutsceneMapFromList(rawSnapshot);
    const requestJson = JSON.stringify(normalizedMap);
    const requestList = cutsceneListFromMap(normalizedMap);
    const requestListJson = JSON.stringify(requestList);
    const requestVersion = baseVersionRef.current;
    setServerIssues(null);
    setServerWarnings([]);
    setNotice('');
    const unchanged = (): boolean =>
      editRevisionRef.current === requestRevision &&
      JSON.stringify(cutscenesRef.current) === rawSnapshotJson;
    try {
      const response = await fetch('/api/cutscenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cutscenes: normalizedMap,
          baseVersion: requestVersion,
        }),
      });
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      const result = parseSaveResponse(payload);
      const issues = result.issues ?? [];
      const warnings = result.warnings ?? [];
      if (response.status === 409 || result.conflict === true) {
        setConflictVersion(result.currentVersion ?? '');
        setServerWarnings(warnings);
        const conflictMessages =
          issues.length > 0
            ? issues
            : ['内容文件已被其它编辑器或标签页修改，请刷新后重试'];
        if (unchanged()) {
          setServerIssues({
            forJson: requestJson,
            issues: conflictMessages.map((message) => ({
              severity: 'error' as const,
              message,
            })),
          });
        } else {
          setNotice('保存冲突：保存期间的新编辑已保留，请刷新页面后重试');
        }
        return;
      }
      if (response.ok && result.ok === true) {
        const version = result.version ?? requestVersion;
        baseVersionRef.current = version;
        setBaseVersion(version);
        setConflictVersion(null);
        const serverList = result.cutscenes
          ? cutsceneListFromMap(result.cutscenes)
          : requestList;
        setServerWarnings(warnings);
        if (unchanged()) {
          cutscenesRef.current = serverList;
          setCutscenes(serverList);
          setSavedJson(JSON.stringify(serverList));
          setJsonDrafts({});
          setServerIssues(null);
          setNotice(
            warnings.length > 0
              ? `已保存到 cutscenes.json（${warnings.length} 条提示）`
              : '已保存到 cutscenes.json',
          );
        } else {
          setSavedJson(requestListJson);
          setNotice('已保存，但保存期间的新编辑尚未保存');
        }
        return;
      }
      const errorMessages =
        issues.length > 0
          ? issues
          : [response.ok ? '保存失败' : `保存失败（HTTP ${response.status}）`];
      const mapped = errorMessages.map((message) => ({
        severity: 'error' as const,
        message,
      }));
      if (unchanged()) {
        setServerIssues({ forJson: requestJson, issues: mapped });
        setServerWarnings(warnings);
        setNotice('');
      } else {
        setNotice('保存失败，但保存期间的新编辑已保留，请重新保存');
      }
    } catch (error) {
      if (unchanged()) {
        setServerIssues({
          forJson: requestJson,
          issues: [
            {
              severity: 'error',
              message: error instanceof Error ? error.message : '保存失败',
            },
          ],
        });
        setNotice('');
      } else {
        setNotice('保存失败，但保存期间的新编辑已保留，请重新保存');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [conflictVersion]);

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
      const modifier = event.ctrlKey || event.metaKey;
      if (!modifier) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        if (!savingRef.current && !conflict && !hasErrors) {
          void save();
        }
        return;
      }
      if (isEditableTarget(event.target)) {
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
  }, [conflict, hasErrors, redo, save, undo]);

  const shownStepIndex = selected;

  return (
    <div className="editor-shell">
      <datalist id="cutscene-flag-options">
        {liveReferences.flags.map((flag) => (
          <option key={flag} value={flag} />
        ))}
      </datalist>
      <datalist id="cutscene-speaker-options">
        {speakerOptions.map((speaker) => (
          <option key={speaker} value={speaker} />
        ))}
      </datalist>
      <datalist id="cutscene-video-options">
        {media
          .filter((item) => item.kind === 'video')
          .map((item) => (
            <option key={item.fileName} value={item.key}>
              {item.fileName}
            </option>
          ))}
      </datalist>
      <datalist id="cutscene-image-options">
        {media
          .filter((item) => item.kind === 'image')
          .map((item) => (
            <option key={item.fileName} value={item.key}>
              {item.fileName}
            </option>
          ))}
      </datalist>

      <header className="editor-top">
        <div>
          <p className="editor-kicker">CUTSCENE EDITOR</p>
          <h1>剧情演出编辑器</h1>
          <p className="editor-muted">
            直接读写 cutscenes.json · 触发条件 / 步骤时间线 / 播放器预览 / 引用与来源分析 /
            触发器试算 · Ctrl+Z 撤销 · Ctrl+S 保存 · 内容版本 {baseVersion.slice(0, 8) || '未知'} ·
            媒体 {media.length} 个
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
          <button type="button" className="editor-button" onClick={downloadJson}>
            导出 JSON
          </button>
          <label className="editor-button editor-file">
            导入 JSON
            <input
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
          <button type="button" className="editor-button" onClick={addCutscene}>
            新建演出
          </button>
          <button
            type="button"
            className="editor-button is-primary"
            disabled={saving || hasErrors || conflict}
            onClick={() => void save()}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </header>

      {conflict ? (
        <div className="editor-conflict" role="alert">
          <strong>保存冲突：cutscenes.json 已被其它编辑器或标签页修改。</strong>
          <span>
            请刷新页面加载最新内容后再保存；当前未保存的编辑会丢失。
            {conflictVersion ? `（当前磁盘版本 ${conflictVersion.slice(0, 8) || '未知'}）` : ''}
          </span>
          <button
            type="button"
            className="editor-button is-primary"
            onClick={() => {
              if (
                !dirty ||
                window.confirm('刷新会丢失当前未保存的更改，确定继续吗？')
              ) {
                window.location.reload();
              }
            }}
          >
            刷新页面
          </button>
        </div>
      ) : null}

      {shownIssues.length > 0 ? (
        <div className="editor-issues">
          <strong>
            校验问题（错误 {errorCount} · 警告 {warningCount}）
          </strong>
          <ul>
            {shownIssues.slice(0, MAX_SHOWN_ISSUES).map((issue, index) => (
              <li
                key={`${issueKey(issue)}-${index}`}
                className={`issue-item is-${issue.severity}`}
              >
                <span className="issue-severity">
                  {issue.severity === 'error' ? '错误' : '警告'}
                </span>
                {issue.path ? (
                  <code className="issue-path">{issue.path}</code>
                ) : null}
                <span>{issue.message}</span>
              </li>
            ))}
            {shownIssues.length > MAX_SHOWN_ISSUES ? (
              <li>…以及另外 {shownIssues.length - MAX_SHOWN_ISSUES} 项</li>
            ) : null}
          </ul>
        </div>
      ) : null}

      {serverWarnings.length > 0 ? (
        <div className="editor-notice">
          服务端提示：{serverWarnings.join('；')}
        </div>
      ) : null}

      <div className="editor-layout">
        <aside className="editor-list">
          <div className="editor-list-search">
            <input
              className="editor-input"
              placeholder="搜索 ID / 标题 / 描述 / 触发 / 步骤文本"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <small className="editor-hint">
              {visibleEntries.length} / {cutscenes.length} 个演出 · 媒体 {media.length} 个
            </small>
            <div className="editor-list-actions">
              <button
                type="button"
                className="editor-button"
                onClick={addCutscene}
              >
                新建
              </button>
              <button
                type="button"
                className="editor-button"
                disabled={!entry}
                onClick={duplicateCutscene}
              >
                复制
              </button>
              <button
                type="button"
                className="editor-button is-danger"
                disabled={!entry}
                onClick={deleteCutscene}
              >
                删除
              </button>
            </div>
          </div>
          {visibleEntries.map(({ cutscene, index }) => {
            const triggers = cutscene.triggers ?? [];
            const firstTrigger = triggers[0];
            const triggerLabel = firstTrigger
              ? triggerTypeLabel(firstTrigger.type)
              : '手动';
            const title = cutscene.title || cutscene.id || '未命名';
            return (
              <button
                key={`${cutscene.id}-${index}`}
                type="button"
                className={`editor-list-item${index === selected ? ' is-active' : ''}`}
                onClick={() => selectCutscene(index)}
                title={triggers.map(describeTrigger).join('；') || '手动触发'}
              >
                <span className="cutscene-list-tag">
                  {triggerLabel}
                  {triggers.length > 1 ? ` +${triggers.length - 1}` : ''}
                </span>
                <span>
                  <strong>{title}</strong>
                  <small>
                    {cutscene.id || '（缺少 ID）'} · {cutscene.steps.length} 步
                    {cutscene.once === false ? ' · 可重复' : ''}
                  </small>
                </span>
              </button>
            );
          })}
          {visibleEntries.length === 0 ? (
            <p className="editor-empty">
              {cutscenes.length === 0 ? '还没有剧情演出，点击「新建演出」开始' : '没有匹配的剧情演出'}
            </p>
          ) : null}
        </aside>

        <section className="editor-panel">
          {!entry ? (
            <div className="editor-empty">选择或新建一个剧情演出</div>
          ) : (
            <>
              <div className="editor-card">
                <div className="editor-card-head">
                  <h2>演出 · {entry.title || '未命名'}</h2>
                  <div className="editor-card-head-tools">
                    <button
                      type="button"
                      className="editor-button is-primary"
                      disabled={entry.steps.length === 0}
                      onClick={startPreview}
                    >
                      预览演出
                    </button>
                    <button
                      type="button"
                      className="editor-button"
                      onClick={duplicateCutscene}
                    >
                      复制
                    </button>
                    <button
                      type="button"
                      className="editor-button is-danger"
                      onClick={deleteCutscene}
                    >
                      删除
                    </button>
                  </div>
                </div>
                <div className="editor-row">
                  <label>
                    演出 ID
                    <input
                      className="editor-input"
                      placeholder="如 treant_falls"
                      value={entry.id}
                      onChange={(event) =>
                        updateSelected({ id: event.target.value })
                      }
                    />
                    <small className="editor-hint">
                      小写字母、数字与下划线；修改 ID 会使旧存档中的 playedCutscenes 记录失效。
                    </small>
                  </label>
                  <div className="editor-check-column">
                    <label className="editor-check">
                      <input
                        type="checkbox"
                        checked={entry.once !== false}
                        onChange={(event) =>
                          updateSelected({ once: event.target.checked })
                        }
                      />
                      一次性演出（once，默认 true）
                    </label>
                    <label className="editor-check">
                      <input
                        type="checkbox"
                        checked={entry.skippable !== false}
                        onChange={(event) =>
                          updateSelected({ skippable: event.target.checked })
                        }
                      />
                      允许玩家跳过（skippable，默认 true）
                    </label>
                  </div>
                  <label className="editor-field is-wide">
                    标题
                    <input
                      className="editor-input"
                      placeholder="演出标题"
                      value={entry.title ?? ''}
                      onChange={(event) =>
                        updateSelected({ title: event.target.value })
                      }
                    />
                  </label>
                  <label className="editor-field is-wide">
                    描述
                    <textarea
                      className="editor-input"
                      placeholder="这段演出的用途与触发时机说明"
                      value={entry.description ?? ''}
                      onChange={(event) =>
                        updateSelected({ description: event.target.value })
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="editor-card">
                <div className="editor-card-head">
                  <h2>自动触发条件</h2>
                  <div className="editor-card-head-tools">
                    <select
                      className="editor-input trigger-add-type"
                      aria-label="新增触发器类型"
                      value={newTriggerType}
                      onChange={(event) =>
                        setNewTriggerType(event.target.value as TriggerType)
                      }
                    >
                      {TRIGGER_TYPES.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="editor-button"
                      onClick={addTrigger}
                    >
                      新增触发器
                    </button>
                  </div>
                </div>
                <p className="editor-hint">
                  满足任一触发器即会入队播放；缺省或仅 manual 时只能通过 playCutscene /
                  调试钩子手动触发。一次性演出（once）会写入 playedCutscenes，读档后不会重复播放。
                </p>
                <div className="trigger-list">
                  {(entry.triggers ?? []).length === 0 ? (
                    <p className="editor-empty-inline">
                      暂无自动触发器（仅通过 playCutscene / 调试钩子手动触发）
                    </p>
                  ) : null}
                  {(entry.triggers ?? []).map((trigger, triggerIndex) => (
                    <div className="trigger-row" key={triggerIndex}>
                      <label>
                        触发类型
                        <select
                          className="editor-input"
                          value={trigger.type}
                          onChange={(event) =>
                            changeTriggerType(
                              triggerIndex,
                              event.target.value as TriggerType,
                            )
                          }
                        >
                          {TRIGGER_TYPES.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {trigger.type === 'flag' ? (
                        <>
                          <label className="trigger-field is-grow">
                            旗帜 flag
                            <input
                              className="editor-input"
                              list="cutscene-flag-options"
                              placeholder="如 treant_defeated"
                              value={trigger.flag}
                              onChange={(event) =>
                                updateTrigger(triggerIndex, {
                                  ...trigger,
                                  flag: event.target.value,
                                })
                              }
                            />
                          </label>
                          <label>
                            期望值 value
                            <select
                              className="editor-input"
                              value={trigger.value === false ? 'false' : 'true'}
                              onChange={(event) =>
                                updateTrigger(triggerIndex, {
                                  ...trigger,
                                  value:
                                    event.target.value === 'false'
                                      ? false
                                      : undefined,
                                })
                              }
                            >
                              <option value="true">变为 true（默认）</option>
                              <option value="false">变为 false</option>
                            </select>
                          </label>
                        </>
                      ) : null}
                      {trigger.type === 'achievement' ? (
                        <label className="trigger-field is-grow">
                          成就 achievementId
                          <select
                            className="editor-input"
                            value={trigger.achievementId}
                            onChange={(event) =>
                              updateTrigger(triggerIndex, {
                                ...trigger,
                                achievementId: event.target.value,
                              })
                            }
                          >
                            <option value="">请选择成就…</option>
                            {trigger.achievementId &&
                            !liveReferences.achievements.some(
                              (achievement) =>
                                achievement.id === trigger.achievementId,
                            ) ? (
                              <option value={trigger.achievementId}>
                                {trigger.achievementId}（不存在）
                              </option>
                            ) : null}
                            {liveReferences.achievements.map((achievement) => (
                              <option key={achievement.id} value={achievement.id}>
                                {achievement.name}（{achievement.id}）
                              </option>
                            ))}
                          </select>
                          <small className="editor-hint">
                            共 {liveReferences.achievements.length} 个成就可选
                          </small>
                        </label>
                      ) : null}
                      {trigger.type === 'enter-map' ? (
                        <label className="trigger-field is-grow">
                          地图 mapId
                          <select
                            className="editor-input"
                            value={trigger.mapId}
                            onChange={(event) =>
                              updateTrigger(triggerIndex, {
                                ...trigger,
                                mapId: event.target.value,
                              })
                            }
                          >
                            <option value="">请选择地图…</option>
                            {trigger.mapId &&
                            !liveReferences.maps.some(
                              (map) => map.id === trigger.mapId,
                            ) ? (
                              <option value={trigger.mapId}>
                                {trigger.mapId}（不存在）
                              </option>
                            ) : null}
                            {liveReferences.maps.map((map) => (
                              <option key={map.id} value={map.id}>
                                {map.name}（{map.id}）
                              </option>
                            ))}
                          </select>
                          <small className="editor-hint">
                            共 {liveReferences.maps.length} 张地图可选；进入地图后触发
                          </small>
                        </label>
                      ) : null}
                      {trigger.type === 'manual' ? (
                        <p className="editor-hint trigger-manual-hint">
                          手动触发：不会自动播放，只能通过会话 playCutscene /
                          调试钩子（window.__sylvieBridge.debugStartCutscene）触发。
                        </p>
                      ) : null}
                      <button
                        type="button"
                        className="editor-button is-danger trigger-remove"
                        onClick={() => removeTrigger(triggerIndex)}
                      >
                        删除触发器
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="editor-card">
                <div className="editor-card-head">
                  <h2>
                    步骤时间线
                    <span className="editor-tab-count">
                      {entry.steps.length}
                    </span>
                  </h2>
                  <div className="editor-card-head-tools">
                    <select
                      className="editor-input step-add-type"
                      aria-label="新增步骤类型"
                      value={newStepType}
                      onChange={(event) =>
                        setNewStepType(event.target.value as StepType)
                      }
                    >
                      {STEP_TYPES.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="editor-button"
                      onClick={addStep}
                    >
                      新增步骤
                    </button>
                  </div>
                </div>
                <p className="editor-hint">
                  按顺序播放；可上移 / 下移 / 复制 / 删除。文本与图片步骤时长 &gt; 0
                  自动推进，否则等待玩家确认；等待完成后请用 command 的 world.refresh
                  让地图隐藏对象等变化生效。
                </p>
                <div className="step-list">
                  {entry.steps.length === 0 ? (
                    <p className="editor-empty-inline">
                      还没有步骤；至少添加一个步骤后才能保存。
                    </p>
                  ) : null}
                  {entry.steps.map((step, stepIndex) => (
                    <StepEditorCard
                      key={`${stepIndex}:${step.type}`}
                      step={step}
                      index={stepIndex}
                      total={entry.steps.length}
                      references={liveReferences}
                      media={media}
                      argsDraft={
                        jsonDrafts[`${shownStepIndex}:${stepIndex}:args`]
                      }
                      effectsDraft={
                        jsonDrafts[`${shownStepIndex}:${stepIndex}:effects`]
                      }
                      onUpdate={(next) =>
                        updateStep(stepIndex, () => next)
                      }
                      onTypeChange={(type) =>
                        changeStepType(stepIndex, type)
                      }
                      onMove={(delta) => moveStep(stepIndex, delta)}
                      onDuplicate={() => duplicateStepAt(stepIndex)}
                      onDelete={() => deleteStepAt(stepIndex)}
                      onArgsChange={(text) =>
                        handleArgsChange(stepIndex, text)
                      }
                      onEffectsChange={(text) =>
                        handleEffectsChange(stepIndex, text)
                      }
                      onClearArgsDraft={() => clearArgsDraft(stepIndex)}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </section>

        <div className="editor-side">
          <CutscenePreview
            run={previewRun}
            entry={entry}
            media={media}
            mediaDirHint={resolvedMediaDirHint}
            onStart={startPreview}
            onStop={stopPreview}
            onAdvance={advancePreview}
            onSkip={skipPreview}
            onCommand={runPreviewCommand}
          />
          {entry ? (
            <>
              <TriggerSimulator
                key={selected}
                def={entry}
                references={liveReferences}
                links={links}
              />
              <ReferencePanel
                entry={entry}
                provenance={entryProvenance}
                references={liveReferences}
                usages={liveUsages}
                knownCutsceneIds={knownCutsceneIds}
                links={links}
              />
            </>
          ) : (
            <div className="editor-card">
              <p className="editor-empty-inline">
                选择或新建一个剧情演出后，可查看引用来源与触发器试算。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
