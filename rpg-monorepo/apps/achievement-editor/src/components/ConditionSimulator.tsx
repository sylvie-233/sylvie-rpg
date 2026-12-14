'use client';

import { useMemo, useState } from 'react';

import type { AchievementCondition } from '@sylvie/types';

import { describeCondition } from '@/lib/achievement-model';
import type { AchievementReferences } from '@/lib/achievement-model';
import {
  cloneSimState,
  collectSimInputs,
  createEmptySimState,
  createSatisfiedSimState,
  evaluateConditionDetail,
} from '@/lib/achievement-simulator';
import type {
  AchievementSimState,
  SimLeafDetail,
  SimQuestTarget,
} from '@/lib/achievement-simulator';

interface ConditionSimulatorProps {
  condition: AchievementCondition;
  references: AchievementReferences;
  initialSimState?: AchievementSimState;
}

function referenceName(
  options: { id: string; name: string }[],
  id: string,
): string {
  return options.find((option) => option.id === id)?.name ?? id;
}

function questTargetLabel(status: SimQuestTarget): string {
  if (status === 'active') {
    return '进行中';
  }
  if (status === 'completed') {
    return '已完成';
  }
  return '任意状态';
}

function leafValueText(leaf: SimLeafDetail): string {
  switch (leaf.condition.type) {
    case 'flag':
      return `当前 ${leaf.current ? '已设置' : '未设置'} · 目标 ${
        leaf.target ? '已设置' : '未设置'
      }`;
    case 'kill':
      return `当前击杀 ${String(leaf.current)} · 目标 ${String(leaf.target)}`;
    case 'item':
      return `当前持有 ${String(leaf.current)} · 目标 ${String(leaf.target)}`;
    case 'quest': {
      const current =
        leaf.current === 'not_started'
          ? '未开始'
          : leaf.current === 'active'
            ? '进行中'
            : leaf.current === 'completed'
              ? '已完成'
              : String(leaf.current);
      const target =
        leaf.target === 'any'
          ? '任意状态'
          : leaf.target === 'active'
            ? '进行中'
            : leaf.target === 'completed'
              ? '已完成'
              : String(leaf.target);
      return `当前 ${current} · 目标 ${target}`;
    }
    case 'custom':
      return `当前 ${leaf.current ? '已启用' : '未启用'} · 目标 已启用`;
    default:
      return '';
  }
}

export function ConditionSimulator({
  condition,
  references,
  initialSimState,
}: ConditionSimulatorProps) {
  const [simState, setSimState] =
    useState<AchievementSimState>(createEmptySimState);
  const inputs = useMemo(() => collectSimInputs(condition), [condition]);
  const detail = useMemo(
    () => evaluateConditionDetail(condition, simState),
    [condition, simState],
  );

  const hasInputs =
    inputs.flags.length > 0 ||
    inputs.items.length > 0 ||
    inputs.kills.length > 0 ||
    inputs.quests.length > 0 ||
    inputs.custom.length > 0;

  const updateFlag = (flag: string, value: boolean): void => {
    setSimState((current) => ({
      ...current,
      flags: { ...current.flags, [flag]: value },
    }));
  };

  const updateCustom = (key: string, value: boolean): void => {
    setSimState((current) => ({
      ...current,
      custom: { ...current.custom, [key]: value },
    }));
  };

  const updateItemCount = (itemId: string, raw: string): void => {
    const parsed = Math.floor(Number(raw));
    const value = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    setSimState((current) => ({
      ...current,
      items: { ...current.items, [itemId]: value },
    }));
  };

  const updateKillCount = (enemyId: string, raw: string): void => {
    const parsed = Math.floor(Number(raw));
    const value = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    setSimState((current) => ({
      ...current,
      kills: { ...current.kills, [enemyId]: value },
    }));
  };

  const updateQuest = (questId: string, value: string): void => {
    setSimState((current) => {
      const quests = { ...current.quests };
      if (value === 'active' || value === 'completed') {
        quests[questId] = value;
      } else {
        quests[questId] = undefined;
      }
      return { ...current, quests };
    });
  };

  return (
    <div className="editor-card simulator-card">
      <div className="editor-card-head">
        <h2>条件试算模拟器</h2>
        <span
          className={`simulator-status${detail.met ? ' is-met' : ' is-unmet'}`}
        >
          {detail.met ? '条件满足' : '条件未满足'} · {detail.satisfied}/
          {detail.total} 叶子满足
        </span>
      </div>
      <p className="editor-hint">
        根据当前条件树动态生成状态，语义与运行时 isAchievementMet 一致；试算不会修改成就数据或存档。
      </p>

      <div className="simulator-actions">
        <button
          type="button"
          className="editor-button"
          onClick={() => setSimState(createSatisfiedSimState(condition))}
        >
          全部满足
        </button>
        {initialSimState ? (
          <button
            type="button"
            className="editor-button"
            onClick={() => setSimState(cloneSimState(initialSimState))}
          >
            初始状态
          </button>
        ) : null}
        <button
          type="button"
          className="editor-button"
          onClick={() => setSimState(createEmptySimState())}
        >
          清空重置
        </button>
      </div>

      {hasInputs ? (
        <div className="simulator-inputs">
          {inputs.flags.length > 0 ? (
            <div className="simulator-group">
              <strong>旗帜</strong>
              <div className="simulator-check-list">
                {inputs.flags.map((flag) => {
                  const checked = Boolean(simState.flags[flag]);
                  return (
                    <label className="simulator-check" key={flag}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) =>
                          updateFlag(flag, event.target.checked)
                        }
                      />
                      <span>{flag}</span>
                      <small>{checked ? '已设置' : '未设置'}</small>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}

          {inputs.items.length > 0 ? (
            <div className="simulator-group">
              <strong>物品持有数量</strong>
              <div className="simulator-number-list">
                {inputs.items.map((item) => (
                  <label className="simulator-number-row" key={item.id}>
                    <span>
                      {referenceName(references.items, item.id)}（{item.id}）
                      <small>条件要求 ≥ {item.requiredCount}</small>
                    </span>
                    <input
                      className="editor-input simulator-number-input"
                      type="number"
                      min={0}
                      step={1}
                      value={String(simState.items[item.id] ?? 0)}
                      onChange={(event) =>
                        updateItemCount(item.id, event.target.value)
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {inputs.kills.length > 0 ? (
            <div className="simulator-group">
              <strong>击杀数量</strong>
              <div className="simulator-number-list">
                {inputs.kills.map((kill) => (
                  <label className="simulator-number-row" key={kill.id}>
                    <span>
                      {referenceName(references.enemies, kill.id)}（{kill.id}）
                      <small>条件要求 ≥ {kill.requiredCount}</small>
                    </span>
                    <input
                      className="editor-input simulator-number-input"
                      type="number"
                      min={0}
                      step={1}
                      value={String(simState.kills[kill.id] ?? 0)}
                      onChange={(event) =>
                        updateKillCount(kill.id, event.target.value)
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {inputs.quests.length > 0 ? (
            <div className="simulator-group">
              <strong>任务状态</strong>
              <div className="simulator-quest-list">
                {inputs.quests.map((quest) => (
                  <label className="simulator-quest-row" key={quest.id}>
                    <span>
                      {referenceName(references.quests, quest.id)}（{quest.id}）
                      <small>
                        条件要求：
                        {quest.requiredStatuses
                          .map((status) => questTargetLabel(status))
                          .join(' / ')}
                      </small>
                    </span>
                    <select
                      className="editor-input"
                      value={simState.quests[quest.id] ?? ''}
                      onChange={(event) =>
                        updateQuest(quest.id, event.target.value)
                      }
                    >
                      <option value="">未开始</option>
                      <option value="active">进行中</option>
                      <option value="completed">已完成</option>
                    </select>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {inputs.custom.length > 0 ? (
            <div className="simulator-group">
              <strong>自定义键</strong>
              <div className="simulator-check-list">
                {inputs.custom.map((key) => {
                  const checked = Boolean(simState.custom[key]);
                  return (
                    <label className="simulator-check" key={key}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) =>
                          updateCustom(key, event.target.checked)
                        }
                      />
                      <span>{key}</span>
                      <small>{checked ? '已启用' : '未启用'}</small>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="editor-hint">当前条件树没有可模拟的输入项。</p>
      )}

      <div className="simulator-results">
        <div className="simulator-results-head">
          <strong>叶子条件结果</strong>
          <span>
            {detail.satisfied} / {detail.total} 满足
          </span>
        </div>
        {detail.leaves.length > 0 ? (
          <ul className="simulator-leaves">
            {detail.leaves.map((leaf) => (
              <li
                key={leaf.path}
                className={`simulator-leaf${leaf.met ? ' is-met' : ' is-unmet'}`}
              >
                <div className="simulator-leaf-head">
                  <span className="simulator-badge">
                    {leaf.met ? '满足' : '未满足'}
                  </span>
                  <strong>{describeCondition(leaf.condition, references)}</strong>
                  <span className="simulator-leaf-path">路径 {leaf.path}</span>
                </div>
                <div className="simulator-leaf-meta">
                  <span>{leafValueText(leaf)}</span>
                  <span className="simulator-gap">{leaf.gap}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="editor-hint">当前条件树尚未包含可模拟的叶子条件。</p>
        )}
      </div>
    </div>
  );
}
