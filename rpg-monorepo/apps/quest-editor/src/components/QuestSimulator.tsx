'use client';

import { useMemo, useState } from 'react';

import type { QuestDef } from '@sylvie/types';

import type { QuestFlowLinks } from '@/lib/quest-flow';
import type { QuestReferences } from '@/lib/quest-model';
import {
  buildQuestSimSummary,
  createQuestSimState,
  satisfyAllRequirements,
  satisfyStageRequirement,
  setSimulatedQuestProgress,
} from '@/lib/quest-simulator';
import type {
  QuestSimEventResult,
  QuestSimOutcome,
  QuestSimState,
  SimQuestStatus,
} from '@/lib/quest-simulator';

interface QuestSimulatorProps {
  quest: QuestDef;
  state: QuestSimState;
  log: QuestSimEventResult[];
  references: QuestReferences;
  links: QuestFlowLinks | undefined;
  onStateChange: (state: QuestSimState) => void;
  onDispatch: (event: { type: string; questId?: string; source?: string }) => void;
  onReset: () => void;
}

const OUTCOME_LABELS: Record<QuestSimOutcome, string> = {
  started: '已接取',
  advanced: '已推进',
  completed: '已完成',
  ignored: '已忽略',
  invalid: '无效事件',
};

function parseCountInput(value: string): number {
  if (value.trim() === '') {
    return 0;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.max(0, Math.floor(parsed));
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))].sort((a, b) =>
    a.localeCompare(b),
  );
}

export function QuestSimulator({
  quest,
  state,
  log,
  references,
  links,
  onStateChange,
  onDispatch,
  onReset,
}: QuestSimulatorProps) {
  const summary = useMemo(
    () => buildQuestSimSummary(quest, state, references, links),
    [quest, state, references, links],
  );
  const [triggerId, setTriggerId] = useState('');
  const [customFlag, setCustomFlag] = useState('');
  const [newItemId, setNewItemId] = useState('');
  const [newEnemyId, setNewEnemyId] = useState('');

  const activeTrigger =
    summary.triggers.find((trigger) => trigger.id === triggerId) ?? summary.triggers[0];
  const visibleLog = log.filter((entry) => entry.questId === quest.id).slice(0, 6);

  const flagOptions = useMemo(() => {
    const values: string[] = [...(references.flags ?? [])];
    for (const stage of quest.stages) {
      if (stage.requirement?.type === 'flag') {
        values.push(stage.requirement.flag);
      }
    }
    values.push(...Object.keys(state.flags));
    return uniqueSorted(values);
  }, [quest.stages, references.flags, state.flags]);

  const itemOptions = useMemo(() => {
    const values: string[] = [];
    for (const stage of quest.stages) {
      if (stage.requirement?.type === 'item') {
        values.push(stage.requirement.itemId);
      }
    }
    for (const item of quest.rewards?.items ?? []) {
      values.push(item.itemId);
    }
    values.push(...Object.keys(state.items));
    return uniqueSorted(values);
  }, [quest.rewards, quest.stages, state.items]);

  const enemyOptions = useMemo(() => {
    const values: string[] = [];
    for (const stage of quest.stages) {
      if (stage.requirement?.type === 'kill') {
        values.push(stage.requirement.enemyId);
      }
    }
    values.push(...Object.keys(state.kills));
    return uniqueSorted(values);
  }, [quest.stages, state.kills]);

  const targetStageIndex =
    summary.currentStageIndex ??
    (summary.status === 'not_started'
      ? 0
      : (summary.stages.find((stage) => !stage.completed)?.index ?? 0));
  const targetStage = quest.stages[targetStageIndex];
  const hasRequirements = quest.stages.some((stage) => Boolean(stage.requirement));
  const totalStages = quest.stages.length;
  const completionSettled = Boolean(state.flags[`quest_completed:${quest.id}`]);
  const rewardHeading = completionSettled
    ? '已结算奖励'
    : summary.status === 'completed'
      ? '任务已完成（直接模拟完成，未经过奖励结算）'
      : '完成奖励（待结算）';
  const progressPercent = summary.requirement
    ? Math.min(
        100,
        Math.round((summary.requirement.current / Math.max(1, summary.requirement.target)) * 100),
      )
    : 0;

  const updateFlags = (flag: string, checked: boolean): void => {
    onStateChange(
      createQuestSimState({
        ...state,
        flags: { ...state.flags, [flag]: checked },
      }),
    );
  };

  const updateItems = (itemId: string, count: number): void => {
    onStateChange(
      createQuestSimState({
        ...state,
        items: { ...state.items, [itemId]: count },
      }),
    );
  };

  const updateKills = (enemyId: string, count: number): void => {
    onStateChange(
      createQuestSimState({
        ...state,
        kills: { ...state.kills, [enemyId]: count },
      }),
    );
  };

  const handleStatusChange = (status: SimQuestStatus): void => {
    onStateChange(
      setSimulatedQuestProgress(
        state,
        quest,
        status,
        status === 'active' ? (summary.currentStageIndex ?? 0) : 0,
      ),
    );
  };

  const handleStageChange = (value: string): void => {
    const raw = Number(value);
    const stageIndex = Number.isFinite(raw) ? Math.max(0, Math.floor(raw) - 1) : 0;
    onStateChange(setSimulatedQuestProgress(state, quest, 'active', stageIndex));
  };

  return (
    <section className="editor-card quest-simulator-card">
      <div className="editor-card-head">
        <div>
          <h2>任务试玩沙盒</h2>
          <p className="editor-muted">
            对齐运行时任务状态机、HUD 条件进度与奖励结算；不会写入存档或 quests.json。
          </p>
        </div>
        <div className="quest-sim-head-actions">
          <span className={`quest-sim-status is-${summary.status}`}>{summary.statusLabel}</span>
          <button type="button" className="editor-button" onClick={onReset}>
            重置
          </button>
        </div>
      </div>

      {summary.warnings.length > 0 ? (
        <div className="quest-sim-warnings">
          <strong>模拟提示</strong>
          <ul>
            {summary.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="quest-sim-grid">
        <div className="quest-sim-panel">
          <h3>目标与进度</h3>
          <div className="quest-sim-current">
            <div>
              <strong>当前目标：</strong>
              {summary.objective || '—'}
            </div>
            <small>
              状态：{summary.statusLabel} · 阶段 {summary.stage} / {totalStages} · 流程触发器：
              开始 {summary.startTriggerCount} / 推进 {summary.advanceTriggerCount} / 完成{' '}
              {summary.completeTriggerCount}
            </small>
          </div>
          {summary.requirement ? (
            <div className="quest-sim-requirement">
              <div className="quest-sim-requirement-head">
                <span>{summary.requirement.text}</span>
                <span
                  className={`quest-sim-met${summary.requirement.met ? ' is-met' : ''}`}
                >
                  {summary.requirement.met ? '已满足' : '未满足'}
                </span>
              </div>
              <div className="quest-sim-bar">
                <span style={{ width: `${progressPercent}%` }} />
              </div>
              <small>
                HUD 条件说明：
                {summary.requirement.rawLabel || summary.requirement.label}
              </small>
            </div>
          ) : (
            <p className="editor-muted">
              {summary.status === 'completed'
                ? '任务已完成。'
                : summary.status === 'not_started'
                  ? '尚未接取任务，可点击手动「开始任务」或从流程触发。'
                  : '当前阶段没有 HUD 条件。'}
            </p>
          )}

          <ol className="quest-sim-stages">
            {summary.stages.map((stage) => (
              <li
                key={stage.index}
                className={`${stage.current ? 'is-current' : ''}${stage.completed ? ' is-completed' : ''}`}
              >
                <span className="quest-sim-stage-index">阶段 {stage.index + 1}</span>
                <span className="quest-sim-stage-main">
                  <strong>{stage.objective || '未填写目标'}</strong>
                  {stage.requirement ? (
                    <small>
                      {stage.requirement.text} ·{' '}
                      {stage.requirement.met ? '条件已满足' : '条件未满足'}
                    </small>
                  ) : (
                    <small>无 HUD 条件</small>
                  )}
                </span>
                <span className="quest-sim-stage-tags">
                  {stage.current ? <em>当前</em> : null}
                  {stage.completed ? <em>已完成</em> : null}
                </span>
              </li>
            ))}
          </ol>

          <div className="quest-sim-rewards">
            <strong>{rewardHeading}</strong>
            <div>
              {summary.rewards.gold > 0 ? <span>金币 {summary.rewards.gold}</span> : null}
              {summary.rewards.exp > 0 ? <span>经验 {summary.rewards.exp}</span> : null}
              {summary.rewards.items.map((item) => (
                <span key={item.itemId}>
                  {item.name} × {item.count}
                </span>
              ))}
              {summary.rewards.gold <= 0 &&
              summary.rewards.exp <= 0 &&
              summary.rewards.items.length === 0 ? (
                <span>无奖励</span>
              ) : null}
            </div>
          </div>

          {visibleLog.length > 0 ? (
            <div className="quest-sim-log">
              <strong>最近事件</strong>
              <ul>
                {visibleLog.map((entry, index) => (
                  <li key={`${entry.eventType}-${index}`} className={`is-${entry.outcome}`}>
                    <span>{OUTCOME_LABELS[entry.outcome]}</span>
                    {entry.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="quest-sim-panel">
          <h3>模拟状态与触发</h3>
          <div className="quest-sim-quick">
            <button
              type="button"
              className="editor-button"
              disabled={!targetStage?.requirement}
              onClick={() => onStateChange(satisfyStageRequirement(state, quest, targetStageIndex))}
            >
              满足当前阶段
            </button>
            <button
              type="button"
              className="editor-button"
              disabled={!hasRequirements}
              onClick={() => onStateChange(satisfyAllRequirements(state, quest))}
            >
              全部满足
            </button>
            <button type="button" className="editor-button" onClick={onReset}>
              重置
            </button>
          </div>

          <div className="quest-sim-row">
            <label>
              当前任务状态
              <select
                className="editor-input"
                value={summary.status}
                onChange={(event) => handleStatusChange(event.target.value as SimQuestStatus)}
              >
                <option value="not_started">未接取</option>
                <option value="active">进行中</option>
                <option value="completed">已完成</option>
              </select>
            </label>
            <label>
              当前阶段
              <input
                className="editor-input"
                type="number"
                min={1}
                max={Math.max(1, totalStages)}
                disabled={summary.status !== 'active' || totalStages === 0}
                value={(summary.currentStageIndex ?? 0) + 1}
                onChange={(event) => handleStageChange(event.target.value)}
              />
            </label>
          </div>

          <div className="quest-sim-manual">
            <span className="editor-muted">手动事件</span>
            <div className="quest-sim-quick">
              <button
                type="button"
                className="editor-button"
                onClick={() => onDispatch({ type: 'startQuest', questId: quest.id, source: '手动按钮' })}
              >
                开始任务
              </button>
              <button
                type="button"
                className="editor-button"
                onClick={() =>
                  onDispatch({ type: 'advanceQuest', questId: quest.id, source: '手动按钮' })
                }
              >
                推进阶段
              </button>
              <button
                type="button"
                className="editor-button"
                onClick={() =>
                  onDispatch({ type: 'completeQuest', questId: quest.id, source: '手动按钮' })
                }
              >
                完成任务
              </button>
            </div>
          </div>

          <div className="quest-sim-flow-trigger">
            <span className="editor-muted">
              从流程触发（当前任务相关的对话/遭遇事件）
            </span>
            {summary.triggers.length > 0 ? (
              <div className="editor-inline">
                <select
                  className="editor-input"
                  value={activeTrigger?.id ?? ''}
                  onChange={(event) => setTriggerId(event.target.value)}
                >
                  {summary.triggers.map((trigger) => (
                    <option key={trigger.id} value={trigger.id}>
                      {trigger.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="editor-button"
                  disabled={!activeTrigger}
                  onClick={() => {
                    if (!activeTrigger) {
                      return;
                    }
                    onDispatch({
                      type: activeTrigger.eventType,
                      questId: quest.id,
                      source: activeTrigger.label,
                    });
                  }}
                >
                  执行
                </button>
              </div>
            ) : (
              <p className="editor-muted">当前任务没有对话或遭遇的 quest 触发事件。</p>
            )}
          </div>

          <div className="quest-sim-mock">
            <div className="quest-sim-mock-head">
              <strong>模拟旗帜</strong>
              <small>
                已满足 {flagOptions.filter((flag) => state.flags[flag]).length} / {flagOptions.length}
              </small>
            </div>
            <div className="quest-sim-flag-grid">
              {flagOptions.map((flag) => (
                <label key={flag} className="quest-sim-check">
                  <input
                    type="checkbox"
                    checked={Boolean(state.flags[flag])}
                    onChange={(event) => updateFlags(flag, event.target.checked)}
                  />
                  <span>{flag}</span>
                </label>
              ))}
              {flagOptions.length === 0 ? (
                <p className="editor-muted">暂无已知旗帜，可在下方添加。</p>
              ) : null}
            </div>
            <div className="editor-inline quest-sim-add-row">
              <input
                className="editor-input"
                list="quest-flags"
                placeholder="添加/自定义旗帜"
                value={customFlag}
                onChange={(event) => setCustomFlag(event.target.value)}
              />
              <button
                type="button"
                className="editor-button"
                onClick={() => {
                  const flag = customFlag.trim();
                  if (!flag) {
                    return;
                  }
                  updateFlags(flag, true);
                  setCustomFlag('');
                }}
              >
                设为 true
              </button>
            </div>

            <div className="quest-sim-mock-head">
              <strong>模拟物品计数</strong>
              <small>模拟资源：金币 {state.gold} · 经验 {state.exp}</small>
            </div>
            <div className="quest-sim-count-grid">
              {itemOptions.map((itemId) => {
                const name =
                  references.items.find((item) => item.id === itemId)?.name ?? itemId;
                return (
                  <label key={itemId} className="quest-sim-count-row">
                    <span title={itemId}>{name}</span>
                    <input
                      className="editor-input is-number"
                      type="number"
                      min={0}
                      value={state.items[itemId] ?? 0}
                      onChange={(event) =>
                        updateItems(itemId, parseCountInput(event.target.value))
                      }
                    />
                  </label>
                );
              })}
              {itemOptions.length === 0 ? (
                <p className="editor-muted">当前任务没有物品条件或奖励物品。</p>
              ) : null}
            </div>
            <div className="editor-inline quest-sim-add-row">
              <input
                className="editor-input"
                list="quest-items"
                placeholder="添加物品计数（itemId）"
                value={newItemId}
                onChange={(event) => setNewItemId(event.target.value)}
              />
              <button
                type="button"
                className="editor-button"
                onClick={() => {
                  const itemId = newItemId.trim();
                  if (!itemId) {
                    return;
                  }
                  updateItems(itemId, state.items[itemId] ?? 0);
                  setNewItemId('');
                }}
              >
                添加
              </button>
            </div>

            <div className="quest-sim-mock-head">
              <strong>模拟击杀计数</strong>
            </div>
            <div className="quest-sim-count-grid">
              {enemyOptions.map((enemyId) => {
                const name =
                  references.enemies.find((enemy) => enemy.id === enemyId)?.name ?? enemyId;
                return (
                  <label key={enemyId} className="quest-sim-count-row">
                    <span title={enemyId}>{name}</span>
                    <input
                      className="editor-input is-number"
                      type="number"
                      min={0}
                      value={state.kills[enemyId] ?? 0}
                      onChange={(event) =>
                        updateKills(enemyId, parseCountInput(event.target.value))
                      }
                    />
                  </label>
                );
              })}
              {enemyOptions.length === 0 ? (
                <p className="editor-muted">当前任务没有击杀条件。</p>
              ) : null}
            </div>
            <div className="editor-inline quest-sim-add-row">
              <input
                className="editor-input"
                list="quest-enemies"
                placeholder="添加敌人计数（enemyId）"
                value={newEnemyId}
                onChange={(event) => setNewEnemyId(event.target.value)}
              />
              <button
                type="button"
                className="editor-button"
                onClick={() => {
                  const enemyId = newEnemyId.trim();
                  if (!enemyId) {
                    return;
                  }
                  updateKills(enemyId, state.kills[enemyId] ?? 0);
                  setNewEnemyId('');
                }}
              >
                添加
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
