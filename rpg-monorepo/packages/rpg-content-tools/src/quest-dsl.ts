import type {
  QuestDef,
  QuestRequirement,
  QuestRewardDef,
} from '@sylvie/types';

export interface QuestStageInput {
  objective: string;
  requirement?: QuestRequirement;
}

export interface QuestScript {
  id: string;
  title: string;
  summary: string;
  kind: 'main' | 'side';
  /** 直接写目标文案，或写带展示条件的对象 */
  stages: (string | QuestStageInput)[];
  rewards?: QuestRewardDef;
}

/** 任务 DSL：字符串阶段自动转成 { objective }，减少样板代码 */
export function defineQuest(script: QuestScript): QuestDef {
  return {
    id: script.id,
    title: script.title,
    summary: script.summary,
    kind: script.kind,
    stages: script.stages.map((stage) =>
      typeof stage === 'string' ? { objective: stage } : stage,
    ),
    rewards: script.rewards,
  };
}

export function questStage(
  objective: string,
  requirement?: QuestRequirement,
): QuestStageInput {
  return { objective, requirement };
}
