import type {
  CompanionDef,
  CompanionState,
  CompanionView,
  Stats,
} from '@sylvie/types';

export const MAX_COMPANION_AFFECTION = 100;

export interface CompanionUnlockContext {
  hasFlag(flag: string): boolean;
  isQuestCompleted(questId: string): boolean;
  countItem(itemId: string): number;
}

/** 伙伴是否满足全部解锁条件 */
export function isCompanionUnlocked(
  def: CompanionDef,
  context: CompanionUnlockContext,
): boolean {
  if (def.unlockFlag && !context.hasFlag(def.unlockFlag)) {
    return false;
  }
  if (def.unlockQuestId && !context.isQuestCompleted(def.unlockQuestId)) {
    return false;
  }
  if (def.unlockItemId && context.countItem(def.unlockItemId) <= 0) {
    return false;
  }
  return true;
}

export function companionUnlockHint(def: CompanionDef): string {
  if (def.unlockHint) {
    return def.unlockHint;
  }
  const parts: string[] = [];
  if (def.unlockFlag) {
    parts.push(`旗帜 ${def.unlockFlag}`);
  }
  if (def.unlockQuestId) {
    parts.push(`完成任务 ${def.unlockQuestId}`);
  }
  if (def.unlockItemId) {
    parts.push(`持有物品 ${def.unlockItemId}`);
  }
  return parts.length > 0 ? `解锁条件：${parts.join('、')}` : '初始伙伴';
}

/** 构建菜单视图，保留未解锁伙伴以便展示解锁提示 */
export function buildCompanionViews(
  defs: Record<string, CompanionDef> | undefined,
  state: CompanionState | undefined,
  context: CompanionUnlockContext,
  currentDay = 0,
): CompanionView[] {
  return Object.values(defs ?? {}).map((def) => {
    const unlocked = isCompanionUnlocked(def, context);
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      icon: def.icon,
      unlocked,
      active: unlocked && state?.activeId === def.id,
      ...(def.stats ? { stats: def.stats } : {}),
      unlockHint: companionUnlockHint(def),
      affection: companionAffection(state, def.id),
      maxAffection: MAX_COMPANION_AFFECTION,
      ...(def.favoriteItemId ? { favoriteItemId: def.favoriteItemId } : {}),
      ...(def.fieldSkill ? { fieldSkill: def.fieldSkill } : {}),
      fieldCooldown: companionFieldCooldown(def, state, currentDay),
    };
  });
}

/** 当前同行伙伴；未解锁或 id 无效时返回 undefined */
export function activeCompanionDef(
  defs: Record<string, CompanionDef> | undefined,
  state: CompanionState | undefined,
  context: CompanionUnlockContext,
): CompanionDef | undefined {
  if (!state?.activeId || !defs) {
    return undefined;
  }
  const def = defs[state.activeId];
  return def && isCompanionUnlocked(def, context) ? def : undefined;
}

/** 伙伴好感对应的光环倍率：0 → 1.0，100 → 1.5 */
export function companionAuraMultiplier(affection: number): number {
  const safe = Math.max(0, Math.min(MAX_COMPANION_AFFECTION, Math.floor(affection)));
  return 1 + safe / 200;
}

export function scaleCompanionStats(
  stats: Partial<Stats> | undefined,
  affection: number,
): Partial<Stats> {
  if (!stats) {
    return {};
  }
  const multiplier = companionAuraMultiplier(affection);
  const result: Partial<Stats> = {};
  for (const [key, value] of Object.entries(stats)) {
    if (typeof value === 'number') {
      result[key as keyof Stats] = Math.round(value * multiplier);
    }
  }
  return result;
}

/** 同行伙伴提供的全队属性加成；好感越高光环越强 */
export function companionStatBonuses(
  def: CompanionDef | undefined,
  affection = 0,
): Partial<Stats>[] {
  return def?.stats ? [scaleCompanionStats(def.stats, affection)] : [];
}

export function companionAffection(
  state: CompanionState | undefined,
  companionId: string,
): number {
  const value = state?.affection?.[companionId];
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(MAX_COMPANION_AFFECTION, Math.floor(value)))
    : 0;
}

export function addCompanionAffection(
  state: CompanionState | undefined,
  companionId: string,
  amount: number,
): CompanionState {
  const current = companionAffection(state, companionId);
  const next = Math.max(
    0,
    Math.min(MAX_COMPANION_AFFECTION, current + Math.floor(amount)),
  );
  return {
    ...state,
    affection: {
      ...(state?.affection ?? {}),
      [companionId]: next,
    },
  };
}

export function companionFieldCooldown(
  def: CompanionDef,
  state: CompanionState | undefined,
  currentDay: number,
): number {
  if (!def.fieldSkill) {
    return 0;
  }
  const lastUsed = state?.lastUsed?.[def.id];
  if (typeof lastUsed !== 'number' || !Number.isFinite(lastUsed)) {
    return 0;
  }
  return Math.max(0, Math.ceil(lastUsed + def.fieldSkill.cooldownDays - currentDay));
}

export function canUseCompanionFieldSkill(
  def: CompanionDef,
  state: CompanionState | undefined,
  currentDay: number,
): boolean {
  return Boolean(def.fieldSkill) && companionFieldCooldown(def, state, currentDay) === 0;
}

export function markCompanionFieldSkillUsed(
  state: CompanionState | undefined,
  companionId: string,
  day: number,
): CompanionState {
  return {
    ...state,
    lastUsed: {
      ...(state?.lastUsed ?? {}),
      [companionId]: Math.max(0, Math.floor(day)),
    },
  };
}

export function normalizeCompanionState(input: unknown): CompanionState {
  if (!input || typeof input !== 'object') {
    return {};
  }
  const record = input as {
    activeId?: unknown;
    affection?: unknown;
    lastUsed?: unknown;
  };
  const state: CompanionState = {};
  if (typeof record.activeId === 'string' && record.activeId.trim()) {
    state.activeId = record.activeId.trim();
  }
  if (record.affection && typeof record.affection === 'object') {
    const affection: Record<string, number> = {};
    for (const [companionId, value] of Object.entries(record.affection)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        affection[companionId] = Math.max(
          0,
          Math.min(MAX_COMPANION_AFFECTION, Math.floor(value)),
        );
      }
    }
    if (Object.keys(affection).length > 0) {
      state.affection = affection;
    }
  }
  if (record.lastUsed && typeof record.lastUsed === 'object') {
    const lastUsed: Record<string, number> = {};
    for (const [companionId, value] of Object.entries(record.lastUsed)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        lastUsed[companionId] = Math.max(0, Math.floor(value));
      }
    }
    if (Object.keys(lastUsed).length > 0) {
      state.lastUsed = lastUsed;
    }
  }
  return state;
}

export function setActiveCompanion(
  state: CompanionState | undefined,
  activeId: string | undefined,
): CompanionState {
  return activeId ? { ...state, activeId } : { ...state, activeId: undefined };
}
