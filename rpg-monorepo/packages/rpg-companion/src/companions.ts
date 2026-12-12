import type {
  CompanionDef,
  CompanionState,
  CompanionView,
  Stats,
} from '@sylvie/types';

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

/** 同行伙伴提供的全队属性加成 */
export function companionStatBonuses(
  def: CompanionDef | undefined,
): Partial<Stats>[] {
  return def?.stats ? [def.stats] : [];
}

export function normalizeCompanionState(input: unknown): CompanionState {
  if (!input || typeof input !== 'object') {
    return {};
  }
  const activeId = (input as { activeId?: unknown }).activeId;
  return typeof activeId === 'string' && activeId.trim()
    ? { activeId: activeId.trim() }
    : {};
}

export function setActiveCompanion(
  state: CompanionState | undefined,
  activeId: string | undefined,
): CompanionState {
  return activeId ? { ...state, activeId } : { ...state, activeId: undefined };
}
