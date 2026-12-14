import type { AchievementCondition, AchievementDef } from '@sylvie/types';

export interface AchievementReferences {
  quests: { id: string; name: string }[];
  items: { id: string; name: string }[];
  enemies: { id: string; name: string }[];
  skills: { id: string; name: string }[];
  flags: string[];
  /** 可选：可用图标资源名，用于校验成就图标 */
  icons?: string[];
}

export const CONDITION_TYPES = [
  { value: 'flag', label: '旗帜' },
  { value: 'kill', label: '击杀敌人' },
  { value: 'item', label: '持有物品' },
  { value: 'quest', label: '任务状态' },
  { value: 'all', label: '全部满足（AND）' },
  { value: 'any', label: '任一满足（OR）' },
  { value: 'custom', label: '自定义键' },
] as const;

export type ConditionType = (typeof CONDITION_TYPES)[number]['value'];

export const QUEST_STATUSES = [
  { value: 'active', label: '进行中' },
  { value: 'completed', label: '已完成' },
] as const;

export const MAX_CONDITION_DEPTH = 5;

export function conditionType(condition: AchievementCondition): ConditionType {
  return condition.type;
}

export function createCondition(type: ConditionType): AchievementCondition {
  switch (type) {
    case 'kill':
      return { type, enemyId: '', count: 1 };
    case 'item':
      return { type, itemId: '', count: 1 };
    case 'quest':
      return { type, questId: '', status: 'completed' };
    case 'all':
    case 'any':
      return { type, conditions: [] };
    case 'custom':
      return { type, key: '' };
    default:
      return { type: 'flag', flag: '' };
  }
}

export function createAchievement(id = 'new_achievement'): AchievementDef {
  return {
    id,
    title: '新成就',
    description: '',
    hidden: false,
    points: 10,
    condition: createCondition('flag'),
  };
}

export function normalizeAchievement(achievement: AchievementDef): AchievementDef {
  const points =
    typeof achievement.points === 'number' && Number.isFinite(achievement.points)
      ? Math.max(0, Math.floor(achievement.points))
      : undefined;
  const icon = achievement.icon?.trim();
  const category = achievement.category?.trim();
  return {
    id: achievement.id.trim(),
    title: achievement.title.trim(),
    description: achievement.description.trim(),
    ...(achievement.hidden ? { hidden: true } : {}),
    ...(points !== undefined && points > 0 ? { points } : {}),
    ...(icon ? { icon } : {}),
    ...(category ? { category } : {}),
    condition: normalizeCondition(achievement.condition),
  };
}

export function normalizeCondition(condition: AchievementCondition): AchievementCondition {
  switch (condition.type) {
    case 'flag':
      return { type: 'flag', flag: condition.flag.trim(), ...(condition.value === false ? { value: false } : {}) };
    case 'kill':
      return {
        type: 'kill',
        enemyId: condition.enemyId.trim(),
        count: normalizeCount(condition.count),
      };
    case 'item':
      return {
        type: 'item',
        itemId: condition.itemId.trim(),
        count: normalizeCount(condition.count),
      };
    case 'quest':
      return {
        type: 'quest',
        questId: condition.questId.trim(),
        ...(condition.status === 'active' || condition.status === 'completed'
          ? { status: condition.status }
          : {}),
      };
    case 'all':
    case 'any':
      return {
        type: condition.type,
        conditions: condition.conditions.map(normalizeCondition),
      };
    case 'custom':
      return { type: 'custom', key: condition.key.trim() };
    default:
      return { type: 'flag', flag: '' };
  }
}

function normalizeCount(count: number): number {
  return Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
}

export function normalizeAchievements(achievements: AchievementDef[]): AchievementDef[] {
  return achievements.map(normalizeAchievement);
}

export function validateAchievements(
  achievements: AchievementDef[],
  references: AchievementReferences,
): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  achievements.forEach((achievement, index) => {
    const label = `成就「${achievement.title || achievement.id || `#${index + 1}`}」`;
    const id = achievement.id.trim();
    if (!id) {
      issues.push(`${label} 缺少 ID`);
    } else if (!/^[a-z0-9_-]+$/i.test(id)) {
      issues.push(`${label} 的 ID 只能包含字母、数字、下划线与短横线`);
    } else if (seen.has(id)) {
      issues.push(`成就 ID 重复：${id}`);
    }
    seen.add(id);
    if (!achievement.title.trim()) {
      issues.push(`${label} 缺少标题`);
    }
    if (!achievement.description.trim()) {
      issues.push(`${label} 缺少描述`);
    }
    if (
      achievement.icon?.trim() &&
      references.icons &&
      !references.icons.includes(achievement.icon.trim())
    ) {
      issues.push(`${label} 的图标资源不存在：${achievement.icon}`);
    }
    if (
      achievement.points !== undefined &&
      (!Number.isFinite(achievement.points) ||
        achievement.points < 0 ||
        Math.floor(achievement.points) !== achievement.points)
    ) {
      issues.push(`${label} 的点数必须是非负整数`);
    }
    validateCondition(achievement.condition, references, `${label} 的解锁条件`, 1, issues);
  });
  return issues;
}

function validateCondition(
  condition: AchievementCondition,
  references: AchievementReferences,
  path: string,
  depth: number,
  issues: string[],
): void {
  if (depth > MAX_CONDITION_DEPTH) {
    issues.push(`${path} 嵌套超过 ${MAX_CONDITION_DEPTH} 层`);
    return;
  }
  switch (condition.type) {
    case 'flag':
      if (!condition.flag.trim()) {
        issues.push(`${path} 的旗帜不能为空`);
      }
      return;
    case 'kill': {
      if (!references.enemies.some((enemy) => enemy.id === condition.enemyId)) {
        issues.push(`${path} 引用了不存在的敌人：${condition.enemyId || '（空）'}`);
      }
      if (!Number.isFinite(condition.count) || condition.count < 1) {
        issues.push(`${path} 的击杀数量必须至少为 1`);
      }
      return;
    }
    case 'item': {
      if (!references.items.some((item) => item.id === condition.itemId)) {
        issues.push(`${path} 引用了不存在的物品：${condition.itemId || '（空）'}`);
      }
      if (!Number.isFinite(condition.count) || condition.count < 1) {
        issues.push(`${path} 的持有数量必须至少为 1`);
      }
      return;
    }
    case 'quest':
      if (!references.quests.some((quest) => quest.id === condition.questId)) {
        issues.push(`${path} 引用了不存在的任务：${condition.questId || '（空）'}`);
      }
      return;
    case 'custom':
      if (!condition.key.trim()) {
        issues.push(`${path} 的自定义键不能为空`);
      }
      return;
    case 'all':
    case 'any': {
      if (condition.conditions.length === 0) {
        issues.push(`${path} 至少需要一个子条件`);
        return;
      }
      condition.conditions.forEach((child, index) => {
        validateCondition(child, references, `${path} → 子条件 ${index + 1}`, depth + 1, issues);
      });
      return;
    }
    default:
      issues.push(`${path} 使用了未知的条件类型`);
  }
}

export function conditionDepth(condition: AchievementCondition): number {
  if (condition.type !== 'all' && condition.type !== 'any') {
    return 1;
  }
  if (condition.conditions.length === 0) {
    return 1;
  }
  return 1 + Math.max(...condition.conditions.map(conditionDepth));
}

export function countLeaves(condition: AchievementCondition): number {
  if (condition.type !== 'all' && condition.type !== 'any') {
    return 1;
  }
  return condition.conditions.reduce((total, child) => total + countLeaves(child), 0);
}

function questName(references: AchievementReferences, questId: string): string {
  return references.quests.find((quest) => quest.id === questId)?.name ?? questId;
}

function itemName(references: AchievementReferences, itemId: string): string {
  return references.items.find((item) => item.id === itemId)?.name ?? itemId;
}

function enemyName(references: AchievementReferences, enemyId: string): string {
  return references.enemies.find((enemy) => enemy.id === enemyId)?.name ?? enemyId;
}

export function describeCondition(
  condition: AchievementCondition,
  references: AchievementReferences,
): string {
  switch (condition.type) {
    case 'flag':
      return `旗帜 ${condition.flag || '（未填写）'}`;
    case 'kill':
      return `击杀 ${enemyName(references, condition.enemyId)} ×${condition.count}`;
    case 'item':
      return `持有 ${itemName(references, condition.itemId)} ×${condition.count}`;
    case 'quest':
      return `任务「${questName(references, condition.questId)}」${
        condition.status === 'active' ? '进行中' : '已完成'
      }`;
    case 'custom':
      return `自定义键 ${condition.key || '（未填写）'}`;
    case 'all':
      return `全部满足（${condition.conditions.length} 项）`;
    case 'any':
      return `任一满足（${condition.conditions.length} 项）`;
    default:
      return '未知条件';
  }
}

/** 统计每个敌人被哪些成就的击杀条件引用，用于图鉴页提示 */
export function achievementsByEnemy(
  achievements: AchievementDef[],
): Map<string, AchievementDef[]> {
  const index = new Map<string, AchievementDef[]>();
  const visit = (condition: AchievementCondition, achievement: AchievementDef): void => {
    if (condition.type === 'kill') {
      const list = index.get(condition.enemyId) ?? [];
      if (!list.includes(achievement)) {
        list.push(achievement);
      }
      index.set(condition.enemyId, list);
      return;
    }
    if (condition.type === 'all' || condition.type === 'any') {
      for (const child of condition.conditions) {
        visit(child, achievement);
      }
    }
  };
  for (const achievement of achievements) {
    visit(achievement.condition, achievement);
  }
  return index;
}

/** 将成就从 from 移动到 to，越界时保持原顺序 */
export function reorderAchievements(
  achievements: AchievementDef[],
  from: number,
  to: number,
): AchievementDef[] {
  if (
    from < 0 ||
    to < 0 ||
    from >= achievements.length ||
    to >= achievements.length ||
    from === to
  ) {
    return achievements;
  }
  const next = [...achievements];
  const [entry] = next.splice(from, 1);
  if (!entry) {
    return achievements;
  }
  next.splice(to, 0, entry);
  return next;
}
