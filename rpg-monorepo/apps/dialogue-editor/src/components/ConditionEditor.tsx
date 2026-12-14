'use client';

import type { DialogueCondition } from '@sylvie/types';

import { enemyHref, itemHref, questHref } from '@/lib/editor-links';

import type { DialogueReferences } from '@/lib/dialogue-model';

interface ConditionEditorProps {
  condition: DialogueCondition | undefined;
  references: DialogueReferences;
  onChange: (condition: DialogueCondition | undefined) => void;
}

type ConditionKind = 'flag' | 'notFlag' | 'item' | 'quest' | 'kills' | 'gold' | 'affinity';

const KIND_LABELS: Record<ConditionKind, string> = {
  flag: '拥有旗帜',
  notFlag: '没有旗帜',
  item: '持有物品',
  quest: '任务状态',
  kills: '击杀数量',
  gold: '金币数量',
  affinity: '羁绊值',
};

function clampInteger(value: number | undefined, min: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.trunc(value));
}

function clean(condition: DialogueCondition): DialogueCondition | undefined {
  const result: DialogueCondition = {};
  if (condition.flag !== undefined) result.flag = condition.flag;
  if (condition.notFlag !== undefined) result.notFlag = condition.notFlag;
  if (condition.itemId !== undefined) {
    result.itemId = condition.itemId;
    result.minItem = clampInteger(condition.minItem, 1, 1);
  }
  if (condition.questId !== undefined) {
    result.questId = condition.questId;
    if (condition.questStatus !== undefined) result.questStatus = condition.questStatus;
    if (condition.questStage !== undefined) {
      result.questStage = clampInteger(condition.questStage, 0, 0);
    }
  }
  if (condition.killEnemyId !== undefined) {
    result.killEnemyId = condition.killEnemyId;
    result.minKills = clampInteger(condition.minKills, 1, 1);
  }
  if (condition.minGold !== undefined) {
    result.minGold = clampInteger(condition.minGold, 0, 0);
  }
  if (condition.affinityMemberId !== undefined) {
    result.affinityMemberId = condition.affinityMemberId;
    result.minAffinity = clampInteger(condition.minAffinity, 0, 1);
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function ConditionEditor({
  condition,
  references,
  onChange,
}: ConditionEditorProps) {
  const update = (patch: Partial<DialogueCondition>): void => {
    onChange(clean({ ...condition, ...patch }));
  };

  const addKind = (kind: ConditionKind): void => {
    if (kind === 'flag') update({ flag: '' });
    if (kind === 'notFlag') update({ notFlag: '' });
    if (kind === 'item') update({ itemId: '', minItem: 1 });
    if (kind === 'quest') update({ questId: '', questStatus: 'active' });
    if (kind === 'kills') update({ killEnemyId: '', minKills: 1 });
    if (kind === 'gold') update({ minGold: 0 });
    if (kind === 'affinity') update({ affinityMemberId: '', minAffinity: 1 });
  };

  const removeKind = (kind: ConditionKind): void => {
    if (kind === 'flag') update({ flag: undefined });
    if (kind === 'notFlag') update({ notFlag: undefined });
    if (kind === 'item') update({ itemId: undefined, minItem: undefined });
    if (kind === 'quest') {
      update({ questId: undefined, questStatus: undefined, questStage: undefined });
    }
    if (kind === 'kills') update({ killEnemyId: undefined, minKills: undefined });
    if (kind === 'gold') update({ minGold: undefined });
    if (kind === 'affinity') {
      update({ affinityMemberId: undefined, minAffinity: undefined });
    }
  };

  return (
    <div className="condition-editor">
      {condition?.flag !== undefined ? (
        <div className="condition-row">
          <span className="condition-kind">旗帜</span>
          <input
            className="editor-input"
            list="ref-flags"
            placeholder="flag_name"
            value={condition.flag ?? ''}
            onChange={(event) => update({ flag: event.target.value })}
          />
          <button
            type="button"
            className="row-remove"
            title="移除条件"
            onClick={() => removeKind('flag')}
          >
            ×
          </button>
        </div>
      ) : null}
      {condition?.notFlag !== undefined ? (
        <div className="condition-row">
          <span className="condition-kind">无旗帜</span>
          <input
            className="editor-input"
            list="ref-flags"
            placeholder="flag_name"
            value={condition.notFlag ?? ''}
            onChange={(event) => update({ notFlag: event.target.value })}
          />
          <button
            type="button"
            className="row-remove"
            title="移除条件"
            onClick={() => removeKind('notFlag')}
          >
            ×
          </button>
        </div>
      ) : null}
      {condition?.itemId !== undefined ? (
        <div className="condition-row with-number">
          <span className="condition-kind">物品</span>
          <input
            className="editor-input"
            list="ref-items"
            placeholder="itemId"
            value={condition.itemId ?? ''}
            onChange={(event) => update({ itemId: event.target.value })}
          />
          {condition.itemId ? (
            <a className="ref-link" href={itemHref(condition.itemId)} target="_blank" rel="noreferrer">
              ↗
            </a>
          ) : null}
          <input
            className="editor-input number"
            type="number"
            min={1}
            value={condition.minItem ?? 1}
            onChange={(event) =>
              update({
                minItem: clampInteger(Number(event.target.value), 1, 1),
              })
            }
          />
          <button
            type="button"
            className="row-remove"
            title="移除条件"
            onClick={() => removeKind('item')}
          >
            ×
          </button>
        </div>
      ) : null}
      {condition?.questId !== undefined ? (
        <div className="condition-row quest-row">
          <span className="condition-kind">任务</span>
          <input
            className="editor-input"
            list="ref-quests"
            placeholder="questId"
            value={condition.questId ?? ''}
            onChange={(event) => update({ questId: event.target.value })}
          />
          {condition.questId ? (
            <a className="ref-link" href={questHref(condition.questId)} target="_blank" rel="noreferrer">
              ↗
            </a>
          ) : null}
          <select
            className="editor-input"
            value={condition.questStatus ?? ''}
            onChange={(event) =>
              update({
                questStatus:
                  event.target.value === 'active' || event.target.value === 'completed'
                    ? event.target.value
                    : undefined,
              })
            }
          >
            <option value="">任意状态</option>
            <option value="active">进行中</option>
            <option value="completed">已完成</option>
          </select>
          <input
            className="editor-input number"
            type="number"
            min={0}
            placeholder="阶段"
            value={condition.questStage ?? ''}
            onChange={(event) =>
              update({
                questStage:
                  event.target.value === ''
                    ? undefined
                    : clampInteger(Number(event.target.value), 0, 0),
              })
            }
          />
          <button
            type="button"
            className="row-remove"
            title="移除条件"
            onClick={() => removeKind('quest')}
          >
            ×
          </button>
        </div>
      ) : null}
      {condition?.killEnemyId !== undefined ? (
        <div className="condition-row with-number">
          <span className="condition-kind">击杀</span>
          <input
            className="editor-input"
            list="ref-kills"
            placeholder="enemyId"
            value={condition.killEnemyId ?? ''}
            onChange={(event) => update({ killEnemyId: event.target.value })}
          />
          {condition.killEnemyId ? (
            <a className="ref-link" href={enemyHref(condition.killEnemyId)} target="_blank" rel="noreferrer">
              ↗
            </a>
          ) : null}
          <input
            className="editor-input number"
            type="number"
            min={1}
            value={condition.minKills ?? 1}
            onChange={(event) =>
              update({
                minKills: clampInteger(Number(event.target.value), 1, 1),
              })
            }
          />
          <button
            type="button"
            className="row-remove"
            title="移除条件"
            onClick={() => removeKind('kills')}
          >
            ×
          </button>
        </div>
      ) : null}
      {condition?.affinityMemberId !== undefined ? (
        <div className="condition-row with-number">
          <span className="condition-kind">羁绊</span>
          <input
            className="editor-input"
            list="ref-members"
            placeholder="memberId"
            value={condition.affinityMemberId ?? ''}
            onChange={(event) => update({ affinityMemberId: event.target.value })}
          />
          <input
            className="editor-input number"
            type="number"
            min={0}
            value={condition.minAffinity ?? 1}
            onChange={(event) =>
              update({
                minAffinity: clampInteger(Number(event.target.value), 0, 1),
              })
            }
          />
          <button
            type="button"
            className="row-remove"
            title="移除条件"
            onClick={() => removeKind('affinity')}
          >
            ×
          </button>
        </div>
      ) : null}
      {condition?.minGold !== undefined ? (
        <div className="condition-row with-number">
          <span className="condition-kind">金币</span>
          <input
            className="editor-input number wide"
            type="number"
            min={0}
            value={condition.minGold}
            onChange={(event) =>
              update({
                minGold: clampInteger(Number(event.target.value), 0, 0),
              })
            }
          />
          <button
            type="button"
            className="row-remove"
            title="移除条件"
            onClick={() => removeKind('gold')}
          >
            ×
          </button>
        </div>
      ) : null}

      <select
        className="editor-input condition-add"
        value=""
        onChange={(event) => {
          if (event.target.value) {
            addKind(event.target.value as ConditionKind);
          }
        }}
      >
        <option value="">+ 添加条件</option>
        {(Object.keys(KIND_LABELS) as ConditionKind[]).map((kind) => (
          <option key={kind} value={kind}>
            {KIND_LABELS[kind]}
          </option>
        ))}
      </select>
      <div className="reference-hint">
        旗帜 {references.flags.length} · 物品 {references.items.length} · 任务{' '}
        {references.quests.length} · 角色 {references.members.length}
      </div>
    </div>
  );
}
