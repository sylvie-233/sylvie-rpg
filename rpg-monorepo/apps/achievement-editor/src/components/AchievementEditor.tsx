'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { AchievementCondition, AchievementDef, EnemyDef } from '@sylvie/types';

import {
  filterAchievementEntries,
  isAchievementVisible,
  moveVisibleAchievement,
  nextSelectionAfterDelete,
  reorderVisibleAchievements,
} from '@/lib/achievement-list';
import {
  achievementsByEnemy,
  CONDITION_TYPES,
  conditionDepth,
  countLeaves,
  createAchievement,
  createCondition,
  describeCondition,
  isRecord,
  MAX_CONDITION_DEPTH,
  normalizeAchievements,
  QUEST_STATUS_OPTIONS,
  safeNormalizeAchievements,
  validateAchievements,
} from '@/lib/achievement-model';
import type { AchievementReferences, ConditionType } from '@/lib/achievement-model';
import { analyzeConditionProvenance } from '@/lib/achievement-provenance';
import type { AchievementProvenanceData } from '@/lib/achievement-provenance';
import type { AchievementSimState } from '@/lib/achievement-simulator';
import { ConditionProvenancePanel } from '@/components/ConditionProvenancePanel';
import { ConditionSimulator } from '@/components/ConditionSimulator';
import { enemyHref, itemHref, questHref } from '@/lib/editor-links';

interface AchievementEditorProps {
  initialAchievements: AchievementDef[];
  initialVersion: string;
  initialIssues?: string[];
  initialSelectedId?: string;
  references: AchievementReferences;
  enemies: EnemyDef[];
  enemyVictoryFlags: Record<string, string[]>;
  initialSimState?: AchievementSimState;
  provenance: AchievementProvenanceData;
}

const STAT_LABELS: Record<keyof EnemyDef['stats'], string> = {
  maxHp: 'HP',
  maxMp: 'MP',
  attack: '攻击',
  defense: '防御',
  magic: '魔力',
  spirit: '魔防',
  speed: '速度',
  luck: '幸运',
};

const ELEMENT_LABELS: Record<string, string> = {
  physical: '物理',
  fire: '火',
  ice: '冰',
  thunder: '雷',
  holy: '光',
  dark: '暗',
};

const UNDO_LIMIT = 50;

interface EditorSnapshot {
  achievements: AchievementDef[];
  selected: number;
}

interface SaveResponse {
  ok?: boolean;
  issues?: string[];
  version?: string;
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
    ...(typeof value.version === 'string' ? { version: value.version } : {}),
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

interface ConditionEditorProps {
  condition: AchievementCondition;
  references: AchievementReferences;
  depth: number;
  removable: boolean;
  onChange: (condition: AchievementCondition) => void;
  onRemove: () => void;
}

function ConditionTypeSelect({
  value,
  depth,
  onChange,
}: {
  value: ConditionType;
  depth: number;
  onChange: (type: ConditionType) => void;
}) {
  const groupLocked =
    depth >= MAX_CONDITION_DEPTH && value !== 'all' && value !== 'any';
  return (
    <label className="condition-type">
      条件类型
      <select
        className="editor-input"
        value={value}
        onChange={(event) => onChange(event.target.value as ConditionType)}
      >
        {CONDITION_TYPES.map((option) => {
          const locked =
            groupLocked && (option.value === 'all' || option.value === 'any');
          return (
            <option key={option.value} value={option.value} disabled={locked}>
              {option.label}
              {locked ? '（已达最大深度）' : ''}
            </option>
          );
        })}
      </select>
    </label>
  );
}

function ConditionEditor({
  condition,
  references,
  depth,
  removable,
  onChange,
  onRemove,
}: ConditionEditorProps) {
  const changeType = (type: ConditionType): void => {
    if (
      (type === 'all' || type === 'any') &&
      (condition.type === 'all' || condition.type === 'any')
    ) {
      onChange({ type, conditions: condition.conditions });
      return;
    }
    if ((type === 'all' || type === 'any') && depth >= MAX_CONDITION_DEPTH) {
      return;
    }
    onChange(createCondition(type));
  };

  const typeSelect = (
    <ConditionTypeSelect value={condition.type} depth={depth} onChange={changeType} />
  );

  if (condition.type === 'all' || condition.type === 'any') {
    const updateChild = (index: number, next: AchievementCondition): void => {
      onChange({
        type: condition.type,
        conditions: condition.conditions.map((child, current) =>
          current === index ? next : child,
        ),
      });
    };
    const removeChild = (index: number): void => {
      onChange({
        type: condition.type,
        conditions: condition.conditions.filter((_, current) => current !== index),
      });
    };
    return (
      <div className="condition-node is-group">
        <div className="condition-head">
          {typeSelect}
          <span className="condition-summary">
            {describeCondition(condition, references)}
          </span>
          <button
            type="button"
            className="editor-button"
            disabled={depth >= MAX_CONDITION_DEPTH}
            title={
              depth >= MAX_CONDITION_DEPTH
                ? `最多嵌套 ${MAX_CONDITION_DEPTH} 层`
                : undefined
            }
            onClick={() =>
              onChange({
                type: condition.type,
                conditions: [...condition.conditions, createCondition('flag')],
              })
            }
          >
            添加子条件
          </button>
          {removable ? (
            <button
              type="button"
              className="editor-icon-button is-danger"
              onClick={onRemove}
              aria-label="删除条件"
            >
              ×
            </button>
          ) : null}
        </div>
        <div className="condition-children">
          {condition.conditions.map((child, index) => (
            <ConditionEditor
              key={`${index}-${child.type}`}
              condition={child}
              references={references}
              depth={depth + 1}
              removable
              onChange={(next) => updateChild(index, next)}
              onRemove={() => removeChild(index)}
            />
          ))}
          {condition.conditions.length === 0 ? (
            <p className="condition-empty">至少添加一个子条件。</p>
          ) : null}
        </div>
      </div>
    );
  }

  const fields = (() => {
    if (condition.type === 'flag') {
      return (
        <>
          <label className="grow">
            旗帜
            <input
              className="editor-input"
              list="achievement-flag-options"
              value={condition.flag}
              placeholder="例如 met_elder"
              onChange={(event) => onChange({ ...condition, flag: event.target.value })}
            />
          </label>
          <label className="narrow-status">
            状态
            <select
              className="editor-input"
              value={condition.value === false ? 'unset' : 'set'}
              onChange={(event) => {
                const unset = event.target.value === 'unset';
                onChange({
                  type: 'flag',
                  flag: condition.flag,
                  ...(unset ? { value: false } : {}),
                });
              }}
            >
              <option value="set">已设置</option>
              <option value="unset">未设置</option>
            </select>
          </label>
        </>
      );
    }
    if (condition.type === 'kill') {
      return (
        <>
          <label className="grow">
            敌人
            <select
              className="editor-input"
              value={condition.enemyId}
              onChange={(event) => onChange({ ...condition, enemyId: event.target.value })}
            >
              <option value="">（选择敌人）</option>
              {references.enemies.map((enemy) => (
                <option key={enemy.id} value={enemy.id}>
                  {enemy.name}（{enemy.id}）
                </option>
              ))}
            </select>
            {condition.enemyId ? (
              <a className="editor-link" href={enemyHref(condition.enemyId)} target="_blank" rel="noreferrer">
                在数据表中查看 ↗
              </a>
            ) : null}
          </label>
          <label className="narrow">
            数量
            <input
              className="editor-input"
              type="number"
              min={1}
              step={1}
              value={String(condition.count)}
              onChange={(event) =>
                onChange({ ...condition, count: Math.max(1, Number(event.target.value) || 1) })
              }
            />
          </label>
        </>
      );
    }
    if (condition.type === 'item') {
      return (
        <>
          <label className="grow">
            物品
            <select
              className="editor-input"
              value={condition.itemId}
              onChange={(event) => onChange({ ...condition, itemId: event.target.value })}
            >
              <option value="">（选择物品）</option>
              {references.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}（{item.id}）
                </option>
              ))}
            </select>
            {condition.itemId ? (
              <a className="editor-link" href={itemHref(condition.itemId)} target="_blank" rel="noreferrer">
                在数据表中查看 ↗
              </a>
            ) : null}
          </label>
          <label className="narrow">
            数量
            <input
              className="editor-input"
              type="number"
              min={1}
              step={1}
              value={String(condition.count)}
              onChange={(event) =>
                onChange({ ...condition, count: Math.max(1, Number(event.target.value) || 1) })
              }
            />
          </label>
        </>
      );
    }
    if (condition.type === 'quest') {
      return (
        <>
          <label className="grow">
            任务
            <select
              className="editor-input"
              value={condition.questId}
              onChange={(event) => onChange({ ...condition, questId: event.target.value })}
            >
              <option value="">（选择任务）</option>
              {references.quests.map((quest) => (
                <option key={quest.id} value={quest.id}>
                  {quest.name}（{quest.id}）
                </option>
              ))}
            </select>
            {condition.questId ? (
              <a className="editor-link" href={questHref(condition.questId)} target="_blank" rel="noreferrer">
                在任务编辑器中查看 ↗
              </a>
            ) : null}
          </label>
          <label className="narrow-status">
            状态
            <select
              className="editor-input"
              value={condition.status ?? 'any'}
              onChange={(event) => {
                const value = event.target.value;
                if (value === 'active' || value === 'completed') {
                  onChange({ ...condition, status: value });
                } else {
                  onChange({ type: 'quest', questId: condition.questId });
                }
              }}
            >
              {QUEST_STATUS_OPTIONS.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </label>
        </>
      );
    }
    return (
      <label className="grow">
        自定义键
        <input
          className="editor-input"
          value={condition.key}
          placeholder="例如 custom_event_key"
          onChange={(event) => onChange({ ...condition, key: event.target.value })}
        />
      </label>
    );
  })();

  return (
    <div className="condition-node">
      <div className="condition-row">
        {typeSelect}
        {fields}
        {removable ? (
          <button
            type="button"
            className="editor-icon-button is-danger"
            onClick={onRemove}
            aria-label="删除条件"
          >
            ×
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function AchievementEditor({
  initialAchievements,
  initialVersion,
  initialIssues,
  initialSelectedId,
  references,
  enemies,
  enemyVictoryFlags,
  initialSimState,
  provenance,
}: AchievementEditorProps) {
  const [achievements, setAchievements] = useState<AchievementDef[]>(initialAchievements);
  const achievementsRef = useRef(achievements);
  achievementsRef.current = achievements;
  const [selected, setSelected] = useState(() => {
    const index = initialSelectedId
      ? initialAchievements.findIndex((achievement) => achievement.id === initialSelectedId)
      : -1;
    return index >= 0 ? index : 0;
  });
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [tab, setTab] = useState<'achievements' | 'bestiary'>('achievements');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [serverIssues, setServerIssues] = useState<{ forJson: string; issues: string[] } | null>(
    () =>
      initialIssues && initialIssues.length > 0
        ? { forJson: JSON.stringify(initialAchievements), issues: initialIssues }
        : null,
  );
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const editRevisionRef = useRef(0);
  const [baseVersion, setBaseVersion] = useState(initialVersion);
  const baseVersionRef = useRef(initialVersion);
  const initialJson = useMemo(() => JSON.stringify(initialAchievements), [initialAchievements]);
  const [savedJson, setSavedJson] = useState(initialJson);
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);

  const entry = achievements[selected];
  const clientIssues = useMemo(
    () => validateAchievements(achievements, references),
    [achievements, references],
  );
  const currentCondition = entry?.condition;
  const questIds = useMemo(
    () => references.quests.map((quest) => quest.id),
    [references.quests],
  );
  const provenanceAnalysis = useMemo(
    () =>
      currentCondition
        ? analyzeConditionProvenance(currentCondition, provenance, { questIds })
        : null,
    [currentCondition, provenance, questIds],
  );
  const currentJson = useMemo(() => JSON.stringify(achievements), [achievements]);
  const dirty = currentJson !== savedJson;
  const shownIssues =
    serverIssues && serverIssues.forJson === currentJson
      ? serverIssues.issues
      : clientIssues;

  const categories = useMemo(
    () =>
      [
        ...new Set(
          achievements
            .map((achievement) => achievement.category?.trim() ?? '')
            .filter((category) => category.length > 0),
        ),
      ].sort((left, right) => left.localeCompare(right, 'zh-CN')),
    [achievements],
  );

  const visibleAchievements = useMemo(
    () =>
      filterAchievementEntries(achievements, {
        search,
        category: categoryFilter,
      }),
    [achievements, categoryFilter, search],
  );
  const selectedVisiblePosition = visibleAchievements.findIndex(
    (item) => item.index === selected,
  );
  const canMoveUp = selectedVisiblePosition > 0;
  const canMoveDown =
    selectedVisiblePosition >= 0 &&
    selectedVisiblePosition < visibleAchievements.length - 1;

  const hiddenCount = achievements.filter((achievement) => achievement.hidden).length;
  const totalPoints = achievements.reduce(
    (sum, achievement) => sum + (achievement.points ?? 0),
    0,
  );

  const visibleEnemies = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return enemies.filter((enemy) => {
      if (!keyword) {
        return true;
      }
      return (
        enemy.id.toLowerCase().includes(keyword) ||
        enemy.name.toLowerCase().includes(keyword) ||
        enemy.description.toLowerCase().includes(keyword)
      );
    });
  }, [enemies, search]);

  const enemyAchievementIndex = useMemo(
    () => achievementsByEnemy(achievements, enemyVictoryFlags),
    [achievements, enemyVictoryFlags],
  );

  const clearServerFeedback = useCallback((): void => {
    setServerIssues(null);
    setNotice('');
  }, []);

  const applyAchievements = useCallback(
    (
      updater: (current: AchievementDef[]) => AchievementDef[],
      nextSelected?: number | ((currentSelected: number) => number),
    ): void => {
      const current = achievementsRef.current;
      const next = updater(current);
      if (next === current) {
        return;
      }
      setUndoStack((stack) => [
        ...stack.slice(-(UNDO_LIMIT - 1)),
        { achievements: current, selected: selectedRef.current },
      ]);
      setRedoStack([]);
      achievementsRef.current = next;
      setAchievements(next);
      if (nextSelected !== undefined) {
        const resolved =
          typeof nextSelected === 'function'
            ? nextSelected(selectedRef.current)
            : nextSelected;
        selectedRef.current = resolved;
        setSelected(resolved);
      }
      editRevisionRef.current += 1;
      clearServerFeedback();
    },
    [clearServerFeedback],
  );

  const updateAchievement = useCallback(
    (patch: Partial<AchievementDef>): void => {
      const target = selectedRef.current;
      applyAchievements((current) => {
        if (!current[target]) {
          return current;
        }
        return current.map((achievement, index) =>
          index === target ? { ...achievement, ...patch } : achievement,
        );
      });
    },
    [applyAchievements],
  );

  const updateCondition = useCallback(
    (condition: AchievementCondition): void => {
      updateAchievement({ condition });
    },
    [updateAchievement],
  );

  const addAchievement = (): void => {
    const current = achievementsRef.current;
    let id = 'new_achievement';
    let suffix = 2;
    while (current.some((achievement) => achievement.id === id)) {
      id = `new_achievement_${suffix}`;
      suffix += 1;
    }
    const next = createAchievement(id);
    const filterActive = search.trim() !== '' || categoryFilter !== 'all';
    const visibleAfter = isAchievementVisible(next, {
      search,
      category: categoryFilter,
    });
    applyAchievements((list) => [...list, next], current.length);
    if (filterActive && !visibleAfter) {
      setSearch('');
      setCategoryFilter('all');
      setNotice('新成就不在当前筛选范围内，已清空筛选');
    }
  };

  const duplicateAchievement = (): void => {
    const current = achievementsRef.current;
    const sourceIndex = selectedRef.current;
    const source = current[sourceIndex];
    if (!source) {
      return;
    }
    let id = `${source.id}_copy`;
    let suffix = 2;
    while (current.some((achievement) => achievement.id === id)) {
      id = `${source.id}_copy_${suffix}`;
      suffix += 1;
    }
    const copy = { ...structuredClone(source), id, title: `${source.title}（副本）` };
    const insertIndex = sourceIndex + 1;
    const filterActive = search.trim() !== '' || categoryFilter !== 'all';
    const visibleAfter = isAchievementVisible(copy, {
      search,
      category: categoryFilter,
    });
    applyAchievements(
      (list) => [...list.slice(0, insertIndex), copy, ...list.slice(insertIndex)],
      insertIndex,
    );
    if (filterActive && !visibleAfter) {
      setSearch('');
      setCategoryFilter('all');
      setNotice('副本不在当前筛选范围内，已清空筛选');
    }
  };

  const moveSelected = (delta: -1 | 1): void => {
    const visibleIndices = visibleAchievements.map((item) => item.index);
    const result = moveVisibleAchievement(
      achievementsRef.current,
      visibleIndices,
      selectedVisiblePosition,
      delta,
      selectedRef.current,
    );
    if (!result) {
      return;
    }
    applyAchievements(() => result.achievements, result.selectedIndex);
  };

  const reorderVisible = (fromActual: number, toActual: number): void => {
    const visibleIndices = visibleAchievements.map((item) => item.index);
    const fromVisible = visibleAchievements.findIndex((item) => item.index === fromActual);
    const toVisible = visibleAchievements.findIndex((item) => item.index === toActual);
    const result = reorderVisibleAchievements(
      achievementsRef.current,
      visibleIndices,
      fromVisible,
      toVisible,
      selectedRef.current,
    );
    if (!result) {
      return;
    }
    applyAchievements(() => result.achievements, result.selectedIndex);
  };

  const deleteAchievement = (): void => {
    const current = achievementsRef.current;
    const targetIndex = selectedRef.current;
    const target = current[targetIndex];
    if (!target) {
      return;
    }
    if (!window.confirm(`确定删除成就「${target.title}」吗？`)) {
      return;
    }
    const visibleEntries = filterAchievementEntries(current, {
      search,
      category: categoryFilter,
    });
    const next = current.filter((_, index) => index !== targetIndex);
    const nextSelected = nextSelectionAfterDelete(visibleEntries, targetIndex, next.length);
    applyAchievements(() => next, nextSelected);
  };

  const undo = useCallback((): void => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) {
      return;
    }
    const current: EditorSnapshot = {
      achievements: achievementsRef.current,
      selected: selectedRef.current,
    };
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack.slice(-(UNDO_LIMIT - 1)), current]);
    achievementsRef.current = previous.achievements;
    setAchievements(previous.achievements);
    const clamped = Math.max(
      0,
      Math.min(previous.selected, previous.achievements.length - 1),
    );
    selectedRef.current = clamped;
    setSelected(clamped);
    editRevisionRef.current += 1;
    clearServerFeedback();
    setNotice('已撤销');
  }, [clearServerFeedback, undoStack]);

  const redo = useCallback((): void => {
    const next = redoStack[redoStack.length - 1];
    if (!next) {
      return;
    }
    const current: EditorSnapshot = {
      achievements: achievementsRef.current,
      selected: selectedRef.current,
    };
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack.slice(-(UNDO_LIMIT - 1)), current]);
    achievementsRef.current = next.achievements;
    setAchievements(next.achievements);
    const clamped = Math.max(0, Math.min(next.selected, next.achievements.length - 1));
    selectedRef.current = clamped;
    setSelected(clamped);
    editRevisionRef.current += 1;
    clearServerFeedback();
    setNotice('已重做');
  }, [clearServerFeedback, redoStack]);

  const downloadJson = (): void => {
    const normalized = normalizeAchievements(achievementsRef.current);
    const blob = new Blob([`${JSON.stringify(normalized, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'achievements.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice('已导出 achievements.json');
  };

  const importJson = async (file: File): Promise<void> => {
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await file.text()) as unknown;
      } catch {
        throw new Error('JSON 解析失败，请检查文件格式');
      }
      if (!Array.isArray(parsed)) {
        throw new Error('成就 JSON 必须是数组');
      }
      if (dirty && !window.confirm('导入会替换当前所有成就，确定继续？')) {
        return;
      }
      const normalizedResult = safeNormalizeAchievements(parsed);
      const validationIssues = validateAchievements(parsed, references);
      const combinedIssues = [...validationIssues];
      for (const issue of normalizedResult.issues) {
        if (!combinedIssues.includes(issue)) {
          combinedIssues.push(issue);
        }
      }
      const next = normalizedResult.achievements;
      applyAchievements(() => next, 0);
      setSearch('');
      setCategoryFilter('all');
      if (combinedIssues.length > 0) {
        setServerIssues({
          forJson: JSON.stringify(next),
          issues: combinedIssues,
        });
        setNotice(
          `已导入 ${next.length} 条成就（含 ${combinedIssues.length} 项待处理，尚未保存）`,
        );
      } else {
        setNotice(`已导入 ${next.length} 条成就（尚未保存）`);
      }
    } catch (error) {
      setServerIssues({
        forJson: JSON.stringify(achievementsRef.current),
        issues: [error instanceof Error ? error.message : '导入失败'],
      });
      setNotice('');
    }
  };

  const switchTab = (next: 'achievements' | 'bestiary'): void => {
    setTab(next);
    setSearch('');
    setCategoryFilter('all');
    clearServerFeedback();
  };

  const openAchievement = (achievementId: string): void => {
    const index = achievementsRef.current.findIndex(
      (achievement) => achievement.id === achievementId,
    );
    if (index < 0) {
      return;
    }
    setTab('achievements');
    setSearch('');
    setCategoryFilter('all');
    selectedRef.current = index;
    setSelected(index);
    clearServerFeedback();
  };

  const save = useCallback(async (): Promise<void> => {
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const requestRevision = editRevisionRef.current;
    const requestSnapshotJson = JSON.stringify(achievementsRef.current);
    const normalized = normalizeAchievements(achievementsRef.current);
    const requestJson = JSON.stringify(normalized);
    const requestVersion = baseVersionRef.current;
    setServerIssues(null);
    setNotice('');
    const unchanged = (): boolean =>
      editRevisionRef.current === requestRevision &&
      JSON.stringify(achievementsRef.current) === requestSnapshotJson;
    try {
      const response = await fetch('/api/achievements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          achievements: normalized,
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
      if (response.status === 409 || result.conflict === true) {
        const conflictIssues =
          issues.length > 0
            ? issues
            : ['内容文件已被其它编辑器或标签页修改，请刷新后重试'];
        if (unchanged()) {
          setServerIssues({ forJson: requestSnapshotJson, issues: conflictIssues });
          const reload = window.confirm(
            'achievements.json 已被其它编辑器或标签页修改。是否刷新页面并加载最新内容？\n取消将保留当前编辑，但刷新后才能再次保存。',
          );
          if (reload) {
            window.location.reload();
          }
        } else {
          setNotice('保存冲突：文件已被其它编辑器修改，保存期间的新编辑已保留，请刷新后重试');
        }
        return;
      }
      if (response.ok && result.ok === true) {
        const version = result.version ?? requestVersion;
        setSavedJson(requestJson);
        baseVersionRef.current = version;
        setBaseVersion(version);
        if (unchanged()) {
          achievementsRef.current = normalized;
          setAchievements(normalized);
          setServerIssues(null);
          setNotice('已保存到 achievements.json');
        } else {
          setServerIssues(null);
          setNotice('已保存，但保存期间的新编辑尚未保存');
        }
        return;
      }
      const errorIssues =
        issues.length > 0
          ? issues
          : [response.ok ? '保存失败' : `保存失败（HTTP ${response.status}）`];
      if (unchanged()) {
        setServerIssues({ forJson: requestSnapshotJson, issues: errorIssues });
        setNotice('');
      } else {
        setNotice('保存失败，但保存期间的新编辑已保留，请重新保存');
      }
    } catch (error) {
      if (unchanged()) {
        setServerIssues({
          forJson: requestSnapshotJson,
          issues: [error instanceof Error ? error.message : '保存失败'],
        });
        setNotice('');
      } else {
        setNotice('保存失败，但保存期间的新编辑已保留，请重新保存');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, []);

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
        if (!savingRef.current && clientIssues.length === 0) {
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
  }, [clientIssues.length, redo, save, undo]);

  const itemName = (itemId: string): string =>
    references.items.find((item) => item.id === itemId)?.name ?? itemId;
  const skillName = (skillId: string): string =>
    references.skills.find((skill) => skill.id === skillId)?.name ?? skillId;

  return (
    <div className="editor-shell">
      <datalist id="achievement-icon-options">
        {(references.icons ?? []).map((icon) => (
          <option key={icon} value={icon} />
        ))}
      </datalist>
      <datalist id="achievement-flag-options">
        {references.flags.map((flag) => (
          <option key={flag} value={flag} />
        ))}
      </datalist>

      <header className="editor-top">
        <div>
          <p className="editor-kicker">COLLECTION EDITOR</p>
          <h1>图鉴 / 成就编辑器</h1>
          <p className="editor-muted">
            直接读写 achievements.json · 条件树 / 条件来源 / 演出关联 / 试算模拟 / 引用校验 / 图鉴预览 · 引用可跳转 · Ctrl+Z 撤销 · Ctrl+S 保存 · 内容版本{' '}
            {baseVersion.slice(0, 8) || '未知'}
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
          {tab === 'achievements' ? (
            <>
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
              <button type="button" className="editor-button" onClick={addAchievement}>
                新建成就
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="editor-button is-primary"
            disabled={saving || clientIssues.length > 0}
            onClick={save}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </header>

      <nav className="editor-tabs">
        <button
          type="button"
          className={`editor-tab${tab === 'achievements' ? ' is-active' : ''}`}
          onClick={() => switchTab('achievements')}
        >
          成就
          <span className="editor-tab-count">{achievements.length}</span>
        </button>
        <button
          type="button"
          className={`editor-tab${tab === 'bestiary' ? ' is-active' : ''}`}
          onClick={() => switchTab('bestiary')}
        >
          图鉴
          <span className="editor-tab-count">{enemies.length}</span>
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

      {tab === 'achievements' && provenanceAnalysis && provenanceAnalysis.missingCount > 0 ? (
        <div className="editor-provenance-notice">
          <strong>条件来源提示（不阻止保存）</strong>
          <span>
            当前成就有 {provenanceAnalysis.missingCount} 个叶子条件未找到静态来源，可能由运行时代码动态写入或发放；详见下方「条件来源」面板。
          </span>
        </div>
      ) : null}

      {notice && !dirty ? <div className="editor-notice">{notice}</div> : null}

      {tab === 'achievements' ? (
        <div className="editor-body">
          <aside className="editor-list">
            <div className="editor-list-search">
              <input
                className="editor-input"
                placeholder="搜索成就 ID / 标题 / 描述 / 分类"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select
                className="editor-input"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="all">全部分类</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
                <option value="未分类">未分类</option>
              </select>
              <small className="editor-hint">
                {visibleAchievements.length} 项 · 隐藏 {hiddenCount} · 总点数 {totalPoints}
              </small>
            </div>
            {visibleAchievements.map(({ achievement, index }) => (
              <button
                key={`${achievement.id}-${index}`}
                type="button"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(index));
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const raw = event.dataTransfer.getData('text/plain');
                  if (raw === '') {
                    return;
                  }
                  const from = Number(raw);
                  if (Number.isInteger(from)) {
                    reorderVisible(from, index);
                  }
                }}
                className={`editor-list-item${index === selected ? ' is-active' : ''}`}
                onClick={() => {
                  selectedRef.current = index;
                  setSelected(index);
                }}
              >
                <span className={`editor-kind${achievement.hidden ? ' hidden' : ''}`}>
                  {achievement.hidden ? '隐藏' : '成就'}
                </span>
                <span>
                  <strong>{achievement.title || '未命名'}</strong>
                  <small>{describeCondition(achievement.condition, references)}</small>
                </span>
              </button>
            ))}
            {visibleAchievements.length === 0 ? (
              <p className="editor-empty">没有匹配的成就</p>
            ) : null}
          </aside>

          <section className="editor-panel">
            {!entry ? (
              <div className="editor-empty">选择或新建一个成就</div>
            ) : (
              <>
                <div className="editor-card">
                  <div className="editor-card-head">
                    <h2>成就 · {entry.title || '未命名'}</h2>
                    <div className="editor-card-head-tools">
                      <button
                        type="button"
                        className="editor-button"
                        disabled={!canMoveUp}
                        onClick={() => moveSelected(-1)}
                      >
                        上移
                      </button>
                      <button
                        type="button"
                        className="editor-button"
                        disabled={!canMoveDown}
                        onClick={() => moveSelected(1)}
                      >
                        下移
                      </button>
                      <button
                        type="button"
                        className="editor-button"
                        onClick={duplicateAchievement}
                      >
                        复制
                      </button>
                      <button
                        type="button"
                        className="editor-button is-danger"
                        onClick={deleteAchievement}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                  <div className="editor-row">
                    <label>
                      成就 ID
                      <input
                        className="editor-input"
                        value={entry.id}
                        onChange={(event) => updateAchievement({ id: event.target.value })}
                      />
                      <small className="editor-hint">
                        修改 ID 会使旧存档中的解锁记录失效
                      </small>
                    </label>
                    <label className="editor-check">
                      <input
                        type="checkbox"
                        checked={entry.hidden === true}
                        onChange={(event) =>
                          updateAchievement({ hidden: event.target.checked || undefined })
                        }
                      />
                      隐藏成就（解锁前不显示标题与描述）
                    </label>
                    <label className="editor-field is-wide">
                      标题
                      <input
                        className="editor-input"
                        value={entry.title}
                        onChange={(event) => updateAchievement({ title: event.target.value })}
                      />
                    </label>
                    <label className="editor-field is-wide">
                      描述
                      <textarea
                        className="editor-input"
                        value={entry.description}
                        onChange={(event) =>
                          updateAchievement({ description: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      成就点数
                      <input
                        className="editor-input"
                        type="number"
                        min={0}
                        step={1}
                        value={entry.points ?? 0}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          updateAchievement({
                            points: Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0,
                          });
                        }}
                      />
                    </label>
                    <label>
                      分类 / 平台
                      <input
                        className="editor-input"
                        placeholder="如 主线、支线、Steam"
                        value={entry.category ?? ''}
                        onChange={(event) =>
                          updateAchievement({ category: event.target.value || undefined })
                        }
                      />
                    </label>
                    <label>
                      图标资源名
                      <input
                        className="editor-input"
                        list="achievement-icon-options"
                        placeholder="缺省使用通用图标"
                        value={entry.icon ?? ''}
                        onChange={(event) =>
                          updateAchievement({ icon: event.target.value || undefined })
                        }
                      />
                    </label>
                  </div>
                </div>

                <div className="editor-card">
                  <div className="editor-card-head">
                    <h2>解锁条件</h2>
                    <span className="editor-hint">
                      {countLeaves(entry.condition)} 个叶子条件 · 深度{' '}
                      {conditionDepth(entry.condition)} / {MAX_CONDITION_DEPTH}
                    </span>
                  </div>
                  <p className="editor-hint">
                    AND / OR 组可嵌套，最多 {MAX_CONDITION_DEPTH} 层；旗帜可要求已设置或未设置，任务状态可选任意状态；旗帜与自定义键由内容包或运行时写入。
                  </p>
                  <div className="condition-root">
                    <ConditionEditor
                      condition={entry.condition}
                      references={references}
                      depth={1}
                      removable={false}
                      onChange={updateCondition}
                      onRemove={() => undefined}
                    />
                  </div>
                </div>

                {provenanceAnalysis ? (
                  <ConditionProvenancePanel
                    achievementId={entry.id}
                    references={references}
                    provenance={provenance}
                    analysis={provenanceAnalysis}
                  />
                ) : null}

                <ConditionSimulator
                  key={`${selected}-${achievements.length}`}
                  condition={entry.condition}
                  references={references}
                  initialSimState={initialSimState}
                />
              </>
            )}
          </section>
        </div>
      ) : (
        <section>
          <div className="bestiary-toolbar">
            <input
              className="editor-input"
              placeholder="搜索图鉴 ID / 名称 / 描述"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <span className="editor-hint">共 {visibleEnemies.length} 条图鉴记录</span>
          </div>
          <div className="bestiary-grid">
            {visibleEnemies.map((enemy) => {
              const related = enemyAchievementIndex.get(enemy.id) ?? [];
              return (
                <article className="bestiary-card" key={enemy.id}>
                  <div className="bestiary-head">
                    <h2>{enemy.name}</h2>
                    <div className="bestiary-head-links">
                      <span className="badge">{enemy.id}</span>
                      <a
                        className="editor-link"
                        href={enemyHref(enemy.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        在数据表中查看 ↗
                      </a>
                    </div>
                  </div>
                  <p className="bestiary-desc">{enemy.description}</p>
                  <div className="bestiary-meta">
                    <span className="badge">属性 {ELEMENT_LABELS[enemy.element] ?? enemy.element}</span>
                    {enemy.weakness ? (
                      <span className="badge weak">
                        弱点 {ELEMENT_LABELS[enemy.weakness] ?? enemy.weakness}
                      </span>
                    ) : null}
                    {enemy.resist ? (
                      <span className="badge resist">
                        抗性 {ELEMENT_LABELS[enemy.resist] ?? enemy.resist}
                      </span>
                    ) : null}
                    {enemy.boss ? <span className="badge boss">BOSS</span> : null}
                    <span className="badge">EXP {enemy.exp}</span>
                    <span className="badge">金币 {enemy.gold}</span>
                  </div>
                  <div className="bestiary-stats">
                    {(Object.keys(STAT_LABELS) as (keyof EnemyDef['stats'])[]).map((key) => (
                      <span key={key}>
                        {STAT_LABELS[key]} {enemy.stats[key]}
                      </span>
                    ))}
                  </div>
                  <div className="bestiary-section">
                    <strong>行动：</strong>
                    {enemy.actions.length === 0
                      ? '普通攻击'
                      : enemy.actions
                          .map((action) => `${skillName(action.skillId)} ×${action.weight}`)
                          .join('、')}
                  </div>
                  <div className="bestiary-section">
                    <strong>掉落：</strong>
                    {enemy.drops?.length
                      ? enemy.drops
                          .map(
                            (drop) =>
                              `${itemName(drop.itemId)} ${Math.round(drop.chance * 100)}%`,
                          )
                          .join('、')
                      : '无'}
                  </div>
                  {enemy.phases?.length ? (
                    <div className="bestiary-section">
                      <strong>阶段：</strong>
                      {enemy.phases.map((phase, phaseIndex) => (
                        <span key={`${phase.id}-${phaseIndex}`} title={phase.message ?? undefined}>
                          {phaseIndex > 0 ? '、' : ''}
                          {phase.name ?? phase.id}
                          {typeof phase.hpBelow === 'number'
                            ? `（HP ≤ ${Math.round(phase.hpBelow * 100)}%）`
                            : ''}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div className="bestiary-section">
                    <strong>相关成就：</strong>
                    {related.length > 0 ? (
                      <span className="bestiary-achievements">
                        {related.map((achievement, achievementIndex) => (
                          <button
                            key={`${achievement.id}-${achievementIndex}`}
                            type="button"
                            className="bestiary-achievement-link"
                            onClick={() => openAchievement(achievement.id)}
                          >
                            {achievement.title || achievement.id}
                          </button>
                        ))}
                      </span>
                    ) : (
                      '无关联成就'
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {visibleEnemies.length === 0 ? (
            <p className="editor-empty">没有匹配的图鉴记录</p>
          ) : null}
        </section>
      )}
    </div>
  );
}
