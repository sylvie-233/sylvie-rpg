'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { QuestDef, QuestRequirement, QuestStageDef } from '@sylvie/types';

import {
  createQuest,
  createStage,
  makeRequirement,
  moveStage,
  normalizeQuest,
  requirementKind,
  STAGE_REQUIREMENT_KINDS,
  validateQuestMap,
} from '@/lib/quest-model';
import type { QuestReferences, StageRequirementKind } from '@/lib/quest-model';
import { enemyHref, itemHref } from '@/lib/editor-links';

interface QuestEditorProps {
  initialQuests: Record<string, QuestDef>;
  references: QuestReferences;
  initialSelected?: string;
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

export function QuestEditor({
  initialQuests,
  references,
  initialSelected,
}: QuestEditorProps) {
  const [quests, setQuests] = useState(initialQuests);
  const [selected, setSelected] = useState(
    initialSelected ?? Object.keys(initialQuests)[0] ?? '',
  );
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [idDraft, setIdDraft] = useState(
    initialSelected ?? Object.keys(initialQuests)[0] ?? '',
  );
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initialQuests));

  const quest = quests[selected];
  const clientIssues = useMemo(
    () => validateQuestMap(quests, references),
    [quests, references],
  );
  const dirty = useMemo(() => JSON.stringify(quests) !== savedJson, [quests, savedJson]);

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
          {Object.entries(quests)
            .sort(([, a], [, b]) => a.title.localeCompare(b.title, 'zh-CN'))
            .map(([id, entry]) => (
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
                      <div className="editor-stage" key={index}>
                        <div className="editor-stage-head">
                          <strong>阶段 {index + 1}</strong>
                          <div className="editor-stage-tools">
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

              <div className="editor-footer">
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
