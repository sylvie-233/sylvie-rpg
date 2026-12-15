import type { QuestDef, QuestProgress, QuestRequirement } from '@sylvie/types';

import { requirementDisplayLabel } from './quest-labels';
import type { QuestFlowLinks, QuestLinkKind } from './quest-flow';

export interface SimReferenceOption {
  id: string;
  name: string;
}

export interface SimReferences {
  items: SimReferenceOption[];
  enemies: SimReferenceOption[];
  flags?: string[];
}

export interface QuestSimState {
  flags: Record<string, boolean>;
  items: Record<string, number>;
  kills: Record<string, number>;
  progress: Record<string, QuestProgress>;
  gold: number;
  exp: number;
}

export type SimQuestStatus = 'not_started' | 'active' | 'completed';

export function createQuestSimState(overrides: Partial<QuestSimState> = {}): QuestSimState {
  const progress: Record<string, QuestProgress> = {};
  for (const [questId, entry] of Object.entries(overrides.progress ?? {})) {
    progress[questId] = { ...entry };
  }
  return {
    flags: { ...(overrides.flags ?? {}) },
    items: { ...(overrides.items ?? {}) },
    kills: { ...(overrides.kills ?? {}) },
    progress,
    gold: overrides.gold ?? 0,
    exp: overrides.exp ?? 0,
  };
}

export function cloneQuestSimState(state: QuestSimState): QuestSimState {
  return createQuestSimState(state);
}

export type QuestSimOutcome = 'started' | 'advanced' | 'completed' | 'ignored' | 'invalid';

export interface SimRewardSummary {
  gold: number;
  exp: number;
  items: { itemId: string; name: string; count: number }[];
}

export interface QuestSimEventResult {
  state: QuestSimState;
  outcome: QuestSimOutcome;
  questId: string;
  eventType: string;
  message: string;
  rewards: SimRewardSummary | null;
}

const QUEST_EVENT_TYPES = new Set(['startQuest', 'advanceQuest', 'completeQuest']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeNonNegativeCount(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.floor(value));
}

function safePositiveCount(value: unknown, fallback = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.floor(value));
}

function itemName(references: SimReferences | undefined, itemId: string): string {
  return references?.items.find((item) => item.id === itemId)?.name || itemId;
}

export function formatSimRewards(rewards: SimRewardSummary | null): string {
  if (!rewards) {
    return '';
  }
  const parts: string[] = [];
  if (rewards.gold > 0) {
    parts.push(`${rewards.gold} 金币`);
  }
  if (rewards.exp > 0) {
    parts.push(`${rewards.exp} 经验`);
  }
  for (const item of rewards.items) {
    parts.push(`${item.name}×${item.count}`);
  }
  return parts.length > 0 ? `获得 ${parts.join('、')}` : '没有可结算的奖励';
}

export function summarizeQuestRewards(
  quest: QuestDef,
  references?: SimReferences,
): SimRewardSummary {
  const rewards = isRecord(quest.rewards) ? quest.rewards : {};
  const rawItems = Array.isArray(rewards.items) ? rewards.items : [];
  return {
    gold: safeNonNegativeCount(rewards.gold),
    exp: safeNonNegativeCount(rewards.exp),
    items: rawItems.flatMap((item) => {
      if (!isRecord(item)) {
        return [];
      }
      const itemId = typeof item.itemId === 'string' ? item.itemId.trim() : '';
      if (!itemId) {
        return [];
      }
      return [
        {
          itemId,
          name: itemName(references, itemId),
          count: safePositiveCount(item.count),
        },
      ];
    }),
  };
}

function settleRewards(
  state: QuestSimState,
  quest: QuestDef,
  references?: SimReferences,
): { rewards: SimRewardSummary | null; alreadySettled: boolean } {
  const flag = `quest_completed:${quest.id}`;
  if (state.flags[flag]) {
    return { rewards: null, alreadySettled: true };
  }
  state.flags[flag] = true;
  const rewards = summarizeQuestRewards(quest, references);
  state.gold += rewards.gold;
  state.exp += rewards.exp;
  for (const item of rewards.items) {
    state.items[item.itemId] = safeNonNegativeCount(state.items[item.itemId]) + item.count;
  }
  return { rewards, alreadySettled: false };
}

/**
 * 对齐运行时 `rpg-narrative` 与 `RpgSession` 的任务状态机：
 * - 未接取时 advance/complete 无效；
 * - advance 推进阶段，越到最后阶段自动完成；
 * - complete 直接完成并把 stage 设为阶段总数；
 * - 完成时写入 `quest_completed:<id>` 并仅结算一次奖励。
 */
export function applyQuestEvent(
  state: QuestSimState,
  quests: Record<string, QuestDef>,
  event: unknown,
  references?: SimReferences,
): QuestSimEventResult {
  const next = cloneQuestSimState(state);
  const invalid = (questId: string, eventType: string, message: string): QuestSimEventResult => ({
    state: next,
    outcome: 'invalid',
    questId,
    eventType,
    message,
    rewards: null,
  });
  if (!isRecord(event)) {
    return invalid('', '', '事件格式无效：需要包含 type 与 questId 的对象');
  }
  const eventType = typeof event.type === 'string' ? event.type.trim() : '';
  const questId = typeof event.questId === 'string' ? event.questId.trim() : '';
  const source = typeof event.source === 'string' ? event.source.trim() : '';
  const sourceNote = source ? `（来源：${source}）` : '';
  if (!eventType) {
    return invalid(questId, '', '事件缺少 type 字段');
  }
  if (!QUEST_EVENT_TYPES.has(eventType)) {
    return invalid(questId, eventType, `未知事件类型：${eventType}`);
  }
  if (!questId) {
    return invalid('', eventType, '事件缺少任务 ID');
  }
  const def = quests[questId];
  if (!def) {
    return invalid(questId, eventType, `任务不存在：${questId}`);
  }
  const title = def.title || questId;
  const current = next.progress[questId];
  const ignored = (message: string): QuestSimEventResult => ({
    state: next,
    outcome: 'ignored',
    questId,
    eventType,
    message: `${message}${sourceNote}`,
    rewards: null,
  });
  const completedResult = (message: string, rewards: SimRewardSummary | null): QuestSimEventResult => {
    const rewardText = rewards ? `；${formatSimRewards(rewards)}` : '';
    return {
      state: next,
      outcome: 'completed',
      questId,
      eventType,
      message: `${message}${rewardText}${sourceNote}`,
      rewards,
    };
  };

  if (eventType === 'startQuest') {
    if (current) {
      return ignored(
        current.status === 'completed'
          ? `任务「${title}」已完成，startQuest 无效`
          : `任务「${title}」已在进行中，startQuest 无效`,
      );
    }
    next.progress[questId] = { status: 'active', stage: 0 };
    return {
      state: next,
      outcome: 'started',
      questId,
      eventType,
      message: `接受任务：「${title}」${sourceNote}`,
      rewards: null,
    };
  }

  if (eventType === 'advanceQuest') {
    if (!current) {
      return ignored(`任务「${title}」尚未接取，advanceQuest 无效`);
    }
    if (current.status !== 'active') {
      return ignored(`任务「${title}」已完成，advanceQuest 无效`);
    }
    current.stage += 1;
    if (current.stage >= def.stages.length) {
      current.status = 'completed';
      const { rewards, alreadySettled } = settleRewards(next, def, references);
      const settledNote = alreadySettled ? '（奖励此前已结算，本次不重复发放）' : '';
      return completedResult(`完成任务：「${title}」${settledNote}`, rewards);
    }
    const objective = def.stages[current.stage]?.objective ?? '';
    return {
      state: next,
      outcome: 'advanced',
      questId,
      eventType,
      message: `推进任务：「${title}」进入阶段 ${current.stage + 1}「${objective}」${sourceNote}`,
      rewards: null,
    };
  }

  // completeQuest
  if (!current) {
    return ignored(`任务「${title}」尚未接取，completeQuest 无效`);
  }
  if (current.status === 'completed') {
    return ignored(`任务「${title}」已完成，completeQuest 无效`);
  }
  current.status = 'completed';
  current.stage = def.stages.length;
  const { rewards, alreadySettled } = settleRewards(next, def, references);
  const settledNote = alreadySettled ? '（奖励此前已结算，本次不重复发放）' : '';
  return completedResult(`完成任务：「${title}」${settledNote}`, rewards);
}

export interface SimRequirementStatus {
  type: QuestRequirement['type'];
  label: string;
  rawLabel: string;
  current: number;
  target: number;
  met: boolean;
  text: string;
}

function requirementTarget(requirement: QuestRequirement): number {
  if (requirement.type === 'flag') {
    return 1;
  }
  return safePositiveCount(requirement.count);
}

export function buildRequirementStatus(
  requirement: QuestRequirement,
  state: QuestSimState,
  references: SimReferences,
): SimRequirementStatus {
  const rawLabel = requirement.label.trim();
  const label = requirementDisplayLabel(requirement, references);
  let current = 0;
  const target = requirementTarget(requirement);
  if (requirement.type === 'flag') {
    current = state.flags[requirement.flag] ? 1 : 0;
  } else if (requirement.type === 'item') {
    current = safeNonNegativeCount(state.items[requirement.itemId]);
  } else {
    current = safeNonNegativeCount(state.kills[requirement.enemyId]);
  }
  return {
    type: requirement.type,
    label,
    rawLabel,
    current,
    target,
    met: current >= target,
    text: `${label} ${current}/${target}`,
  };
}

export interface QuestSimTrigger {
  id: string;
  kind: 'start' | 'advance' | 'complete';
  source: 'dialogue' | 'encounter' | 'cutscene';
  sourceId: string;
  nodeId?: string;
  stepIndex?: number;
  detail: string;
  label: string;
  eventType: 'startQuest' | 'advanceQuest' | 'completeQuest';
}

const TRIGGER_EVENT_TYPES: Record<'start' | 'advance' | 'complete', QuestSimTrigger['eventType']> = {
  start: 'startQuest',
  advance: 'advanceQuest',
  complete: 'completeQuest',
};

function isTriggerKind(kind: QuestLinkKind): kind is 'start' | 'advance' | 'complete' {
  return kind === 'start' || kind === 'advance' || kind === 'complete';
}

/** 从任务流程索引中提取当前任务的开始/推进/完成触发器 */
export function questTriggersFromFlow(
  links: QuestFlowLinks | undefined,
): QuestSimTrigger[] {
  if (!links) {
    return [];
  }
  const triggers: QuestSimTrigger[] = [];
  links.dialogues.forEach((link, index) => {
    if (!isTriggerKind(link.kind)) {
      return;
    }
    triggers.push({
      id: `dialogue-${index}-${link.dialogueId}-${link.nodeId}-${link.kind}`,
      kind: link.kind,
      source: 'dialogue',
      sourceId: link.dialogueId,
      nodeId: link.nodeId,
      detail: link.detail,
      label: `对话 ${link.dialogueId}/${link.nodeId}（${link.detail}）`,
      eventType: TRIGGER_EVENT_TYPES[link.kind],
    });
  });
  links.encounters.forEach((link, index) => {
    triggers.push({
      id: `encounter-${index}-${link.encounterId}-${link.kind}`,
      kind: link.kind,
      source: 'encounter',
      sourceId: link.encounterId,
      detail: link.detail,
      label: `遭遇 ${link.encounterId}（${link.detail}）`,
      eventType: TRIGGER_EVENT_TYPES[link.kind],
    });
  });
  (links.cutscenes ?? []).forEach((link, index) => {
    if (!isTriggerKind(link.kind)) {
      return;
    }
    triggers.push({
      id: `cutscene-${index}-${link.cutsceneId}-${link.stepIndex}-${link.kind}`,
      kind: link.kind,
      source: 'cutscene',
      sourceId: link.cutsceneId,
      stepIndex: link.stepIndex,
      detail: link.detail,
      label: `演出 ${link.cutsceneId}（${link.detail}）`,
      eventType: TRIGGER_EVENT_TYPES[link.kind],
    });
  });
  return triggers;
}

export interface QuestSimStageSummary {
  index: number;
  objective: string;
  requirement?: SimRequirementStatus;
  completed: boolean;
  current: boolean;
}

export interface QuestSimSummary {
  questId: string;
  title: string;
  status: SimQuestStatus;
  statusLabel: string;
  stage: number;
  totalStages: number;
  currentStageIndex: number | null;
  objective: string;
  requirement?: SimRequirementStatus;
  requirementMet: boolean;
  stages: QuestSimStageSummary[];
  triggers: QuestSimTrigger[];
  startTriggerCount: number;
  advanceTriggerCount: number;
  completeTriggerCount: number;
  warnings: string[];
  rewards: SimRewardSummary;
}

const STATUS_LABELS: Record<SimQuestStatus, string> = {
  not_started: '未接取',
  active: '进行中',
  completed: '已完成',
};

export function buildQuestSimSummary(
  quest: QuestDef,
  state: QuestSimState,
  references: SimReferences,
  links?: QuestFlowLinks,
): QuestSimSummary {
  const progress = state.progress[quest.id];
  const status: SimQuestStatus =
    progress?.status === 'completed' ? 'completed' : progress ? 'active' : 'not_started';
  const totalStages = quest.stages.length;
  const triggers = questTriggersFromFlow(links);
  const startTriggerCount = triggers.filter((trigger) => trigger.kind === 'start').length;
  const advanceTriggerCount = triggers.filter((trigger) => trigger.kind === 'advance').length;
  const completeTriggerCount = triggers.filter((trigger) => trigger.kind === 'complete').length;
  const progressionTriggerCount = advanceTriggerCount + completeTriggerCount;
  const rawStage = progress?.stage ?? 0;
  const stageOutOfRange = status === 'active' && rawStage >= totalStages;
  const clampedStage =
    totalStages > 0 ? Math.max(0, Math.min(rawStage, totalStages - 1)) : 0;
  const currentStageIndex =
    status === 'active' && totalStages > 0 && !stageOutOfRange ? clampedStage : null;
  const stages: QuestSimStageSummary[] = quest.stages.map((stage, index) => {
    const requirement = stage.requirement
      ? buildRequirementStatus(stage.requirement, state, references)
      : undefined;
    const completed =
      status === 'completed' || (status === 'active' && index < rawStage);
    const current = status === 'active' && currentStageIndex === index;
    return {
      index,
      objective: stage.objective,
      ...(requirement ? { requirement } : {}),
      completed,
      current,
    };
  });
  const currentStage =
    status === 'active' && totalStages > 0
      ? quest.stages[clampedStage]
      : undefined;
  const requirement =
    status === 'active' && currentStage?.requirement
      ? buildRequirementStatus(currentStage.requirement, state, references)
      : undefined;
  let objective = '';
  if (status === 'completed') {
    objective = '已完成';
  } else if (status === 'not_started') {
    objective = '尚未接取';
  } else if (stageOutOfRange) {
    objective = '阶段索引越界，HUD 会回退显示最后一个阶段';
  } else {
    objective = currentStage?.objective ?? '';
  }
  const warnings: string[] = [];
  if (stageOutOfRange) {
    warnings.push(
      `当前阶段索引 ${rawStage} 越界（共 ${totalStages} 阶段），HUD 将回退显示最后一个阶段`,
    );
  }
  if (status === 'not_started' && startTriggerCount === 0) {
    warnings.push(
      '当前任务没有开始来源（initial.quests、对话或遭遇的 startQuest），运行时无法接取',
    );
  }
  if (status === 'active') {
    if (requirement) {
      if (requirement.met && progressionTriggerCount === 0) {
        warnings.push(
          '当前阶段目标条件已满足，但没有任何推进触发器（advanceQuest/completeQuest）；运行时不会自动推进，请手动推进或补充对话/遭遇触发器',
        );
      } else if (requirement.met) {
        warnings.push(
          '当前阶段目标条件已满足；条件只驱动 HUD 进度，不会自动推进，请执行流程中的推进/完成事件或手动推进',
        );
      } else if (progressionTriggerCount === 0) {
        warnings.push(
          '当前阶段有目标条件，但没有任何推进触发器（advanceQuest/completeQuest）；条件只驱动 HUD，运行时不会自动推进',
        );
      }
    } else if (progressionTriggerCount === 0) {
      warnings.push('当前任务没有任何 advanceQuest/completeQuest 推进触发器，运行时不会自动推进或完成');
    }
  }
  return {
    questId: quest.id,
    title: quest.title || quest.id,
    status,
    statusLabel: STATUS_LABELS[status],
    stage: status === 'completed' ? totalStages : rawStage,
    totalStages,
    currentStageIndex,
    objective,
    ...(requirement ? { requirement } : {}),
    requirementMet: requirement?.met ?? false,
    stages,
    triggers,
    startTriggerCount,
    advanceTriggerCount,
    completeTriggerCount,
    warnings,
    rewards: summarizeQuestRewards(quest, references),
  };
}

function applyRequirementMutating(state: QuestSimState, requirement: QuestRequirement): void {
  if (requirement.type === 'flag') {
    state.flags[requirement.flag] = true;
  } else if (requirement.type === 'item') {
    const target = requirementTarget(requirement);
    state.items[requirement.itemId] = Math.max(
      safeNonNegativeCount(state.items[requirement.itemId]),
      target,
    );
  } else {
    const target = requirementTarget(requirement);
    state.kills[requirement.enemyId] = Math.max(
      safeNonNegativeCount(state.kills[requirement.enemyId]),
      target,
    );
  }
}

/** 满足单个条件（快捷操作） */
export function satisfyRequirement(
  state: QuestSimState,
  requirement: QuestRequirement,
): QuestSimState {
  const next = cloneQuestSimState(state);
  applyRequirementMutating(next, requirement);
  return next;
}

/** 满足指定阶段的条件（无条件的阶段保持原样） */
export function satisfyStageRequirement(
  state: QuestSimState,
  quest: QuestDef,
  stageIndex: number,
): QuestSimState {
  const requirement = quest.stages[stageIndex]?.requirement;
  if (!requirement) {
    return state;
  }
  return satisfyRequirement(state, requirement);
}

/** 满足当前任务全部阶段的条件（快捷操作） */
export function satisfyAllRequirements(
  state: QuestSimState,
  quest: QuestDef,
): QuestSimState {
  const next = cloneQuestSimState(state);
  for (const stage of quest.stages) {
    if (stage.requirement) {
      applyRequirementMutating(next, stage.requirement);
    }
  }
  return next;
}

/** 直接设置模拟进度（对齐 HUD 状态编辑） */
export function setSimulatedQuestProgress(
  state: QuestSimState,
  quest: QuestDef,
  status: SimQuestStatus,
  stage = 0,
): QuestSimState {
  const next = cloneQuestSimState(state);
  if (status === 'not_started') {
    delete next.progress[quest.id];
    return next;
  }
  if (status === 'completed') {
    next.progress[quest.id] = { status: 'completed', stage: quest.stages.length };
    return next;
  }
  const maxStage = Math.max(0, quest.stages.length - 1);
  const safeStage = Number.isFinite(stage)
    ? Math.max(0, Math.min(Math.floor(stage), maxStage))
    : 0;
  next.progress[quest.id] = { status: 'active', stage: safeStage };
  return next;
}
