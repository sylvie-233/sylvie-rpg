import type {
  AchievementCondition,
  AchievementDef,
  CutsceneDef,
  DialogueCondition,
  DialogueDef,
  EncounterDef,
  GameEffect,
  QuestDef,
} from '@sylvie/types';

import {
  achievementHref,
  cutsceneHref,
  dialogueHref,
  enemyHref,
} from './editor-links';
import { describeQuestCondition, QUEST_LINK_LABELS } from './quest-flow';

export type QuestTimelineSourceType =
  | 'initial'
  | 'dialogue'
  | 'encounter'
  | 'cutscene'
  | 'achievement'
  | 'rules';

export type QuestTimelineAction =
  | 'start'
  | 'advance'
  | 'complete'
  | 'condition'
  | 'initial'
  | 'main';

export const QUEST_TIMELINE_SOURCE_LABELS: Record<QuestTimelineSourceType, string> = {
  initial: '初始',
  dialogue: '对话',
  encounter: '遭遇',
  cutscene: '演出',
  achievement: '成就',
  rules: '规则',
};

export const QUEST_TIMELINE_ACTION_LABELS: Record<QuestTimelineAction, string> = {
  start: '开始任务',
  advance: '推进阶段',
  complete: '完成任务',
  condition: '条件引用',
  initial: '初始任务',
  main: '主任务配置',
};

export interface QuestTimelineEvent {
  id: string;
  questId: string;
  questTitle: string;
  source: QuestTimelineSourceType;
  action: QuestTimelineAction;
  /** 全局内容顺序（从 0 起） */
  order: number;
  /** 对话流程内的执行顺序，用于依赖推导 */
  flowOrder?: number;
  /** 来源位置摘要，如 对话「elder」节点「after_golem_3」 */
  location: string;
  /** 动作或条件详情 */
  detail: string;
  /** 同一事件分组键（同一对话节点/选项、遭遇或演出步骤的效果） */
  eventKey?: string;
  /** 可跳转的编辑器链接 */
  href?: string;
  sourceId?: string;
  dialogueId?: string;
  nodeId?: string;
  cutsceneId?: string;
  stepIndex?: number;
  encounterId?: string;
  achievementId?: string;
  questStage?: number;
  questStatus?: 'active' | 'completed';
}

export type QuestDependencyKind =
  | 'same-event'
  | 'dialogue-flow'
  | 'condition'
  | 'completed-flag';

export interface QuestDependencyEdge {
  from: string;
  to: string;
  kind: QuestDependencyKind;
  /** 合并后的依赖原因（多种启发式命中时用「；」连接） */
  reason: string;
  reasons: string[];
}

export interface QuestTimelineDiagnostic {
  severity: 'warning' | 'error';
  message: string;
  questIds?: string[];
  source?: QuestTimelineSourceType | 'dependency';
}

export interface QuestTimelineSummary {
  totalQuests: number;
  totalEvents: number;
  totalEdges: number;
  /** 没有入边的任务（依赖起点） */
  noIncoming: string[];
  /** 没有出边的任务（依赖终点） */
  noOutgoing: string[];
  /** 既无入边也无出边的孤立任务 */
  isolatedQuests: string[];
  /** 检测到的依赖环（首尾相接） */
  cycles: string[][];
}

export interface QuestTimelineReport {
  events: QuestTimelineEvent[];
  byQuest: Record<string, QuestTimelineEvent[]>;
  edges: QuestDependencyEdge[];
  diagnostics: QuestTimelineDiagnostic[];
  summary: QuestTimelineSummary;
}

export interface QuestTimelineSources {
  encounters?: Record<string, EncounterDef>;
  cutscenes?: Record<string, CutsceneDef>;
  initialQuests?: string[];
  mainQuestId?: string;
}

const QUEST_COMPLETED_PREFIX = 'quest_completed:';

interface GateDep {
  /** 前置任务 A：B 的触发依赖 A 已完成 */
  questId: string;
  via: 'flag' | 'status';
  /** 条件所在位置，用于生成可读原因 */
  origin: string;
}

interface EdgeAccumulator {
  from: string;
  to: string;
  kind: QuestDependencyKind;
  reasons: string[];
}

const DEPENDENCY_KIND_PRIORITY: Record<QuestDependencyKind, number> = {
  'completed-flag': 4,
  condition: 4,
  'same-event': 3,
  'dialogue-flow': 2,
};

function questEffectOf(
  effect: GameEffect,
): { kind: 'start' | 'advance' | 'complete'; questId: string } | undefined {
  if (effect.type === 'startQuest') {
    const questId = typeof effect.questId === 'string' ? effect.questId.trim() : '';
    return questId ? { kind: 'start', questId } : undefined;
  }
  if (effect.type === 'advanceQuest') {
    const questId = typeof effect.questId === 'string' ? effect.questId.trim() : '';
    return questId ? { kind: 'advance', questId } : undefined;
  }
  if (effect.type === 'completeQuest') {
    const questId = typeof effect.questId === 'string' ? effect.questId.trim() : '';
    return questId ? { kind: 'complete', questId } : undefined;
  }
  return undefined;
}

function completedFlagQuest(flag: unknown): string | undefined {
  if (typeof flag !== 'string') {
    return undefined;
  }
  const trimmed = flag.trim();
  if (!trimmed.startsWith(QUEST_COMPLETED_PREFIX)) {
    return undefined;
  }
  const questId = trimmed.slice(QUEST_COMPLETED_PREFIX.length).trim();
  return questId || undefined;
}

function mergeGateMaps(base: Map<string, GateDep>, additions: GateDep[]): Map<string, GateDep> {
  if (additions.length === 0) {
    return base;
  }
  const next = new Map(base);
  for (const dep of additions) {
    if (!next.has(dep.questId)) {
      next.set(dep.questId, dep);
    }
  }
  return next;
}

/** 从对话条件（含 anyOf 任一满足组）中提取「前置任务已完成」依赖 */
function conditionGateDeps(
  condition: DialogueCondition | undefined,
  origin: string,
): GateDep[] {
  const deps = new Map<string, GateDep>();
  const visit = (current: DialogueCondition | undefined, currentOrigin: string): void => {
    if (!current) {
      return;
    }
    const flagQuest = completedFlagQuest(current.flag);
    if (flagQuest && !deps.has(flagQuest)) {
      deps.set(flagQuest, { questId: flagQuest, via: 'flag', origin: currentOrigin });
    }
    const conditionQuest =
      typeof current.questId === 'string' ? current.questId.trim() : '';
    if (
      conditionQuest &&
      current.questStatus === 'completed' &&
      !deps.has(conditionQuest)
    ) {
      deps.set(conditionQuest, { questId: conditionQuest, via: 'status', origin: currentOrigin });
    }
    if (Array.isArray(current.anyOf)) {
      current.anyOf.forEach((child, index) =>
        visit(child, `${currentOrigin}·任一条件 ${index + 1}`),
      );
    }
  };
  visit(condition, origin);
  return [...deps.values()];
}

/** 按对话流程顺序排列节点：从 entry 沿 next / 选项 / fallback 遍历，再补充未连通的节点 */
function orderDialogueNodeIds(dialogue: DialogueDef): string[] {
  const nodes = dialogue.nodes ?? {};
  const ordered: string[] = [];
  const seen = new Set<string>();
  const visit = (nodeId: string | undefined): void => {
    if (!nodeId || seen.has(nodeId)) {
      return;
    }
    const node = nodes[nodeId];
    if (!node) {
      return;
    }
    seen.add(nodeId);
    ordered.push(nodeId);
    visit(node.next);
    for (const choice of node.choices ?? []) {
      visit(choice.next);
    }
    visit(node.fallback);
  };
  visit(dialogue.entry);
  for (const nodeId of Object.keys(nodes)) {
    visit(nodeId);
  }
  return ordered;
}

/**
 * 计算对话中每个节点/选项继承到的「已完成」条件依赖：
 * - 节点条件通过后，后续 next、节点效果、选项与其后续节点都受该条件约束；
 * - fallback 分支在条件失败时进入，因此不继承本节点条件，只继承祖先依赖；
 * - 选项条件约束该选项的效果与后续节点。
 */
function computeDialogueGates(
  dialogue: DialogueDef,
  dialogueId: string,
): { nodeGates: Map<string, Map<string, GateDep>>; choiceGates: Map<string, Map<number, Map<string, GateDep>>> } {
  const nodes = dialogue.nodes ?? {};
  const nodeGates = new Map<string, Map<string, GateDep>>();
  const choiceGates = new Map<string, Map<number, Map<string, GateDep>>>();
  const inheritedByNode = new Map<string, Map<string, GateDep>>();
  const queue: string[] = [];

  const enqueue = (nodeId: string | undefined, inherited: Map<string, GateDep>): void => {
    if (!nodeId || !nodes[nodeId]) {
      return;
    }
    const existing = inheritedByNode.get(nodeId);
    let merged: Map<string, GateDep>;
    if (!existing) {
      merged = new Map(inherited);
    } else {
      merged = new Map(existing);
      let changed = false;
      for (const [key, value] of inherited) {
        if (!merged.has(key)) {
          merged.set(key, value);
          changed = true;
        }
      }
      if (!changed) {
        return;
      }
    }
    inheritedByNode.set(nodeId, merged);
    queue.push(nodeId);
  };

  if (dialogue.entry) {
    enqueue(dialogue.entry, new Map());
  }
  for (const nodeId of Object.keys(nodes)) {
    enqueue(nodeId, new Map());
  }

  while (queue.length > 0) {
    const nodeId = queue.shift();
    if (!nodeId) {
      continue;
    }
    const node = nodes[nodeId];
    if (!node) {
      continue;
    }
    const inherited = inheritedByNode.get(nodeId) ?? new Map<string, GateDep>();
    const nodeOrigin = `对话「${dialogueId}」节点「${nodeId}」`;
    const effective = mergeGateMaps(
      inherited,
      conditionGateDeps(node.condition, `${nodeOrigin}条件`),
    );
    nodeGates.set(nodeId, effective);
    enqueue(node.next, effective);
    enqueue(node.fallback, inherited);
    const nodeChoiceGates = new Map<number, Map<string, GateDep>>();
    (node.choices ?? []).forEach((choice, choiceIndex) => {
      const choiceOrigin = `${nodeOrigin}选项 ${choiceIndex + 1}`;
      const choiceGate = mergeGateMaps(
        effective,
        conditionGateDeps(choice.condition, `${choiceOrigin}条件`),
      );
      nodeChoiceGates.set(choiceIndex, choiceGate);
      enqueue(choice.next, choiceGate);
    });
    choiceGates.set(nodeId, nodeChoiceGates);
  }
  return { nodeGates, choiceGates };
}

function achievementStatusLabel(status: 'active' | 'completed' | undefined): string {
  if (status === 'completed') {
    return '任务已完成';
  }
  if (status === 'active') {
    return '任务进行中';
  }
  return '任意状态';
}

/**
 * 生成任务触发时间线与依赖分析（启发式，供编辑器提示，不参与运行时判定）：
 * - 时间线按 初始/规则 → 对话流程顺序 → 遭遇 → 演出步骤 → 成就条件 排列；
 * - 依赖边来自：同一响应事件内「完成任务 A + 开始/推进任务 B」、同一对话流程顺序中先完成 A 后开始/推进 B、
 *   任务 B 的阶段要求/对话条件依赖 quest_completed:A（或对话中要求任务 A 已完成）。
 */
export function buildQuestTimelineReport(
  quests: Record<string, QuestDef>,
  dialogues: Record<string, DialogueDef>,
  achievements: AchievementDef[],
  sources: QuestTimelineSources = {},
): QuestTimelineReport {
  const events: QuestTimelineEvent[] = [];
  const edgeMap = new Map<string, EdgeAccumulator>();
  let order = 0;

  const titleOf = (questId: string): string => quests[questId]?.title || questId;

  const addDependency = (
    from: string,
    to: string,
    kind: QuestDependencyKind,
    reason: string,
  ): void => {
    if (!from || !to || from === to) {
      return;
    }
    if (!quests[from] || !quests[to]) {
      return;
    }
    const key = `${from}->${to}`;
    const existing = edgeMap.get(key);
    if (!existing) {
      edgeMap.set(key, { from, to, kind, reasons: [reason] });
      return;
    }
    if (DEPENDENCY_KIND_PRIORITY[kind] > DEPENDENCY_KIND_PRIORITY[existing.kind]) {
      existing.kind = kind;
    }
    if (!existing.reasons.includes(reason)) {
      existing.reasons.push(reason);
    }
  };

  interface PushEventInput {
    questId: string;
    source: QuestTimelineSourceType;
    action: QuestTimelineAction;
    location: string;
    detail: string;
    flowOrder?: number;
    eventKey?: string;
    href?: string;
    sourceId?: string;
    dialogueId?: string;
    nodeId?: string;
    cutsceneId?: string;
    stepIndex?: number;
    encounterId?: string;
    achievementId?: string;
    questStage?: number;
    questStatus?: 'active' | 'completed';
  }

  const pushEvent = (input: PushEventInput): QuestTimelineEvent | undefined => {
    if (!quests[input.questId]) {
      return undefined;
    }
    const event: QuestTimelineEvent = {
      id: `event-${order}`,
      questId: input.questId,
      questTitle: titleOf(input.questId),
      source: input.source,
      action: input.action,
      order,
      location: input.location,
      detail: input.detail,
      ...(input.flowOrder !== undefined ? { flowOrder: input.flowOrder } : {}),
      ...(input.eventKey ? { eventKey: input.eventKey } : {}),
      ...(input.href ? { href: input.href } : {}),
      ...(input.sourceId ? { sourceId: input.sourceId } : {}),
      ...(input.dialogueId ? { dialogueId: input.dialogueId } : {}),
      ...(input.nodeId ? { nodeId: input.nodeId } : {}),
      ...(input.cutsceneId ? { cutsceneId: input.cutsceneId } : {}),
      ...(input.stepIndex !== undefined ? { stepIndex: input.stepIndex } : {}),
      ...(input.encounterId ? { encounterId: input.encounterId } : {}),
      ...(input.achievementId ? { achievementId: input.achievementId } : {}),
      ...(input.questStage !== undefined ? { questStage: input.questStage } : {}),
      ...(input.questStatus ? { questStatus: input.questStatus } : {}),
    };
    events.push(event);
    order += 1;
    return event;
  };

  const actionVerb = (action: QuestTimelineAction): string => {
    if (action === 'start') {
      return '开始';
    }
    if (action === 'advance') {
      return '推进';
    }
    if (action === 'complete') {
      return '完成';
    }
    return '引用';
  };

  const applyGateDependencies = (
    gateDeps: Map<string, GateDep> | undefined,
    targetQuestId: string,
    verb: string,
    targetLocation: string,
  ): void => {
    if (!gateDeps) {
      return;
    }
    for (const dep of gateDeps.values()) {
      if (dep.questId === targetQuestId) {
        continue;
      }
      const flagHint =
        dep.via === 'flag' ? `（quest_completed:${dep.questId}）` : '';
      addDependency(
        dep.questId,
        targetQuestId,
        'condition',
        `${dep.origin}依赖完成任务「${titleOf(dep.questId)}」${flagHint}，随后在${targetLocation}${verb}任务「${titleOf(targetQuestId)}」`,
      );
    }
  };

  /* ---------------- 1. 初始任务与规则主任务 ---------------- */

  const seenInitial = new Set<string>();
  for (const raw of sources.initialQuests ?? []) {
    const questId = typeof raw === 'string' ? raw.trim() : '';
    if (!questId || seenInitial.has(questId)) {
      continue;
    }
    seenInitial.add(questId);
    pushEvent({
      questId,
      source: 'initial',
      action: 'initial',
      location: 'initial.quests',
      detail: '新游戏初始自动接取（initial.quests）',
      sourceId: 'initial',
    });
  }
  const mainQuestId =
    typeof sources.mainQuestId === 'string' ? sources.mainQuestId.trim() : '';
  if (mainQuestId) {
    pushEvent({
      questId: mainQuestId,
      source: 'rules',
      action: 'main',
      location: 'rules.mainQuestId',
      detail: '规则主任务（rules.mainQuestId，用于存档摘要与进度展示）',
      sourceId: 'mainQuest',
    });
  }

  /* ---------------- 2. 对话 ---------------- */

  for (const [dialogueKey, dialogue] of Object.entries(dialogues)) {
    if (!dialogue || typeof dialogue !== 'object') {
      continue;
    }
    const dialogueId = typeof dialogue.id === 'string' && dialogue.id.trim()
      ? dialogue.id.trim()
      : dialogueKey;
    const nodes = dialogue.nodes ?? {};
    const { nodeGates, choiceGates } = computeDialogueGates(dialogue, dialogueId);
    const nodeIds = orderDialogueNodeIds(dialogue);
    let flowOrderCounter = 0;

    const pushDialogueEffectEvents = (
      nodeId: string,
      effects: GameEffect[] | undefined,
      location: string,
      detailPrefix: string,
      eventKey: string,
      flowOrder: number,
      gateDeps: Map<string, GateDep> | undefined,
      dialogueHrefValue: string,
    ): void => {
      for (const effect of effects ?? []) {
        const parsed = questEffectOf(effect);
        if (!parsed) {
          continue;
        }
        const event = pushEvent({
          questId: parsed.questId,
          source: 'dialogue',
          action: parsed.kind,
          flowOrder,
          location,
          detail: `${detailPrefix}：${QUEST_LINK_LABELS[parsed.kind]}`,
          eventKey,
          href: dialogueHrefValue,
          sourceId: dialogueId,
          dialogueId,
          nodeId,
        });
        if (!event) {
          continue;
        }
        applyGateDependencies(
          gateDeps,
          parsed.questId,
          actionVerb(parsed.kind),
          location,
        );
      }
    };

    const pushDialogueConditionEvents = (
      condition: DialogueCondition | undefined,
      location: string,
      detailPrefix: string,
      flowOrder: number,
      dialogueHrefValue: string,
      nodeId: string,
    ): void => {
      if (!condition) {
        return;
      }
      const conditionQuestId =
        typeof condition.questId === 'string' ? condition.questId.trim() : '';
      if (conditionQuestId) {
        const flagQuest = completedFlagQuest(condition.flag);
        if (flagQuest && flagQuest !== conditionQuestId) {
          addDependency(
            flagQuest,
            conditionQuestId,
            'condition',
            `${location}条件同时约束任务「${titleOf(conditionQuestId)}」并要求 quest_completed:${flagQuest}`,
          );
        }
        const described = describeQuestCondition(condition, conditionQuestId, quests);
        pushEvent({
          questId: conditionQuestId,
          source: 'dialogue',
          action: 'condition',
          flowOrder,
          location,
          detail: `${detailPrefix}：${described.detail}`,
          href: dialogueHrefValue,
          sourceId: dialogueId,
          dialogueId,
          nodeId,
          ...(condition.questStage !== undefined ? { questStage: condition.questStage } : {}),
          ...(condition.questStatus ? { questStatus: condition.questStatus } : {}),
        });
      }
      if (Array.isArray(condition.anyOf)) {
        condition.anyOf.forEach((child, index) => {
          pushDialogueConditionEvents(
            child,
            `${location}·任一条件 ${index + 1}`,
            `${detailPrefix}·任一条件 ${index + 1}`,
            flowOrder,
            dialogueHrefValue,
            nodeId,
          );
        });
      }
    };

    for (const nodeId of nodeIds) {
      const node = nodes[nodeId];
      if (!node) {
        continue;
      }
      const nodeLocation = `对话「${dialogueId}」节点「${nodeId}」`;
      const nodeHref = dialogueHref(dialogueId, nodeId);
      const nodeGate = nodeGates.get(nodeId);
      const nodeFlow = flowOrderCounter;
      flowOrderCounter += 1;
      const nodeEventKey = `dialogue:${dialogueId}:${nodeId}`;

      pushDialogueConditionEvents(
        node.condition,
        nodeLocation,
        '节点条件',
        nodeFlow,
        nodeHref,
        nodeId,
      );

      pushDialogueEffectEvents(
        nodeId,
        node.effects,
        nodeLocation,
        '节点效果',
        nodeEventKey,
        nodeFlow,
        nodeGate,
        nodeHref,
      );

      (node.choices ?? []).forEach((choice, choiceIndex) => {
        const choiceLocation = `${nodeLocation}选项 ${choiceIndex + 1}`;
        const choiceGate = choiceGates.get(nodeId)?.get(choiceIndex);
        const choiceFlow = flowOrderCounter;
        flowOrderCounter += 1;
        const choiceEventKey = `dialogue:${dialogueId}:${nodeId}:choice:${choiceIndex}`;
        pushDialogueConditionEvents(
          choice.condition,
          choiceLocation,
          `选项 ${choiceIndex + 1} 条件`,
          choiceFlow,
          nodeHref,
          nodeId,
        );
        pushDialogueEffectEvents(
          nodeId,
          choice.effects,
          choiceLocation,
          `选项 ${choiceIndex + 1} 效果`,
          choiceEventKey,
          choiceFlow,
          choiceGate,
          nodeHref,
        );
      });
    }
  }

  /* ---------------- 3. 遭遇胜利效果 ---------------- */

  for (const [key, encounter] of Object.entries(sources.encounters ?? {})) {
    if (!encounter || typeof encounter !== 'object') {
      continue;
    }
    const encounterId =
      typeof encounter.id === 'string' && encounter.id.trim() ? encounter.id.trim() : key;
    const firstEnemy = encounter.enemies?.[0];
    const href = firstEnemy ? enemyHref(firstEnemy) : undefined;
    const location = `遭遇「${encounterId}」`;
    const eventKey = `encounter:${encounterId}`;
    for (const effect of encounter.victoryEffects ?? []) {
      const parsed = questEffectOf(effect);
      if (!parsed) {
        continue;
      }
      pushEvent({
        questId: parsed.questId,
        source: 'encounter',
        action: parsed.kind,
        location,
        detail: `战斗胜利效果：${QUEST_LINK_LABELS[parsed.kind]}`,
        eventKey,
        ...(href ? { href } : {}),
        sourceId: encounterId,
        encounterId,
      });
    }
  }

  /* ---------------- 4. 剧情演出步骤效果 ---------------- */

  for (const [key, cutscene] of Object.entries(sources.cutscenes ?? {})) {
    if (!cutscene || typeof cutscene !== 'object') {
      continue;
    }
    const cutsceneId =
      typeof cutscene.id === 'string' && cutscene.id.trim() ? cutscene.id.trim() : key;
    const steps = Array.isArray(cutscene.steps) ? cutscene.steps : [];
    steps.forEach((step, stepIndex) => {
      if (!step || typeof step !== 'object') {
        return;
      }
      const location = `演出「${cutsceneId}」步骤 ${stepIndex + 1}`;
      const eventKey = `cutscene:${cutsceneId}:step:${stepIndex}`;
      for (const effect of step.effects ?? []) {
        const parsed = questEffectOf(effect);
        if (!parsed) {
          continue;
        }
        pushEvent({
          questId: parsed.questId,
          source: 'cutscene',
          action: parsed.kind,
          location,
          detail: `步骤 ${stepIndex + 1} 效果：${QUEST_LINK_LABELS[parsed.kind]}`,
          eventKey,
          href: cutsceneHref(cutsceneId),
          sourceId: cutsceneId,
          cutsceneId,
          stepIndex,
        });
      }
    });
  }

  /* ---------------- 5. 成就条件 ---------------- */

  const addAchievementConditionEvents = (
    achievement: AchievementDef,
    condition: AchievementCondition | undefined,
  ): void => {
    if (!condition) {
      return;
    }
    if (condition.type === 'all' || condition.type === 'any') {
      for (const child of condition.conditions) {
        addAchievementConditionEvents(achievement, child);
      }
      return;
    }
    if (condition.type !== 'quest') {
      return;
    }
    const questId = typeof condition.questId === 'string' ? condition.questId.trim() : '';
    if (!questId) {
      return;
    }
    const achievementId = achievement.id || 'achievement';
    const achievementTitle = achievement.title || achievementId;
    const statusLabel = achievementStatusLabel(condition.status);
    pushEvent({
      questId,
      source: 'achievement',
      action: 'condition',
      location: `成就「${achievementTitle}」`,
      detail: `成就条件：${statusLabel}`,
      href: achievementHref(achievementId),
      sourceId: achievementId,
      achievementId,
    });
  };

  for (const achievement of achievements) {
    if (!achievement || typeof achievement !== 'object') {
      continue;
    }
    addAchievementConditionEvents(achievement, achievement.condition);
  }

  /* ---------------- 6. 依赖推导 ---------------- */

  // 6.1 同一事件（同一对话节点/选项、遭遇胜利效果或演出步骤效果）
  const effectGroups = new Map<string, QuestTimelineEvent[]>();
  for (const event of events) {
    if (!event.eventKey) {
      continue;
    }
    if (event.action !== 'start' && event.action !== 'advance' && event.action !== 'complete') {
      continue;
    }
    const list = effectGroups.get(event.eventKey);
    if (list) {
      list.push(event);
    } else {
      effectGroups.set(event.eventKey, [event]);
    }
  }
  for (const group of effectGroups.values()) {
    const completes = group.filter((event) => event.action === 'complete');
    const triggers = group.filter(
      (event) => event.action === 'start' || event.action === 'advance',
    );
    for (const complete of completes) {
      for (const trigger of triggers) {
        if (complete.questId === trigger.questId) {
          continue;
        }
        const suffix =
          complete.source === 'encounter' ? '胜利效果' : '效果';
        addDependency(
          complete.questId,
          trigger.questId,
          'same-event',
          `${complete.location}${suffix}同时完成任务「${complete.questTitle}」并${actionVerb(trigger.action)}任务「${trigger.questTitle}」`,
        );
      }
    }
  }

  // 6.2 相同对话流程顺序：先完成任务 A，随后开始/推进任务 B
  const dialogueEvents = events.filter(
    (event) => event.source === 'dialogue' && event.dialogueId,
  );
  const dialogueCompletes = dialogueEvents.filter(
    (event) => event.action === 'complete' && event.flowOrder !== undefined,
  );
  const dialogueTriggers = dialogueEvents.filter(
    (event) =>
      (event.action === 'start' || event.action === 'advance') &&
      event.flowOrder !== undefined,
  );
  for (const complete of dialogueCompletes) {
    for (const trigger of dialogueTriggers) {
      if (complete.dialogueId !== trigger.dialogueId) {
        continue;
      }
      if (complete.questId === trigger.questId) {
        continue;
      }
      if (
        complete.flowOrder === undefined ||
        trigger.flowOrder === undefined ||
        trigger.flowOrder <= complete.flowOrder
      ) {
        continue;
      }
      if (complete.eventKey && complete.eventKey === trigger.eventKey) {
        continue;
      }
      addDependency(
        complete.questId,
        trigger.questId,
        'dialogue-flow',
        `对话「${complete.dialogueId}」流程顺序中先完成任务「${complete.questTitle}」，随后在${trigger.location}${actionVerb(trigger.action)}任务「${trigger.questTitle}」`,
      );
    }
  }

  // 6.3 阶段要求依赖 quest_completed:<A>
  for (const [questId, quest] of Object.entries(quests)) {
    const stages = Array.isArray(quest.stages) ? quest.stages : [];
    stages.forEach((stage, stageIndex) => {
      const requirement = stage?.requirement;
      if (requirement?.type !== 'flag') {
        return;
      }
      const dependencyQuest = completedFlagQuest(requirement.flag);
      if (!dependencyQuest || dependencyQuest === questId) {
        return;
      }
      addDependency(
        dependencyQuest,
        questId,
        'completed-flag',
        `任务「${titleOf(questId)}」阶段 ${stageIndex + 1} 要求完成旗帜 quest_completed:${dependencyQuest}`,
      );
    });
  }

  // 6.4 对话条件要求 quest_completed:<A> 且条件自身约束任务 B
  for (const [dialogueKey, dialogue] of Object.entries(dialogues)) {
    if (!dialogue || typeof dialogue !== 'object') {
      continue;
    }
    const dialogueId =
      typeof dialogue.id === 'string' && dialogue.id.trim()
        ? dialogue.id.trim()
        : dialogueKey;
    const nodes = dialogue.nodes ?? {};

    const applyExplicitConditionDependency = (
      condition: DialogueCondition | undefined,
      location: string,
    ): void => {
      const flagQuest = completedFlagQuest(condition?.flag);
      const conditionQuest =
        typeof condition?.questId === 'string' ? condition.questId.trim() : '';
      if (flagQuest && conditionQuest && flagQuest !== conditionQuest) {
        addDependency(
          flagQuest,
          conditionQuest,
          'condition',
          `${location}条件同时约束任务「${titleOf(conditionQuest)}」并要求 quest_completed:${flagQuest}`,
        );
      }
    };

    for (const [nodeId, node] of Object.entries(nodes)) {
      if (!node) {
        continue;
      }
      const nodeLocation = `对话「${dialogueId}」节点「${nodeId}」`;
      applyExplicitConditionDependency(node.condition, nodeLocation);
      (node.choices ?? []).forEach((choice, choiceIndex) => {
        applyExplicitConditionDependency(
          choice.condition,
          `${nodeLocation}选项 ${choiceIndex + 1}`,
        );
      });
    }
  }

  /* ---------------- 7. 汇总边、环与摘要 ---------------- */

  const edges: QuestDependencyEdge[] = [...edgeMap.values()]
    .sort((left, right) => {
      if (left.from === right.from) {
        return left.to.localeCompare(right.to);
      }
      return left.from.localeCompare(right.from);
    })
    .map((edge) => ({
      from: edge.from,
      to: edge.to,
      kind: edge.kind,
      reason: edge.reasons.join('；'),
      reasons: edge.reasons,
    }));

  const byQuest: Record<string, QuestTimelineEvent[]> = {};
  for (const questId of Object.keys(quests)) {
    byQuest[questId] = [];
  }
  for (const event of events) {
    const list = byQuest[event.questId];
    if (list) {
      list.push(event);
    }
  }

  const questIds = Object.keys(quests);
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  for (const questId of questIds) {
    incoming.set(questId, 0);
    outgoing.set(questId, 0);
  }
  for (const edge of edges) {
    outgoing.set(edge.from, (outgoing.get(edge.from) ?? 0) + 1);
    incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
  }
  const noIncoming = questIds.filter((questId) => (incoming.get(questId) ?? 0) === 0);
  const noOutgoing = questIds.filter((questId) => (outgoing.get(questId) ?? 0) === 0);
  const isolatedQuests = questIds.filter(
    (questId) =>
      (incoming.get(questId) ?? 0) === 0 && (outgoing.get(questId) ?? 0) === 0,
  );
  const cycles = findDependencyCycles(questIds, edges);
  const diagnostics: QuestTimelineDiagnostic[] = cycles.map((cycle) => ({
    severity: 'warning',
    source: 'dependency',
    questIds: cycle.slice(0, -1),
    message: `任务依赖存在循环（启发式推导）：${cycle.join(' → ')}`,
  }));

  return {
    events,
    byQuest,
    edges,
    diagnostics,
    summary: {
      totalQuests: questIds.length,
      totalEvents: events.length,
      totalEdges: edges.length,
      noIncoming,
      noOutgoing,
      isolatedQuests,
      cycles,
    },
  };
}

/** 兼容别名：与 buildQuestTimelineReport 相同 */
export function buildQuestTimeline(
  quests: Record<string, QuestDef>,
  dialogues: Record<string, DialogueDef>,
  achievements: AchievementDef[],
  sources: QuestTimelineSources = {},
): QuestTimelineReport {
  return buildQuestTimelineReport(quests, dialogues, achievements, sources);
}

/** 有向图环检测：返回首尾相接的环路径列表 */
export function findDependencyCycles(
  questIds: string[],
  edges: Pick<QuestDependencyEdge, 'from' | 'to'>[],
): string[][] {
  const adjacency = new Map<string, string[]>();
  for (const questId of questIds) {
    adjacency.set(questId, []);
  }
  for (const edge of edges) {
    const list = adjacency.get(edge.from);
    if (list) {
      list.push(edge.to);
    }
  }
  for (const list of adjacency.values()) {
    list.sort((left, right) => left.localeCompare(right));
  }
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seen = new Set<string>();

  const visit = (node: string): void => {
    state.set(node, 1);
    stack.push(node);
    for (const next of adjacency.get(node) ?? []) {
      const nextState = state.get(next) ?? 0;
      if (nextState === 1) {
        const start = stack.indexOf(next);
        if (start >= 0) {
          const cycle = [...stack.slice(start), next];
          const key = cycle.join('→');
          if (!seen.has(key)) {
            seen.add(key);
            cycles.push(cycle);
          }
        }
      } else if (nextState === 0) {
        visit(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  };

  for (const questId of questIds) {
    if ((state.get(questId) ?? 0) === 0) {
      visit(questId);
    }
  }
  return cycles;
}
