import type { QuestDef } from '@sylvie/types';

export const QUEST_HISTORY_LIMIT = 50;

export interface QuestHistorySnapshot {
  quests: Record<string, QuestDef>;
  selected: string;
}

export interface QuestHistoryState {
  past: QuestHistorySnapshot[];
  future: QuestHistorySnapshot[];
}

export function createQuestHistory(): QuestHistoryState {
  return { past: [], future: [] };
}

export function cloneQuestHistorySnapshot(
  snapshot: QuestHistorySnapshot,
): QuestHistorySnapshot {
  return {
    quests: structuredClone(snapshot.quests),
    selected: snapshot.selected,
  };
}

function trimPast(list: QuestHistorySnapshot[], limit: number): QuestHistorySnapshot[] {
  if (list.length <= limit) {
    return list;
  }
  return list.slice(list.length - limit);
}

/** 记录一次历史（最多保存 limit 步可撤销状态）并清空重做栈 */
export function pushQuestHistory(
  history: QuestHistoryState,
  current: QuestHistorySnapshot,
  limit = QUEST_HISTORY_LIMIT,
): QuestHistoryState {
  if (limit <= 0) {
    return { past: [], future: [] };
  }
  return {
    past: trimPast([...history.past, cloneQuestHistorySnapshot(current)], limit),
    future: [],
  };
}

export function undoQuestHistory(
  history: QuestHistoryState,
  current: QuestHistorySnapshot,
  limit = QUEST_HISTORY_LIMIT,
): { history: QuestHistoryState; snapshot: QuestHistorySnapshot } | null {
  const snapshot = history.past[history.past.length - 1];
  if (!snapshot) {
    return null;
  }
  return {
    snapshot: cloneQuestHistorySnapshot(snapshot),
    history: {
      past: history.past.slice(0, -1),
      future: trimPast(
        [cloneQuestHistorySnapshot(current), ...history.future],
        limit,
      ),
    },
  };
}

export function redoQuestHistory(
  history: QuestHistoryState,
  current: QuestHistorySnapshot,
  limit = QUEST_HISTORY_LIMIT,
): { history: QuestHistoryState; snapshot: QuestHistorySnapshot } | null {
  const snapshot = history.future[0];
  if (!snapshot) {
    return null;
  }
  return {
    snapshot: cloneQuestHistorySnapshot(snapshot),
    history: {
      past: trimPast(
        [...history.past, cloneQuestHistorySnapshot(current)],
        limit,
      ),
      future: history.future.slice(1),
    },
  };
}
