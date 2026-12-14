import type {
  AchievementCondition,
  AchievementDef,
  EncounterDef,
} from '@sylvie/types';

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

/** 编辑器下拉选项：任意状态映射为 undefined，不把缺省状态当成已完成 */
export const QUEST_STATUS_OPTIONS = [
  { value: 'any', label: '任意状态' },
  ...QUEST_STATUSES,
] as const;

export type QuestStatusOption = (typeof QUEST_STATUS_OPTIONS)[number]['value'];

export const MAX_CONDITION_DEPTH = 5;

/** 安全解析时的硬上限，避免畸形深层 JSON 导致递归过深 */
const MAX_PARSE_DEPTH = 32;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isConditionType(value: unknown): value is ConditionType {
  return (
    typeof value === 'string' &&
    CONDITION_TYPES.some((option) => option.value === value)
  );
}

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

function pushUniqueIssue(issues: string[], message: string): void {
  if (!issues.includes(message)) {
    issues.push(message);
  }
}

function normalizeCount(count: unknown): number {
  return typeof count === 'number' && Number.isFinite(count)
    ? Math.max(1, Math.floor(count))
    : 1;
}

/**
 * 安全解析条件节点：
 * - 保留 flag.value=false 与 quest.status 缺省（任意状态）；
 * - 遇到 null、缺字段、未知类型或畸形子条件时返回可编辑的兜底结构，并记录可读问题；
 * - 设置递归硬上限，避免异常深层 JSON 使编辑器崩溃。
 */
function parseCondition(
  value: unknown,
  path: string,
  depth: number,
  issues: string[],
): AchievementCondition {
  const label = path || '条件';
  if (depth > MAX_PARSE_DEPTH) {
    pushUniqueIssue(issues, `${label} 嵌套过深`);
    return { type: 'flag', flag: '' };
  }
  if (!isRecord(value)) {
    pushUniqueIssue(issues, `${label} 格式无效`);
    return { type: 'flag', flag: '' };
  }
  const type = value.type;
  if (!isConditionType(type)) {
    pushUniqueIssue(
      issues,
      `${label} 使用了未知的条件类型${typeof type === 'string' && type ? `：${type}` : ''}`,
    );
    return { type: 'flag', flag: '' };
  }
  switch (type) {
    case 'flag': {
      if (value.flag !== undefined && typeof value.flag !== 'string') {
        pushUniqueIssue(issues, `${label} 的旗帜必须是字符串`);
      }
      if (value.value !== undefined && typeof value.value !== 'boolean') {
        pushUniqueIssue(issues, `${label} 的旗帜 value 必须是布尔值`);
      }
      const flag = typeof value.flag === 'string' ? value.flag.trim() : '';
      return {
        type: 'flag',
        flag,
        ...(value.value === false ? { value: false } : {}),
      };
    }
    case 'kill': {
      if (value.enemyId !== undefined && typeof value.enemyId !== 'string') {
        pushUniqueIssue(issues, `${label} 的敌人 ID 必须是字符串`);
      }
      if (value.count !== undefined && typeof value.count !== 'number') {
        pushUniqueIssue(issues, `${label} 的击杀数量必须是数字`);
      }
      return {
        type: 'kill',
        enemyId: typeof value.enemyId === 'string' ? value.enemyId.trim() : '',
        count: normalizeCount(value.count),
      };
    }
    case 'item': {
      if (value.itemId !== undefined && typeof value.itemId !== 'string') {
        pushUniqueIssue(issues, `${label} 的物品 ID 必须是字符串`);
      }
      if (value.count !== undefined && typeof value.count !== 'number') {
        pushUniqueIssue(issues, `${label} 的持有数量必须是数字`);
      }
      return {
        type: 'item',
        itemId: typeof value.itemId === 'string' ? value.itemId.trim() : '',
        count: normalizeCount(value.count),
      };
    }
    case 'quest': {
      if (value.questId !== undefined && typeof value.questId !== 'string') {
        pushUniqueIssue(issues, `${label} 的任务 ID 必须是字符串`);
      }
      let status: 'active' | 'completed' | undefined;
      if (value.status !== undefined) {
        if (value.status === 'active' || value.status === 'completed') {
          status = value.status;
        } else {
          pushUniqueIssue(issues, `${label} 的任务状态无效，已按任意状态处理`);
        }
      }
      return {
        type: 'quest',
        questId: typeof value.questId === 'string' ? value.questId.trim() : '',
        ...(status ? { status } : {}),
      };
    }
    case 'all':
    case 'any': {
      const rawChildren = Array.isArray(value.conditions) ? value.conditions : [];
      if (!Array.isArray(value.conditions)) {
        pushUniqueIssue(issues, `${label} 的子条件必须是数组`);
      }
      const conditions = rawChildren.map((child, index) =>
        parseCondition(
          child,
          `${label} → 子条件 ${index + 1}`,
          depth + 1,
          issues,
        ),
      );
      return { type, conditions };
    }
    case 'custom': {
      if (value.key !== undefined && typeof value.key !== 'string') {
        pushUniqueIssue(issues, `${label} 的自定义键必须是字符串`);
      }
      return {
        type: 'custom',
        key: typeof value.key === 'string' ? value.key.trim() : '',
      };
    }
  }
}

export function normalizeCondition(value: unknown): AchievementCondition {
  return parseCondition(value, '', 1, []);
}

export function normalizeAchievement(value: unknown): AchievementDef {
  if (!isRecord(value)) {
    return {
      id: '',
      title: '',
      description: '',
      condition: { type: 'flag', flag: '' },
    };
  }
  return normalizeAchievementRecord(value, '', []);
}

function normalizeAchievementRecord(
  raw: Record<string, unknown>,
  label: string,
  issues: string[],
): AchievementDef {
  const prefix = label ? `${label} 的` : '';
  if (raw.id !== undefined && typeof raw.id !== 'string') {
    pushUniqueIssue(issues, `${prefix}ID 必须是字符串`);
  }
  if (raw.title !== undefined && typeof raw.title !== 'string') {
    pushUniqueIssue(issues, `${prefix}标题必须是字符串`);
  }
  if (raw.description !== undefined && typeof raw.description !== 'string') {
    pushUniqueIssue(issues, `${prefix}描述必须是字符串`);
  }
  if (raw.hidden !== undefined && typeof raw.hidden !== 'boolean') {
    pushUniqueIssue(issues, `${prefix}hidden 必须是布尔值`);
  }
  if (raw.icon !== undefined && typeof raw.icon !== 'string') {
    pushUniqueIssue(issues, `${prefix}图标必须是字符串`);
  }
  if (raw.category !== undefined && typeof raw.category !== 'string') {
    pushUniqueIssue(issues, `${prefix}分类必须是字符串`);
  }
  if (raw.points !== undefined && typeof raw.points !== 'number') {
    pushUniqueIssue(issues, `${prefix}点数必须是数字`);
  }

  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const description =
    typeof raw.description === 'string' ? raw.description.trim() : '';
  const icon = typeof raw.icon === 'string' ? raw.icon.trim() : '';
  const category = typeof raw.category === 'string' ? raw.category.trim() : '';
  const points =
    typeof raw.points === 'number' && Number.isFinite(raw.points)
      ? Math.max(0, Math.floor(raw.points))
      : undefined;

  let condition: AchievementCondition;
  if (raw.condition === undefined || raw.condition === null) {
    pushUniqueIssue(issues, `${prefix}缺少解锁条件`);
    condition = { type: 'flag', flag: '' };
  } else {
    condition = parseCondition(
      raw.condition,
      label ? `${label} 的解锁条件` : '解锁条件',
      1,
      issues,
    );
  }

  return {
    id,
    title,
    description,
    ...(raw.hidden === true ? { hidden: true } : {}),
    ...(points !== undefined && points > 0 ? { points } : {}),
    ...(icon ? { icon } : {}),
    ...(category ? { category } : {}),
    condition,
  };
}

export interface NormalizedAchievementsResult {
  achievements: AchievementDef[];
  issues: string[];
}

/** 将未知输入安全规范化：跳过非对象条目并返回可读的结构问题 */
export function safeNormalizeAchievements(
  input: unknown,
): NormalizedAchievementsResult {
  if (!Array.isArray(input)) {
    return { achievements: [], issues: ['成就数据必须是数组'] };
  }
  const issues: string[] = [];
  const achievements: AchievementDef[] = [];
  input.forEach((raw, index) => {
    const label = `第 ${index + 1} 项成就`;
    if (!isRecord(raw)) {
      pushUniqueIssue(issues, `${label} 格式无效：必须是对象`);
      return;
    }
    achievements.push(normalizeAchievementRecord(raw, label, issues));
  });
  return { achievements, issues };
}

export function normalizeAchievements(input: unknown): AchievementDef[] {
  return safeNormalizeAchievements(input).achievements;
}

export function validateAchievements(
  input: unknown,
  references: AchievementReferences,
): string[] {
  if (!Array.isArray(input)) {
    return ['成就数据必须是数组'];
  }
  const issues: string[] = [];
  const seen = new Set<string>();
  input.forEach((raw, index) => {
    if (!isRecord(raw)) {
      issues.push(`第 ${index + 1} 项成就格式无效：必须是对象`);
      return;
    }
    const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
    const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
    const label = `成就「${rawTitle || rawId || `#${index + 1}`}」`;
    if (typeof raw.id !== 'string' || !rawId) {
      issues.push(`${label} 缺少 ID`);
    } else if (!/^[a-z0-9_-]+$/i.test(rawId)) {
      issues.push(`${label} 的 ID 只能包含字母、数字、下划线与短横线`);
    } else if (seen.has(rawId)) {
      issues.push(`成就 ID 重复：${rawId}`);
    }
    if (rawId) {
      seen.add(rawId);
    }
    if (typeof raw.title !== 'string' || !rawTitle) {
      issues.push(`${label} 缺少标题`);
    }
    if (typeof raw.description !== 'string' || !raw.description.trim()) {
      issues.push(`${label} 缺少描述`);
    }
    if (raw.hidden !== undefined && typeof raw.hidden !== 'boolean') {
      issues.push(`${label} 的隐藏标记必须是布尔值`);
    }
    if (raw.icon !== undefined && typeof raw.icon !== 'string') {
      issues.push(`${label} 的图标资源名必须是字符串`);
    } else if (
      typeof raw.icon === 'string' &&
      raw.icon.trim() &&
      references.icons &&
      !references.icons.includes(raw.icon.trim())
    ) {
      issues.push(`${label} 的图标资源不存在：${raw.icon}`);
    }
    if (raw.category !== undefined && typeof raw.category !== 'string') {
      issues.push(`${label} 的分类必须是字符串`);
    }
    if (
      raw.points !== undefined &&
      (typeof raw.points !== 'number' ||
        !Number.isFinite(raw.points) ||
        raw.points < 0 ||
        Math.floor(raw.points) !== raw.points)
    ) {
      issues.push(`${label} 的点数必须是非负整数`);
    }
    if (raw.condition === undefined || raw.condition === null) {
      issues.push(`${label} 缺少解锁条件`);
    } else {
      validateCondition(
        raw.condition,
        references,
        `${label} 的解锁条件`,
        1,
        issues,
      );
    }
  });
  return issues;
}

function validateCondition(
  value: unknown,
  references: AchievementReferences,
  path: string,
  depth: number,
  issues: string[],
): void {
  if (depth > MAX_CONDITION_DEPTH) {
    issues.push(`${path} 嵌套超过 ${MAX_CONDITION_DEPTH} 层`);
    return;
  }
  if (!isRecord(value)) {
    issues.push(`${path} ${value === undefined || value === null ? '缺失' : '格式无效'}`);
    return;
  }
  const type = value.type;
  if (type === undefined || type === null || type === '') {
    issues.push(`${path} 缺少条件类型`);
    return;
  }
  switch (type) {
    case 'flag': {
      if (typeof value.flag !== 'string' || !value.flag.trim()) {
        issues.push(`${path} 的旗帜不能为空`);
      }
      if (value.value !== undefined && typeof value.value !== 'boolean') {
        issues.push(`${path} 的旗帜 value 必须是布尔值`);
      }
      return;
    }
    case 'kill': {
      const enemyId = typeof value.enemyId === 'string' ? value.enemyId.trim() : '';
      if (
        !enemyId ||
        !references.enemies.some((enemy) => enemy.id === enemyId)
      ) {
        const shown =
          typeof value.enemyId === 'string' ? value.enemyId || '（空）' : '（空）';
        issues.push(`${path} 引用了不存在的敌人：${shown}`);
      }
      if (
        typeof value.count !== 'number' ||
        !Number.isFinite(value.count) ||
        value.count < 1
      ) {
        issues.push(`${path} 的击杀数量必须至少为 1`);
      }
      return;
    }
    case 'item': {
      const itemId = typeof value.itemId === 'string' ? value.itemId.trim() : '';
      if (!itemId || !references.items.some((item) => item.id === itemId)) {
        const shown =
          typeof value.itemId === 'string' ? value.itemId || '（空）' : '（空）';
        issues.push(`${path} 引用了不存在的物品：${shown}`);
      }
      if (
        typeof value.count !== 'number' ||
        !Number.isFinite(value.count) ||
        value.count < 1
      ) {
        issues.push(`${path} 的持有数量必须至少为 1`);
      }
      return;
    }
    case 'quest': {
      const questId = typeof value.questId === 'string' ? value.questId.trim() : '';
      if (
        !questId ||
        !references.quests.some((quest) => quest.id === questId)
      ) {
        const shown =
          typeof value.questId === 'string' ? value.questId || '（空）' : '（空）';
        issues.push(`${path} 引用了不存在的任务：${shown}`);
      }
      if (
        value.status !== undefined &&
        value.status !== 'active' &&
        value.status !== 'completed'
      ) {
        issues.push(`${path} 的任务状态只能为进行中、已完成或任意状态`);
      }
      return;
    }
    case 'custom':
      if (typeof value.key !== 'string' || !value.key.trim()) {
        issues.push(`${path} 的自定义键不能为空`);
      }
      return;
    case 'all':
    case 'any': {
      if (!Array.isArray(value.conditions)) {
        issues.push(`${path} 的子条件必须是数组`);
        return;
      }
      if (value.conditions.length === 0) {
        issues.push(`${path} 至少需要一个子条件`);
        return;
      }
      value.conditions.forEach((child, index) => {
        validateCondition(
          child,
          references,
          `${path} → 子条件 ${index + 1}`,
          depth + 1,
          issues,
        );
      });
      return;
    }
    default:
      issues.push(`${path} 使用了未知的条件类型：${String(type)}`);
  }
}

export function conditionDepth(condition: unknown): number {
  if (!isRecord(condition)) {
    return 1;
  }
  if (
    (condition.type === 'all' || condition.type === 'any') &&
    Array.isArray(condition.conditions) &&
    condition.conditions.length > 0
  ) {
    return (
      1 +
      Math.max(...condition.conditions.map((child) => conditionDepth(child)))
    );
  }
  return 1;
}

export function countLeaves(condition: unknown): number {
  if (
    isRecord(condition) &&
    (condition.type === 'all' || condition.type === 'any') &&
    Array.isArray(condition.conditions)
  ) {
    return condition.conditions.reduce(
      (total, child) => total + countLeaves(child),
      0,
    );
  }
  return 1;
}

function findReferenceName(
  options: { id: string; name: string }[],
  id: string,
): string {
  return options.find((option) => option.id === id)?.name ?? id;
}

function countText(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '?';
}

export function describeCondition(
  condition: unknown,
  references: AchievementReferences,
): string {
  if (!isRecord(condition)) {
    return '未知条件';
  }
  switch (condition.type) {
    case 'flag': {
      const flag = typeof condition.flag === 'string' ? condition.flag.trim() : '';
      return `旗帜 ${flag || '（未填写）'} ${
        condition.value === false ? '未设置' : '已设置'
      }`;
    }
    case 'kill': {
      const enemyId =
        typeof condition.enemyId === 'string' ? condition.enemyId.trim() : '';
      return `击杀 ${findReferenceName(references.enemies, enemyId)} ×${countText(condition.count)}`;
    }
    case 'item': {
      const itemId =
        typeof condition.itemId === 'string' ? condition.itemId.trim() : '';
      return `持有 ${findReferenceName(references.items, itemId)} ×${countText(condition.count)}`;
    }
    case 'quest': {
      const questId =
        typeof condition.questId === 'string' ? condition.questId.trim() : '';
      const statusLabel =
        condition.status === 'active'
          ? '进行中'
          : condition.status === 'completed'
            ? '已完成'
            : '任意状态';
      return `任务「${findReferenceName(references.quests, questId)}」${statusLabel}`;
    }
    case 'custom': {
      const key = typeof condition.key === 'string' ? condition.key.trim() : '';
      return `自定义键 ${key || '（未填写）'}`;
    }
    case 'all':
      return `全部满足（${
        Array.isArray(condition.conditions) ? condition.conditions.length : 0
      } 项）`;
    case 'any':
      return `任一满足（${
        Array.isArray(condition.conditions) ? condition.conditions.length : 0
      } 项）`;
    default:
      return '未知条件';
  }
}

export type EnemyFlagMap = Record<string, readonly string[]>;

/**
 * 从遭遇定义推导每个敌人被击败后写入的旗帜：
 * victoryFlag + victoryEffects 中的 setFlag，并关联到该遭遇包含的所有敌人。
 */
export function buildEnemyVictoryFlags(
  encounters: Record<string, EncounterDef>,
): Record<string, string[]> {
  const result = new Map<string, Set<string>>();
  for (const encounter of Object.values(encounters)) {
    if (!isRecord(encounter)) {
      continue;
    }
    const flags = new Set<string>();
    if (
      typeof encounter.victoryFlag === 'string' &&
      encounter.victoryFlag.trim()
    ) {
      flags.add(encounter.victoryFlag.trim());
    }
    if (Array.isArray(encounter.victoryEffects)) {
      for (const effect of encounter.victoryEffects) {
        if (
          isRecord(effect) &&
          effect.type === 'setFlag' &&
          typeof effect.flag === 'string' &&
          effect.flag.trim()
        ) {
          flags.add(effect.flag.trim());
        }
      }
    }
    if (flags.size === 0 || !Array.isArray(encounter.enemies)) {
      continue;
    }
    for (const enemyId of encounter.enemies) {
      if (typeof enemyId !== 'string' || !enemyId) {
        continue;
      }
      const set = result.get(enemyId) ?? new Set<string>();
      for (const flag of flags) {
        set.add(flag);
      }
      result.set(enemyId, set);
    }
  }
  return Object.fromEntries(
    [...result.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([enemyId, flags]) => [enemyId, [...flags].sort()]),
  );
}

/**
 * 汇总每个敌人的相关成就：
 * - 击杀条件引用该敌人；
 * - 旗帜条件引用了该敌人所在遭遇在胜利时写入的旗帜（含嵌套条件）。
 */
export function achievementsByEnemy(
  achievements: AchievementDef[],
  enemyVictoryFlags: EnemyFlagMap = {},
): Map<string, AchievementDef[]> {
  const index = new Map<string, AchievementDef[]>();
  const enemiesByFlag = new Map<string, string[]>();
  for (const [enemyId, flags] of Object.entries(enemyVictoryFlags)) {
    for (const flag of flags) {
      if (!flag) {
        continue;
      }
      const list = enemiesByFlag.get(flag) ?? [];
      if (!list.includes(enemyId)) {
        list.push(enemyId);
      }
      enemiesByFlag.set(flag, list);
    }
  }
  const add = (enemyId: string, achievement: AchievementDef): void => {
    if (!enemyId) {
      return;
    }
    const list = index.get(enemyId) ?? [];
    if (!list.includes(achievement)) {
      list.push(achievement);
    }
    index.set(enemyId, list);
  };
  const visit = (
    condition: AchievementCondition,
    achievement: AchievementDef,
    killEnemies: Set<string>,
    flagKeys: Set<string>,
  ): void => {
    if (!isRecord(condition)) {
      return;
    }
    switch (condition.type) {
      case 'kill':
        killEnemies.add(condition.enemyId);
        return;
      case 'flag':
        if (condition.flag) {
          flagKeys.add(condition.flag);
        }
        return;
      case 'all':
      case 'any':
        for (const child of condition.conditions) {
          visit(child, achievement, killEnemies, flagKeys);
        }
        return;
      default:
        return;
    }
  };
  for (const achievement of achievements) {
    const killEnemies = new Set<string>();
    const flagKeys = new Set<string>();
    visit(achievement.condition, achievement, killEnemies, flagKeys);
    for (const enemyId of killEnemies) {
      add(enemyId, achievement);
    }
    for (const flag of flagKeys) {
      for (const enemyId of enemiesByFlag.get(flag) ?? []) {
        add(enemyId, achievement);
      }
    }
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
