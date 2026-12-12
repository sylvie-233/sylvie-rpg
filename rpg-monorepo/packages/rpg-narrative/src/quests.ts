import type { QuestDef, QuestProgress, QuestRequirement } from '@sylvie/types';

export interface QuestContext {
  flags: Record<string, boolean>;
  kills: Record<string, number>;
  countItem: (itemId: string) => number;
}

export type QuestChange = 'none' | 'advanced' | 'completed';

export function startQuest(
  progress: Record<string, QuestProgress>,
  questId: string,
): boolean {
  if (progress[questId]) {
    return false;
  }
  progress[questId] = { status: 'active', stage: 0 };
  return true;
}

export function advanceQuest(
  progress: Record<string, QuestProgress>,
  questId: string,
  def: QuestDef,
): QuestChange {
  const current = progress[questId];
  if (!current || current.status !== 'active') {
    return 'none';
  }
  current.stage += 1;
  if (current.stage >= def.stages.length) {
    current.status = 'completed';
    return 'completed';
  }
  return 'advanced';
}

export function completeQuest(
  progress: Record<string, QuestProgress>,
  questId: string,
  def?: QuestDef,
): boolean {
  const current = progress[questId];
  if (!current || current.status === 'completed') {
    return false;
  }
  current.status = 'completed';
  if (def) {
    current.stage = def.stages.length;
  }
  return true;
}

export interface RequirementProgress {
  label: string;
  current: number;
  target: number;
  met: boolean;
}

export function requirementProgress(
  requirement: QuestRequirement,
  context: QuestContext,
): RequirementProgress {
  let current = 0;
  let target = 1;
  if (requirement.type === 'flag') {
    current = context.flags[requirement.flag] ? 1 : 0;
  } else if (requirement.type === 'item') {
    current = context.countItem(requirement.itemId);
    target = requirement.count;
  } else {
    current = context.kills[requirement.enemyId] ?? 0;
    target = requirement.count;
  }
  return {
    label: requirement.label,
    current,
    target,
    met: current >= target,
  };
}
