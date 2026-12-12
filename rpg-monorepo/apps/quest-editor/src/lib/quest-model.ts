import type {
  QuestDef,
  QuestRequirement,
  QuestRewardDef,
  QuestStageDef,
} from '@sylvie/types';

export interface QuestReferences {
  items: { id: string; name: string }[];
  enemies: { id: string; name: string }[];
}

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
