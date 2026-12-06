import type { QuestProgress } from '@sylvie/types';

export interface AchievementContext {
  flags: Record<string, boolean>;
  kills: Record<string, number>;
  countItem: (itemId: string) => number;
  quests?: Record<string, QuestProgress>;
  custom?: Record<string, boolean>;
}

export type AchievementCondition =
  | { type: 'flag'; flag: string; value?: boolean }
  | { type: 'kill'; enemyId: string; count: number }
  | { type: 'item'; itemId: string; count: number }
  | { type: 'quest'; questId: string; status?: 'active' | 'completed' }
  | { type: 'all'; conditions: AchievementCondition[] }
  | { type: 'any'; conditions: AchievementCondition[] }
  | { type: 'custom'; key: string };

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  hidden?: boolean;
  condition: AchievementCondition;
}

export interface AchievementProgress {
  unlockedAt: number;
}

export type AchievementState = Record<string, AchievementProgress>;

export function isAchievementMet(
  condition: AchievementCondition,
  context: AchievementContext,
): boolean {
  switch (condition.type) {
    case 'flag':
      return Boolean(context.flags[condition.flag]) === (condition.value ?? true);
    case 'kill':
      return (context.kills[condition.enemyId] ?? 0) >= condition.count;
    case 'item':
      return context.countItem(condition.itemId) >= condition.count;
    case 'quest': {
      const progress = context.quests?.[condition.questId];
      return Boolean(progress) && (!condition.status || progress?.status === condition.status);
    }
    case 'all':
      return condition.conditions.every((entry) => isAchievementMet(entry, context));
    case 'any':
      return condition.conditions.some((entry) => isAchievementMet(entry, context));
    case 'custom':
      return Boolean(context.custom?.[condition.key]);
  }
}

/** 返回本次新解锁的成就；已解锁的不会重复写入 */
export function unlockAchievements(
  definitions: AchievementDef[],
  state: AchievementState,
  context: AchievementContext,
  now = Date.now(),
): AchievementDef[] {
  const unlocked: AchievementDef[] = [];
  for (const def of definitions) {
    if (state[def.id]) {
      continue;
    }
    if (isAchievementMet(def.condition, context)) {
      state[def.id] = { unlockedAt: now };
      unlocked.push(def);
    }
  }
  return unlocked;
}

export interface AchievementView {
  def: AchievementDef;
  unlocked: boolean;
  unlockedAt: number;
  met: boolean;
}

export function buildAchievementViews(
  definitions: AchievementDef[],
  state: AchievementState,
  context: AchievementContext,
): AchievementView[] {
  return definitions.map((def) => ({
    def,
    unlocked: Boolean(state[def.id]),
    unlockedAt: state[def.id]?.unlockedAt ?? 0,
    met: isAchievementMet(def.condition, context),
  }));
}
