'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { QuestDef, QuestRequirement, QuestStageDef } from '@sylvie/types';

import {
  createQuest,
  createStage,
  duplicateStage,
  makeRequirement,
  moveStage,
  normalizeQuest,
  reorderStage,
  requirementKind,
  STAGE_REQUIREMENT_KINDS,
  validateQuestMap,
} from '@/lib/quest-model';
import type {
  QuestFlowIndex,
  QuestReferences,
  StageRequirementKind,
} from '@/lib/quest-model';
import {
  achievementHref,
  dialogueHref,
  enemyHref,
  itemHref,
} from '@/lib/editor-links';

interface QuestEditorProps {
  initialQuests: Record<string, QuestDef>;
  references: QuestReferences;
  initialSelected?: string;
  flow: QuestFlowIndex;
}

const LINK_KIND_LABELS: Record<string, string> = {
  start: '开始',
  advance: '推进',
  complete: '完成',
  condition: '条件',
};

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

export function QuestEditor({
  initialQuests,
  references,
  initialSelected,
  flow,
}: QuestEditorProps) {
  const [quests, setQuests] = useState(initialQuests);
  const [selected, setSelected] = useState(
    initialSelected ?? Object.keys(initialQuests)[0] ?? '',
  );
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'main' | 'side'>('all');
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [idDraft, setIdDraft] = useState(
    initialSelected ?? Object.keys(initialQuests)[0] ?? '',
  );
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initialQuests));
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const quest = quests[selected];
  const clientIssues = useMemo(
    () => validateQuestMap(quests, references),
    [quests, references],
  );
  const dirty = useMemo(() => JSON.stringify(quests) !== savedJson, [quests, savedJson]);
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

  const updateQuest = (patch: Partial<QuestDef>): void => {
    if (!quest) {
      return;
    }
    setQuests((current) => ({
      ...current,
      [selected]: { ...quest, ...patch },
    }));
  };

  const updateStage = (index: number, patch: Partial<QuestStageDef>): void => {
    if (!quest) {
      return;
    }
    updateQuest({
      stages: quest.stages.map((stage, stageIndex) =>
        stageIndex === index ? { ...stage, ...patch } : stage,
      ),
    });
  };

  const addQuest = (): void => {
    let id = 'new_quest';
    let suffix = 2;
    while (quests[id]) {
      id = `new_quest_${suffix}`;
      suffix += 1;
    }
    const next = createQuest(id);
    setQuests((current) => ({ ...current, [id]: next }));
    setSelected(id);
    setIdDraft(id);
  };

  const duplicateQuest = (): void => {
    if (!quest) {
      return;
    }
    let id = `${selected}_copy`;
    let suffix = 2;
    while (quests[id]) {
      id = `${selected}_copy_${suffix}`;
      suffix += 1;
    }
    const copy: QuestDef = {
      ...structuredClone(quest),
      id,
      title: `${quest.title}（副本）`,
    };
    setQuests((current) => ({ ...current, [id]: copy }));
    setSelected(id);
    setIdDraft(id);
    setIssues([]);
    setMessage('');
  };

  const downloadJson = (): void => {
    const normalized = Object.fromEntries(
      Object.entries(quests).map(([id, entry]) => [id, normalizeQuest(id, entry)]),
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
    setMessage('已导出 quests.json');
  };

  const importJson = async (file: File): Promise<void> => {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('任务 JSON 必须是以任务 ID 为键的对象');
      }
      if (dirty && !window.confirm('导入会替换当前所有任务，确定继续？')) {
        return;
      }
      const next = parsed as Record<string, QuestDef>;
      setQuests(next);
      const first = Object.keys(next)[0] ?? '';
      setSelected(first);
      setIdDraft(first);
      setIssues([]);
      setMessage(`已导入 ${Object.keys(next).length} 个任务（尚未保存）`);
    } catch (error) {
      setIssues([error instanceof Error ? error.message : '导入失败']);
    }
  };

  const deleteQuest = (): void => {
    if (!quest) {
      return;
    }
    if (!window.confirm(`确定删除任务「${quest.title}」吗？`)) {
      return;
    }
    const next = { ...quests };
    delete next[selected];
    const nextId = Object.keys(next)[0] ?? '';
    setQuests(next);
    setSelected(nextId);
    setIdDraft(nextId);
  };

  const renameQuest = (): void => {
    if (!quest) {
      return;
    }
    const nextId = idDraft.trim();
    if (!nextId || nextId === selected) {
      return;
    }
    if (quests[nextId]) {
      setIssues([`任务 ID 已存在：${nextId}`]);
      return;
    }
    setQuests((current) => {
      const next: Record<string, QuestDef> = {};
      for (const [id, entry] of Object.entries(current)) {
        next[id === selected ? nextId : id] = id === selected ? { ...entry, id: nextId } : entry;
      }
      return next;
    });
    setSelected(nextId);
    setIssues([]);
  };

  const save = useCallback(async (): Promise<void> => {
    setSaving(true);
    setMessage('');
    try {
      const normalized = Object.fromEntries(
        Object.entries(quests).map(([id, entry]) => [id, normalizeQuest(id, entry)]),
      );
      const response = await fetch('/api/quests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quests: normalized }),
      });
      const result = (await response.json()) as { ok: boolean; issues?: string[] };
      if (result.ok) {
        setQuests(normalized);
        setSavedJson(JSON.stringify(normalized));
        setIssues([]);
        setMessage('已保存到 quests.json');
      } else {
        setIssues(result.issues ?? ['保存失败']);
      }
    } catch (error) {
      setIssues([error instanceof Error ? error.message : '保存失败']);
    } finally {
      setSaving(false);
    }
  }, [quests]);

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
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') {
        return;
      }
      event.preventDefault();
      if (!saving) {
        void save();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [save, saving]);

  const changeRequirement = (index: number, kind: StageRequirementKind): void => {
    const stage = quest?.stages[index];
    if (!stage) {
      return;
    }
    updateStage(index, { requirement: makeRequirement(kind) });
  };

  return (
    <div className="editor-shell">
      <header className="editor-top">
        <div>
          <p className="editor-kicker">QUEST EDITOR</p>
          <h1>任务编辑器</h1>
          <p className="editor-muted">
            直接读写 quests.json · 阶段 / 目标 / 奖励 · 引用可跳转数据表 · Ctrl+S 保存
          </p>
        </div>
        <div className="editor-actions">
          {dirty ? <span className="editor-dirty">未保存更改</span> : null}
          {message ? <span className="editor-saved">{message}</span> : null}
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
          <button type="button" className="editor-button is-primary" disabled={saving} onClick={save}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </header>

      {issues.length > 0 || clientIssues.length > 0 ? (
        <div className="editor-issues">
          <strong>需要处理</strong>
          <ul>
            {(issues.length > 0 ? issues : clientIssues).map((issue) => (
              <li key={issue}>{issue}</li>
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
                onClick={() => {
                  setSelected(id);
                  setIdDraft(id);
                  setIssues([]);
                  setMessage('');
                }}
              >
                <span className={`editor-kind ${entry.kind}`}>
                  {entry.kind === 'main' ? '主线' : '支线'}
                </span>
                <span>
                  <strong>{entry.title || id}</strong>
                  <small>{id} · {entry.stages.length} 阶段</small>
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
                              onClick={() => updateQuest({ stages: moveStage(quest.stages, index, -1) })}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="editor-icon-button"
                              disabled={index === quest.stages.length - 1}
                              onClick={() => updateQuest({ stages: moveStage(quest.stages, index, 1) })}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              className="editor-icon-button is-danger"
                              disabled={quest.stages.length <= 1}
                              onClick={() =>
                                updateQuest({
                                  stages: quest.stages.filter((_, stageIndex) => stageIndex !== index),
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
                            onChange={(event) => updateStage(index, { objective: event.target.value })}
                          />
                        </label>
                        <div className="editor-row">
                          <label>
                            目标条件
                            <select
                              className="editor-input"
                              value={kind}
                              onChange={(event) =>
                                changeRequirement(index, event.target.value as StageRequirementKind)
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
                              value={requirement.flag}
                              onChange={(event) =>
                                updateStage(index, {
                                  requirement: { ...requirement, flag: event.target.value },
                                })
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
                                  updateStage(index, {
                                    requirement: { ...requirement, itemId: event.target.value },
                                  })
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
                                value={requirement.count}
                                onChange={(event) =>
                                  updateStage(index, {
                                    requirement: {
                                      ...requirement,
                                      count: Number(event.target.value) || 1,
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
                                  updateStage(index, {
                                    requirement: { ...requirement, enemyId: event.target.value },
                                  })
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
                                value={requirement.count}
                                onChange={(event) =>
                                  updateStage(index, {
                                    requirement: {
                                      ...requirement,
                                      count: Number(event.target.value) || 1,
                                    },
                                  })
                                }
                              />
                            </label>
                          </div>
                        ) : null}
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
                      value={quest.rewards?.gold ?? 0}
                      onChange={(event) =>
                        updateQuest({
                          rewards: { ...quest.rewards, gold: Number(event.target.value) || 0 },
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
                      value={quest.rewards?.exp ?? 0}
                      onChange={(event) =>
                        updateQuest({
                          rewards: { ...quest.rewards, exp: Number(event.target.value) || 0 },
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
                                itemIndex === index ? { ...entry, itemId: event.target.value } : entry,
                              ),
                            },
                          })
                        }
                      />
                      <input
                        className="editor-input is-number"
                        type="number"
                        min={1}
                        value={item.count}
                        onChange={(event) =>
                          updateQuest({
                            rewards: {
                              ...quest.rewards,
                              items: (quest.rewards?.items ?? []).map((entry, itemIndex) =>
                                itemIndex === index
                                  ? { ...entry, count: Number(event.target.value) || 1 }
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
                          <small>
                            {STAGE_REQUIREMENT_KINDS.find(
                              (kind) => kind.value === stage.requirement?.type,
                            )?.label ?? stage.requirement.type}
                            {stage.requirement.label ? ` · ${stage.requirement.label}` : ''}
                            {stage.requirement.type === 'item' ||
                            stage.requirement.type === 'kill'
                              ? ` × ${stage.requirement.count}`
                              : ''}
                          </small>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                  <div className="quest-preview-rewards">
                    <span>金币 {quest.rewards?.gold ?? 0}</span>
                    <span>经验 {quest.rewards?.exp ?? 0}</span>
                    {(quest.rewards?.items ?? []).map((item, index) => (
                      <span key={`${item.itemId}-${index}`}>
                        {references.items.find((entry) => entry.id === item.itemId)?.name ??
                          item.itemId}{' '}
                        × {item.count}
                      </span>
                    ))}
                  </div>
                </div>
              </section>

              <section className="editor-card">
                <div className="editor-card-head">
                  <h2>引用与流程</h2>
                  <span className="editor-muted">
                    {flow[selected]?.dialogues.length ?? 0} 处对话 ·{' '}
                    {flow[selected]?.achievements.length ?? 0} 个成就
                  </span>
                </div>
                {flow[selected]?.dialogues.length ? (
                  <div className="quest-flow-list">
                    {flow[selected]!.dialogues.map((link, index) => (
                      <div className="quest-flow-row" key={`${link.dialogueId}-${link.nodeId}-${index}`}>
                        <span className={`quest-link-kind ${link.kind}`}>
                          {LINK_KIND_LABELS[link.kind] ?? link.kind}
                        </span>
                        <span className="quest-flow-main">
                          <strong>{link.dialogueId}</strong>
                          <small>
                            {link.nodeId} · {link.detail}
                          </small>
                        </span>
                        <a
                          className="editor-link"
                          href={dialogueHref(link.dialogueId, link.nodeId)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          在对话编辑器中打开 ↗
                        </a>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="editor-muted">当前任务还没有被任何对话开始、推进或作为条件引用。</p>
                )}
                {flow[selected]?.achievements.length ? (
                  <div className="quest-flow-achievements">
                    <h3>关联成就</h3>
                    <div className="quest-flow-list">
                      {flow[selected]!.achievements.map((achievement) => (
                        <div className="quest-flow-row" key={achievement.id}>
                          <span className="quest-link-kind condition">成就</span>
                          <span className="quest-flow-main">
                            <strong>{achievement.title}</strong>
                            <small>{achievement.id}</small>
                          </span>
                          <a
                            className="editor-link"
                            href={achievementHref(achievement.id)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            在成就编辑器中打开 ↗
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </section>

              <div className="editor-footer">
                <button type="button" className="editor-button" onClick={duplicateQuest}>
                  复制任务
                </button>
                <button type="button" className="editor-button is-danger" onClick={deleteQuest}>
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
        {(references.flags ?? []).map((flag) => (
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
    </div>
  );
}
