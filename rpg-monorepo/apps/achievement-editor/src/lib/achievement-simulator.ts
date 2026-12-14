import type { AchievementCondition } from '@sylvie/types';

export type SimQuestStatus = 'active' | 'completed';
export type SimQuestTarget = SimQuestStatus | 'any';

/**
 * 成就条件试算状态。
 * 语义与 `@sylvie/rpg-progression` 的 `isAchievementMet` 保持一致：
 * - flags：未出现的键视为未设置；
 * - items / kills：未出现的键视为 0；
 * - quests：键不存在或为 undefined 表示任务尚未开始，只有 active / completed 表示已接取；
 * - custom：按布尔启用状态处理。
 */
export interface AchievementSimState {
  flags: Record<string, boolean>;
  items: Record<string, number>;
  kills: Record<string, number>;
  quests: Record<string, SimQuestStatus | undefined>;
  custom: Record<string, boolean>;
}

export type SimValue = boolean | number | string;

export interface SimLeafDetail {
  kind: 'leaf';
  condition: AchievementCondition;
  /** 叶子在条件树中的索引路径，根叶子为 root，子条件为 0、0.1 等 */
  path: string;
  depth: number;
  met: boolean;
  /** 当前模拟值 */
  current: SimValue;
  /** 条件要求值 */
  target: SimValue;
  /** 可读的差距说明；满足时为「已满足」 */
  gap: string;
}

export interface SimGroupDetail {
  kind: 'group';
  type: 'all' | 'any';
  path: string;
  depth: number;
  met: boolean;
  children: SimConditionDetail[];
}

export type SimConditionDetail = SimLeafDetail | SimGroupDetail;

export interface AchievementConditionDetail {
  /** 整体是否满足（与 evaluateAchievementCondition 一致） */
  met: boolean;
  root: SimConditionDetail;
  /** 按从左到右顺序展开的叶子结果 */
  leaves: SimLeafDetail[];
  satisfied: number;
  total: number;
}

export interface SimItemInput {
  id: string;
  requiredCount: number;
}

export interface SimKillInput {
  id: string;
  requiredCount: number;
}

export interface SimQuestInput {
  id: string;
  requiredStatuses: SimQuestTarget[];
}

export interface SimInputs {
  flags: string[];
  items: SimItemInput[];
  kills: SimKillInput[];
  quests: SimQuestInput[];
  custom: string[];
}

export function createEmptySimState(): AchievementSimState {
  return { flags: {}, items: {}, kills: {}, quests: {}, custom: {} };
}

export function cloneSimState(state: AchievementSimState): AchievementSimState {
  return {
    flags: { ...state.flags },
    items: { ...state.items },
    kills: { ...state.kills },
    quests: { ...state.quests },
    custom: { ...state.custom },
  };
}

function questProgress(
  state: AchievementSimState,
  questId: string,
): SimQuestStatus | undefined {
  const status = state.quests?.[questId];
  return status === 'active' || status === 'completed' ? status : undefined;
}

/**
 * 与 rpg-progression 的 isAchievementMet 同语义评估条件。
 * 对格式异常的条件返回 false 而不是抛出异常。
 */
export function evaluateAchievementCondition(
  condition: AchievementCondition,
  state: AchievementSimState,
): boolean {
  if (!condition || typeof condition !== 'object') {
    return false;
  }
  switch (condition.type) {
    case 'flag':
      return Boolean(state.flags?.[condition.flag]) === (condition.value ?? true);
    case 'kill':
      return (state.kills?.[condition.enemyId] ?? 0) >= condition.count;
    case 'item':
      return (state.items?.[condition.itemId] ?? 0) >= condition.count;
    case 'quest': {
      const status = questProgress(state, condition.questId);
      return (
        status !== undefined &&
        (!condition.status || status === condition.status)
      );
    }
    case 'all':
      return (
        Array.isArray(condition.conditions) &&
        condition.conditions.every((child) =>
          evaluateAchievementCondition(child, state),
        )
      );
    case 'any':
      return (
        Array.isArray(condition.conditions) &&
        condition.conditions.some((child) =>
          evaluateAchievementCondition(child, state),
        )
      );
    case 'custom':
      return Boolean(state.custom?.[condition.key]);
    default:
      return false;
  }
}

function evaluateLeaf(
  condition: AchievementCondition,
  state: AchievementSimState,
  path: string,
  depth: number,
): SimLeafDetail {
  const base = { kind: 'leaf' as const, condition, path, depth };
  switch (condition.type) {
    case 'flag': {
      const current = Boolean(state.flags?.[condition.flag]);
      const target = condition.value ?? true;
      const met = current === target;
      return {
        ...base,
        met,
        current,
        target,
        gap: met ? '已满足' : target ? '需要已设置' : '需要未设置',
      };
    }
    case 'kill': {
      const current = state.kills?.[condition.enemyId] ?? 0;
      const target = condition.count;
      const met = current >= target;
      return {
        ...base,
        met,
        current,
        target,
        gap: met ? '已满足' : `还差 ${Math.max(0, target - current)} 个`,
      };
    }
    case 'item': {
      const current = state.items?.[condition.itemId] ?? 0;
      const target = condition.count;
      const met = current >= target;
      return {
        ...base,
        met,
        current,
        target,
        gap: met ? '已满足' : `还差 ${Math.max(0, target - current)} 个`,
      };
    }
    case 'quest': {
      const status = questProgress(state, condition.questId);
      const target: SimQuestTarget = condition.status ?? 'any';
      const current: SimValue = status ?? 'not_started';
      const met =
        status !== undefined && (target === 'any' || status === target);
      let gap = '已满足';
      if (!met) {
        if (status === undefined) {
          gap = '任务尚未开始';
        } else if (target === 'active') {
          gap = '需要任务进行中';
        } else if (target === 'completed') {
          gap = '需要任务已完成';
        } else {
          gap = '需要任务已开始';
        }
      }
      return { ...base, met, current, target, gap };
    }
    case 'custom': {
      const current = Boolean(state.custom?.[condition.key]);
      const target = true;
      const met = current === target;
      return {
        ...base,
        met,
        current,
        target,
        gap: met ? '已满足' : '需要启用自定义键',
      };
    }
    default:
      return {
        ...base,
        met: false,
        current: 'unknown',
        target: 'unknown',
        gap: '未知条件',
      };
  }
}

function evaluateNode(
  condition: AchievementCondition,
  state: AchievementSimState,
  path: string,
  depth: number,
  leaves: SimLeafDetail[],
): SimConditionDetail {
  if (
    condition &&
    (condition.type === 'all' || condition.type === 'any')
  ) {
    const children = (
      Array.isArray(condition.conditions) ? condition.conditions : []
    ).map((child, index) =>
      evaluateNode(
        child,
        state,
        path ? `${path}.${index}` : String(index),
        depth + 1,
        leaves,
      ),
    );
    const met =
      condition.type === 'all'
        ? children.every((child) => child.met)
        : children.some((child) => child.met);
    return {
      kind: 'group',
      type: condition.type,
      path: path || 'root',
      depth,
      met,
      children,
    };
  }
  const leaf = evaluateLeaf(condition, state, path || 'root', depth);
  leaves.push(leaf);
  return leaf;
}

/** 返回整体满足状态与逐叶子结果，用于编辑器试算面板 */
export function evaluateConditionDetail(
  condition: AchievementCondition,
  state: AchievementSimState,
): AchievementConditionDetail {
  const leaves: SimLeafDetail[] = [];
  const root = evaluateNode(condition, state, '', 1, leaves);
  const satisfied = leaves.filter((leaf) => leaf.met).length;
  return {
    met: root.met,
    root,
    leaves,
    satisfied,
    total: leaves.length,
  };
}

/** 收集当前条件树中出现的模拟输入项，供 UI 动态生成控件 */
export function collectSimInputs(condition: AchievementCondition): SimInputs {
  const flags = new Set<string>();
  const items = new Map<string, number>();
  const kills = new Map<string, number>();
  const quests = new Map<string, Set<SimQuestTarget>>();
  const custom = new Set<string>();

  const visit = (node: AchievementCondition): void => {
    if (!node || typeof node !== 'object') {
      return;
    }
    switch (node.type) {
      case 'flag':
        if (node.flag) {
          flags.add(node.flag);
        }
        return;
      case 'item':
        if (node.itemId) {
          const required =
            typeof node.count === 'number' && Number.isFinite(node.count)
              ? Math.max(0, Math.floor(node.count))
              : 0;
          items.set(node.itemId, Math.max(items.get(node.itemId) ?? 0, required));
        }
        return;
      case 'kill':
        if (node.enemyId) {
          const required =
            typeof node.count === 'number' && Number.isFinite(node.count)
              ? Math.max(0, Math.floor(node.count))
              : 0;
          kills.set(node.enemyId, Math.max(kills.get(node.enemyId) ?? 0, required));
        }
        return;
      case 'quest':
        if (node.questId) {
          const statuses = quests.get(node.questId) ?? new Set<SimQuestTarget>();
          statuses.add(node.status ?? 'any');
          quests.set(node.questId, statuses);
        }
        return;
      case 'custom':
        if (node.key) {
          custom.add(node.key);
        }
        return;
      case 'all':
      case 'any':
        if (Array.isArray(node.conditions)) {
          for (const child of node.conditions) {
            visit(child);
          }
        }
        return;
    }
  };

  visit(condition);
  return {
    flags: [...flags],
    items: [...items.entries()].map(([id, requiredCount]) => ({
      id,
      requiredCount,
    })),
    kills: [...kills.entries()].map(([id, requiredCount]) => ({
      id,
      requiredCount,
    })),
    quests: [...quests.entries()].map(([id, requiredStatuses]) => ({
      id,
      requiredStatuses: [...requiredStatuses],
    })),
    custom: [...custom],
  };
}

/**
 * 构造尽可能满足当前条件树所有叶子的状态，用于「全部满足」按钮。
 * 若同一旗帜/任务同时存在互相冲突的要求，无法同时满足，保留最后一次写入。
 */
export function createSatisfiedSimState(
  condition: AchievementCondition,
): AchievementSimState {
  const state = createEmptySimState();
  const visit = (node: AchievementCondition): void => {
    if (!node || typeof node !== 'object') {
      return;
    }
    switch (node.type) {
      case 'flag':
        if (node.flag) {
          state.flags[node.flag] = node.value ?? true;
        }
        return;
      case 'kill':
        if (node.enemyId) {
          const count =
            typeof node.count === 'number' && Number.isFinite(node.count)
              ? Math.max(0, Math.floor(node.count))
              : 0;
          state.kills[node.enemyId] = Math.max(
            state.kills[node.enemyId] ?? 0,
            count,
          );
        }
        return;
      case 'item':
        if (node.itemId) {
          const count =
            typeof node.count === 'number' && Number.isFinite(node.count)
              ? Math.max(0, Math.floor(node.count))
              : 0;
          state.items[node.itemId] = Math.max(
            state.items[node.itemId] ?? 0,
            count,
          );
        }
        return;
      case 'quest':
        if (node.questId) {
          if (node.status) {
            state.quests[node.questId] = node.status;
          } else if (state.quests[node.questId] === undefined) {
            state.quests[node.questId] = 'completed';
          }
        }
        return;
      case 'custom':
        if (node.key) {
          state.custom[node.key] = true;
        }
        return;
      case 'all':
      case 'any':
        if (Array.isArray(node.conditions)) {
          for (const child of node.conditions) {
            visit(child);
          }
        }
        return;
    }
  };
  visit(condition);
  return state;
}
