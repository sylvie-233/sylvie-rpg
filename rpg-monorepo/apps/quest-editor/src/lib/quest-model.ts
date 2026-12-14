import type {
  AchievementCondition,
  AchievementDef,
  DialogueCondition,
  DialogueDef,
  GameEffect,
  QuestDef,
  QuestRequirement,
  QuestRewardDef,
  QuestStageDef,
} from '@sylvie/types';

export interface QuestReferences {
  items: { id: string; name: string }[];
  enemies: { id: string; name: string }[];
  flags?: string[];
}

export type QuestLinkKind = 'start' | 'advance' | 'complete' | 'condition';

export interface QuestDialogueLink {
  dialogueId: string;
  nodeId: string;
  kind: QuestLinkKind;
  detail: string;
}

export interface QuestAchievementLink {
  id: string;
  title: string;
}

export interface QuestFlowLinks {
  dialogues: QuestDialogueLink[];
  achievements: QuestAchievementLink[];
}

export type QuestFlowIndex = Record<string, QuestFlowLinks>;

const LINK_LABELS: Record<QuestLinkKind, string> = {
  start: '开始任务',
  advance: '推进阶段',
  complete: '完成任务',
  condition: '条件引用',
};

export const STAGE_REQUIREMENT_KINDS = [
  { value: 'none', label: '无' },
  { value: 'flag', label: '旗帜' },
  { value: 'item', label: '物品' },
  { value: 'kill', label: '击杀' },
] as const;

export type StageRequirementKind = (typeof STAGE_REQUIREMENT_KINDS)[number]['value'];

export function requirementKind(requirement: QuestRequirement | undefined): StageRequirementKind {
  return requirement?.type ?? 'none';
}

export function makeRequirement(kind: StageRequirementKind): QuestRequirement | undefined {
  switch (kind) {
    case 'flag':
      return { type: 'flag', flag: '', label: '' };
    case 'item':
      return { type: 'item', itemId: '', count: 1, label: '' };
    case 'kill':
      return { type: 'kill', enemyId: '', count: 1, label: '' };
    default:
      return undefined;
  }
}

export function createQuest(id = 'new_quest'): QuestDef {
  return {
    id,
    title: '新任务',
    summary: '',
    kind: 'side',
    stages: [{ objective: '新阶段' }],
    rewards: { gold: 0, exp: 0, items: [] },
  };
}

export function createStage(): QuestStageDef {
  return { objective: '新阶段' };
}

export function normalizeQuest(id: string, quest: QuestDef): QuestDef {
  const stages = quest.stages
    .map((stage) => ({
      objective: stage.objective.trim(),
      ...(stage.requirement ? { requirement: normalizeRequirement(stage.requirement) } : {}),
    }))
    .filter((stage) => stage.objective.length > 0);
  return {
    id: id.trim(),
    title: quest.title.trim(),
    summary: quest.summary.trim(),
    kind: quest.kind === 'main' ? 'main' : 'side',
    stages,
    rewards: normalizeRewards(quest.rewards),
  };
}

function normalizeRequirement(requirement: QuestRequirement): QuestRequirement {
  if (requirement.type === 'flag') {
    return {
      type: 'flag',
      flag: requirement.flag.trim(),
      label: requirement.label.trim(),
    };
  }
  if (requirement.type === 'item') {
    return {
      type: 'item',
      itemId: requirement.itemId.trim(),
      count: Math.max(1, Math.floor(requirement.count)),
      label: requirement.label.trim(),
    };
  }
  return {
    type: 'kill',
    enemyId: requirement.enemyId.trim(),
    count: Math.max(1, Math.floor(requirement.count)),
    label: requirement.label.trim(),
  };
}

function normalizeRewards(rewards: QuestRewardDef | undefined): QuestRewardDef {
  return {
    gold: Math.max(0, Math.floor(rewards?.gold ?? 0)),
    exp: Math.max(0, Math.floor(rewards?.exp ?? 0)),
    items: (rewards?.items ?? [])
      .map((item) => ({
        itemId: item.itemId.trim(),
        count: Math.max(1, Math.floor(item.count)),
      }))
      .filter((item) => item.itemId.length > 0),
  };
}

export function validateQuest(
  id: string,
  quest: QuestDef,
  references: QuestReferences,
): string[] {
  const issues: string[] = [];
  if (!/^[a-z0-9_-]+$/i.test(id)) {
    issues.push('任务 ID 只能包含字母、数字、下划线与短横线');
  }
  if (!quest.title.trim()) {
    issues.push('任务标题不能为空');
  }
  if (quest.stages.length === 0) {
    issues.push('任务至少需要一个阶段');
  }
  const itemIds = new Set(references.items.map((item) => item.id));
  const enemyIds = new Set(references.enemies.map((enemy) => enemy.id));
  quest.stages.forEach((stage, index) => {
    if (!stage.objective.trim()) {
      issues.push(`阶段 ${index + 1} 目标不能为空`);
    }
    const requirement = stage.requirement;
    if (!requirement) {
      return;
    }
    if (requirement.type === 'flag' && !requirement.flag.trim()) {
      issues.push(`阶段 ${index + 1} 旗帜不能为空`);
    }
    if (requirement.type === 'item' && !itemIds.has(requirement.itemId)) {
      issues.push(`阶段 ${index + 1} 物品不存在：${requirement.itemId}`);
    }
    if (requirement.type === 'kill' && !enemyIds.has(requirement.enemyId)) {
      issues.push(`阶段 ${index + 1} 敌人不存在：${requirement.enemyId}`);
    }
  });
  for (const item of quest.rewards?.items ?? []) {
    if (!itemIds.has(item.itemId)) {
      issues.push(`奖励物品不存在：${item.itemId}`);
    }
  }
  return issues;
}

export function moveStage(
  stages: QuestStageDef[],
  index: number,
  delta: number,
): QuestStageDef[] {
  const target = index + delta;
  if (target < 0 || target >= stages.length) {
    return stages;
  }
  const next = [...stages];
  const [entry] = next.splice(index, 1);
  if (!entry) {
    return stages;
  }
  next.splice(target, 0, entry);
  return next;
}

export function duplicateStage(
  stages: QuestStageDef[],
  index: number,
): QuestStageDef[] {
  const stage = stages[index];
  if (!stage) {
    return stages;
  }
  const copy = structuredClone(stage);
  copy.objective = `${copy.objective}（副本）`;
  const next = [...stages];
  next.splice(index + 1, 0, copy);
  return next;
}

export function reorderStage(
  stages: QuestStageDef[],
  from: number,
  to: number,
): QuestStageDef[] {
  if (from < 0 || to < 0 || from >= stages.length || to >= stages.length || from === to) {
    return stages;
  }
  const next = [...stages];
  const [entry] = next.splice(from, 1);
  if (!entry) {
    return stages;
  }
  next.splice(to, 0, entry);
  return next;
}

export function validateQuestMap(
  quests: Record<string, QuestDef>,
  references: QuestReferences,
): string[] {
  const issues: string[] = [];
  for (const [id, quest] of Object.entries(quests)) {
    for (const issue of validateQuest(id, quest, references)) {
      issues.push(`${id}：${issue}`);
    }
  }
  return issues;
}

function addDialogueCondition(
  index: QuestFlowIndex,
  dialogueId: string,
  nodeId: string,
  condition: DialogueCondition | undefined,
  prefix: string,
): void {
  if (!condition?.questId) {
    return;
  }
  const entry = index[condition.questId] ?? { dialogues: [], achievements: [] };
  const status =
    condition.questStatus === 'active'
      ? '进行中'
      : condition.questStatus === 'completed'
        ? '已完成'
        : condition.questStage !== undefined
          ? `阶段 ${condition.questStage + 1}`
          : '任意状态';
  entry.dialogues.push({
    dialogueId,
    nodeId,
    kind: 'condition',
    detail: `${prefix}：${status}`,
  });
  index[condition.questId] = entry;
}

function addDialogueEffects(
  index: QuestFlowIndex,
  dialogueId: string,
  nodeId: string,
  effects: GameEffect[] | undefined,
  prefix: string,
): void {
  for (const effect of effects ?? []) {
    if (
      effect.type !== 'startQuest' &&
      effect.type !== 'advanceQuest' &&
      effect.type !== 'completeQuest'
    ) {
      continue;
    }
    const kind: QuestLinkKind =
      effect.type === 'startQuest'
        ? 'start'
        : effect.type === 'advanceQuest'
          ? 'advance'
          : 'complete';
    const entry = index[effect.questId] ?? { dialogues: [], achievements: [] };
    entry.dialogues.push({
      dialogueId,
      nodeId,
      kind,
      detail: `${prefix}：${LINK_LABELS[kind]}`,
    });
    index[effect.questId] = entry;
  }
}

function addAchievementQuestConditions(
  index: QuestFlowIndex,
  achievement: AchievementDef,
  condition: AchievementCondition | undefined,
): void {
  if (!condition) {
    return;
  }
  if (condition.type === 'all' || condition.type === 'any') {
    for (const child of condition.conditions) {
      addAchievementQuestConditions(index, achievement, child);
    }
    return;
  }
  if (condition.type !== 'quest' || !condition.questId) {
    return;
  }
  const entry = index[condition.questId] ?? { dialogues: [], achievements: [] };
  if (!entry.achievements.some((item) => item.id === achievement.id)) {
    entry.achievements.push({ id: achievement.id, title: achievement.title });
  }
  index[condition.questId] = entry;
}

/** 汇总任务在对话与成就中的引用位置，供编辑器流程面板与跳转使用 */
export function buildQuestFlowIndex(
  quests: Record<string, QuestDef>,
  dialogues: Record<string, DialogueDef>,
  achievements: AchievementDef[],
): QuestFlowIndex {
  const index: QuestFlowIndex = {};
  for (const questId of Object.keys(quests)) {
    index[questId] = { dialogues: [], achievements: [] };
  }
  for (const [dialogueId, dialogue] of Object.entries(dialogues)) {
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      addDialogueCondition(index, dialogueId, nodeId, node.condition, '节点条件');
      addDialogueEffects(index, dialogueId, nodeId, node.effects, '节点效果');
      (node.choices ?? []).forEach((choice, choiceIndex) => {
        addDialogueCondition(
          index,
          dialogueId,
          nodeId,
          choice.condition,
          `选项 ${choiceIndex + 1} 条件`,
        );
        addDialogueEffects(
          index,
          dialogueId,
          nodeId,
          choice.effects,
          `选项 ${choiceIndex + 1} 效果`,
        );
      });
    }
  }
  for (const achievement of achievements) {
    addAchievementQuestConditions(index, achievement, achievement.condition);
  }
  return index;
}
