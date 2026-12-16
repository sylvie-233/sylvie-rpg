import type {
  QuestDef,
  QuestRequirement,
  QuestRewardDef,
  QuestStageDef,
  QuestStageMarkerDef,
} from '@sylvie/types';

export * from './quest-flow';
export { defaultRequirementLabel, requirementDisplayLabel } from './quest-labels';

export interface QuestReferences {
  items: { id: string; name: string }[];
  enemies: { id: string; name: string }[];
  flags?: string[];
  maps?: { id: string; name: string; width: number; height: number }[];
}

export interface QuestIssue {
  severity: 'error' | 'warning';
  message: string;
}

export interface QuestImportResult {
  quests: Record<string, QuestDef>;
  /** 畸形条目或整体格式错误 */
  issues: string[];
  /** 已尽量容错修复的字段提示 */
  warnings: string[];
}

export const STAGE_REQUIREMENT_KINDS = [
  { value: 'none', label: '无' },
  { value: 'flag', label: '旗帜' },
  { value: 'item', label: '物品' },
  { value: 'kill', label: '击杀' },
] as const;

export type StageRequirementKind = (typeof STAGE_REQUIREMENT_KINDS)[number]['value'];

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeCount(value: unknown, fallback = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.floor(value));
}

function normalizeNonNegativeInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.floor(value));
}

function isValidPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value > 0;
}

function isValidNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

export function requirementKind(requirement: QuestRequirement | undefined): StageRequirementKind {
  const type = requirement?.type;
  return type === 'flag' || type === 'item' || type === 'kill' ? type : 'none';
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

/** 容错规范化条件：未知类型返回 undefined，非法数量回退为 1 */
export function normalizeRequirement(requirement: unknown): QuestRequirement | undefined {
  if (!isPlainObject(requirement)) {
    return undefined;
  }
  const label = asString(requirement.label);
  if (requirement.type === 'flag') {
    return {
      type: 'flag',
      flag: asString(requirement.flag),
      label,
    };
  }
  if (requirement.type === 'item') {
    return {
      type: 'item',
      itemId: asString(requirement.itemId),
      count: normalizeCount(requirement.count),
      label,
    };
  }
  if (requirement.type === 'kill') {
    return {
      type: 'kill',
      enemyId: asString(requirement.enemyId),
      count: normalizeCount(requirement.count),
      label,
    };
  }
  return undefined;
}

function normalizeMarker(raw: unknown): QuestStageMarkerDef | undefined {
  if (!isPlainObject(raw)) return undefined;
  const mapId = asString(raw.mapId);
  if (!mapId) return undefined;
  const xRaw = Number(raw.x);
  const yRaw = Number(raw.y);
  const label = asString(raw.label);
  return {
    mapId,
    x: Number.isFinite(xRaw) ? Math.max(0, Math.round(xRaw)) : 0,
    y: Number.isFinite(yRaw) ? Math.max(0, Math.round(yRaw)) : 0,
    ...(label ? { label } : {}),
  };
}

function normalizeStage(stage: unknown): QuestStageDef | undefined {
  if (!isPlainObject(stage)) {
    return undefined;
  }
  const objective = asString(stage.objective) || asString(stage.text);
  if (!objective) {
    return undefined;
  }
  const requirement = normalizeRequirement(stage.requirement);
  const marker = normalizeMarker(stage.marker);
  return {
    objective,
    ...(requirement ? { requirement } : {}),
    ...(marker ? { marker } : {}),
  };
}

function normalizeRewards(rewards: unknown): QuestRewardDef {
  const source = isPlainObject(rewards) ? rewards : {};
  const rawItems = Array.isArray(source.items) ? source.items : [];
  return {
    gold: normalizeNonNegativeInt(source.gold),
    exp: normalizeNonNegativeInt(source.exp),
    items: rawItems
      .map((item) => {
        if (!isPlainObject(item)) {
          return undefined;
        }
        const itemId = asString(item.itemId) || asString(item.id);
        if (!itemId) {
          return undefined;
        }
        return {
          itemId,
          count: normalizeCount(item.count),
        };
      })
      .filter((item): item is { itemId: string; count: number } => Boolean(item)),
  };
}

/** 容错规范化任务：缺失字段使用默认值，不产生 null / NaN */
export function normalizeQuest(id: string, input: unknown): QuestDef {
  const quest = isPlainObject(input) ? input : {};
  const rawStages = Array.isArray(quest.stages) ? quest.stages : [];
  const stages = rawStages
    .map(normalizeStage)
    .filter((stage): stage is QuestStageDef => Boolean(stage));
  const normalizedId = id.trim() || asString(quest.id);
  return {
    id: normalizedId,
    title: asString(quest.title) || asString(quest.name),
    summary: asString(quest.summary) || asString(quest.description),
    kind: quest.kind === 'main' ? 'main' : 'side',
    stages,
    rewards: normalizeRewards(quest.rewards),
  };
}

interface ParsedEntryContext {
  id: string;
  entry: Record<string, unknown>;
  warnings: string[];
  mode: 'map' | 'array';
}

function inspectEntryWarnings(context: ParsedEntryContext): void {
  const { id, entry, warnings, mode } = context;
  if (mode === 'map') {
    const entryId = asString(entry.id);
    if (entryId && entryId !== id) {
      warnings.push(`任务「${id}」的 id 字段为「${entryId}」，已按键名归一`);
    }
  }
  if (!asString(entry.title) && !asString(entry.name)) {
    warnings.push(`任务「${id}」缺少标题`);
  }
  if (!asString(entry.summary) && asString(entry.description)) {
    warnings.push(`任务「${id}」已从旧字段 description 读取简介`);
  }
  if (entry.stages !== undefined && !Array.isArray(entry.stages)) {
    warnings.push(`任务「${id}」的 stages 不是数组，已按空阶段处理`);
    return;
  }
  const rawStages = Array.isArray(entry.stages) ? entry.stages : [];
  rawStages.forEach((stage, index) => {
    const label = `任务「${id}」阶段 ${index + 1}`;
    if (!isPlainObject(stage)) {
      warnings.push(`${label} 不是对象，已忽略`);
      return;
    }
    if (!asString(stage.objective) && asString(stage.text)) {
      warnings.push(`${label} 已从旧字段 text 读取目标`);
    }
    if (!asString(stage.objective) && !asString(stage.text)) {
      warnings.push(`${label} 目标为空，已忽略`);
    }
    if (stage.requirement === undefined) {
      return;
    }
    if (!isPlainObject(stage.requirement)) {
      warnings.push(`${label} 的条件格式无效，已忽略`);
      return;
    }
    const type = stage.requirement.type;
    if (type !== 'flag' && type !== 'item' && type !== 'kill') {
      warnings.push(`${label} 的条件类型未知（${String(type)}），已忽略`);
      return;
    }
    if (type === 'item' || type === 'kill') {
      const count = stage.requirement.count;
      if (!isValidPositiveInt(count)) {
        warnings.push(`${label} 的数量非法（${String(count)}），已归一为 1`);
      }
    }
  });
  if (entry.rewards !== undefined) {
    if (!isPlainObject(entry.rewards)) {
      warnings.push(`任务「${id}」的 rewards 不是对象，已重置为默认奖励`);
      return;
    }
    const rewards = entry.rewards;
    if (rewards.gold !== undefined && !isValidNonNegativeInt(rewards.gold)) {
      warnings.push(`任务「${id}」的金币奖励非法，已归一为非负整数`);
    }
    if (rewards.exp !== undefined && !isValidNonNegativeInt(rewards.exp)) {
      warnings.push(`任务「${id}」的经验奖励非法，已归一为非负整数`);
    }
    if (rewards.items !== undefined && !Array.isArray(rewards.items)) {
      warnings.push(`任务「${id}」的奖励物品不是数组，已忽略`);
    } else if (Array.isArray(rewards.items)) {
      rewards.items.forEach((item, index) => {
        if (!isPlainObject(item)) {
          warnings.push(`任务「${id}」奖励物品 ${index + 1} 不是对象，已忽略`);
          return;
        }
        if (!isValidPositiveInt(item.count)) {
          warnings.push(`任务「${id}」奖励物品 ${index + 1} 数量非法，已归一为 1`);
        }
      });
    }
  }
}

function addParsedEntry(
  result: QuestImportResult,
  id: string,
  entry: Record<string, unknown>,
  mode: 'map' | 'array',
): void {
  if (result.quests[id]) {
    result.issues.push(`任务 ID 重复：${id}，已跳过重复条目`);
    return;
  }
  inspectEntryWarnings({ id, entry, warnings: result.warnings, mode });
  result.quests[id] = normalizeQuest(id, entry);
}

/**
 * 容错解析导入的任务 JSON：
 * - 支持以任务 ID 为键的对象、`{ quests: ... }` 包装对象、以及带 id 的任务数组；
 * - 逐条规范化并收集可读问题，畸形条目跳过而不抛出异常。
 */
export function parseQuestImport(raw: unknown): QuestImportResult {
  const result: QuestImportResult = { quests: {}, issues: [], warnings: [] };
  let source: unknown = raw;
  if (isPlainObject(raw) && !Array.isArray(raw) && 'quests' in raw) {
    const wrapped = raw.quests;
    const looksLikeQuestEntry = typeof raw.title === 'string' || Array.isArray(raw.stages);
    const wrappedLooksLikeQuestEntry =
      isPlainObject(wrapped) &&
      (typeof wrapped.id === 'string' ||
        typeof wrapped.title === 'string' ||
        Array.isArray(wrapped.stages));
    const wrapperKeysOnly = Object.keys(raw).every(
      (key) => key === 'quests' || key === 'version',
    );
    if (
      !looksLikeQuestEntry &&
      !wrappedLooksLikeQuestEntry &&
      wrapperKeysOnly &&
      (isPlainObject(wrapped) || Array.isArray(wrapped))
    ) {
      source = wrapped;
      result.warnings.push('检测到包装对象，已读取其中的 quests 字段');
    }
  }
  if (Array.isArray(source)) {
    source.forEach((item, index) => {
      if (!isPlainObject(item)) {
        result.issues.push(`第 ${index + 1} 项不是任务对象，已跳过`);
        return;
      }
      const id = asString(item.id);
      if (!id) {
        result.issues.push(`第 ${index + 1} 项缺少任务 ID，已跳过`);
        return;
      }
      addParsedEntry(result, id, item, 'array');
    });
  } else if (isPlainObject(source)) {
    for (const [rawKey, item] of Object.entries(source)) {
      const id = rawKey.trim();
      if (!id) {
        result.issues.push('存在空任务 ID 的条目，已跳过');
        continue;
      }
      if (!isPlainObject(item)) {
        result.issues.push(`任务「${id}」不是对象，已跳过`);
        continue;
      }
      addParsedEntry(result, id, item, 'map');
    }
  } else {
    result.issues.push('任务 JSON 必须是以任务 ID 为键的对象或任务数组');
    return result;
  }
  if (Object.keys(result.quests).length === 0 && result.issues.length === 0) {
    result.issues.push('任务 JSON 为空，没有可导入的任务');
  }
  return result;
}

/**
 * 校验任务并返回带严重级别的问题：
 * - error：ID、标题、阶段、条件类型、数量、奖励与引用均需合法；
 * - warning：空条件说明、未知旗帜等不阻断保存但建议处理的问题。
 */
export function validateQuestIssues(
  id: string,
  quest: QuestDef,
  references: QuestReferences,
): QuestIssue[] {
  const issues: QuestIssue[] = [];
  const error = (message: string): void => {
    issues.push({ severity: 'error', message });
  };
  const warning = (message: string): void => {
    issues.push({ severity: 'warning', message });
  };
  if (!isPlainObject(quest)) {
    error('任务数据格式无效');
    return issues;
  }
  const normalizedId = typeof id === 'string' ? id.trim() : '';
  if (!/^[a-z0-9_-]+$/i.test(normalizedId)) {
    error('任务 ID 只能包含字母、数字、下划线与短横线');
  }
  const title = asString(quest.title);
  if (!title) {
    error('任务标题不能为空');
  }
  const rawStages: unknown = quest.stages;
  if (!Array.isArray(rawStages)) {
    error('阶段列表格式无效');
  }
  const stages = Array.isArray(rawStages) ? rawStages : [];
  if (Array.isArray(rawStages) && stages.length === 0) {
    error('任务至少需要一个阶段');
  }
  const itemIds = new Set(references.items.map((item) => item.id));
  const enemyIds = new Set(references.enemies.map((enemy) => enemy.id));
  const flagIds = references.flags ? new Set(references.flags) : null;
  stages.forEach((stage, index) => {
    const stageLabel = `阶段 ${index + 1}`;
    if (!isPlainObject(stage)) {
      error(`${stageLabel} 格式无效`);
      return;
    }
    const objective = asString(stage.objective) || asString(stage.text);
    if (!objective) {
      error(`${stageLabel} 目标不能为空`);
    }
    if (stage.marker !== undefined) {
      if (!isPlainObject(stage.marker)) {
        error(`${stageLabel} 地图标记格式无效`);
      } else {
        const marker = stage.marker as Record<string, unknown>;
        const mapId = asString(marker.mapId);
        const x = Number(marker.x);
        const y = Number(marker.y);
        if (!mapId) {
          error(`${stageLabel} 地图标记缺少 mapId`);
        } else if (references.maps) {
          const map = references.maps.find((entry) => entry.id === mapId);
          if (!map) {
            error(`${stageLabel} 地图标记引用了不存在的地图：${mapId}`);
          } else if (
            !Number.isFinite(x) ||
            !Number.isFinite(y) ||
            x < 0 ||
            y < 0 ||
            x >= map.width ||
            y >= map.height
          ) {
            error(`${stageLabel} 地图标记坐标超出地图 ${mapId} 范围（0..${map.width - 1}, 0..${map.height - 1}）`);
          }
        } else if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) {
          error(`${stageLabel} 地图标记坐标必须为非负数字`);
        }
      }
    }
    if (stage.requirement === undefined) {
      return;
    }
    if (!isPlainObject(stage.requirement)) {
      error(`${stageLabel} 条件格式无效`);
      return;
    }
    const requirement = stage.requirement;
    const type = requirement.type;
    if (type !== 'flag' && type !== 'item' && type !== 'kill') {
      error(`${stageLabel} 条件类型无效：${String(type)}`);
      return;
    }
    const label = asString(requirement.label);
    if (type === 'flag') {
      const flag = asString(requirement.flag);
      if (!flag) {
        error(`${stageLabel} 旗帜不能为空`);
      } else if (flagIds && !flagIds.has(flag)) {
        warning(`${stageLabel} 使用了未知旗帜：${flag}（内容包内未找到该旗帜来源）`);
      }
    } else if (type === 'item') {
      const itemId = asString(requirement.itemId);
      if (!itemId) {
        error(`${stageLabel} 物品不能为空`);
      } else if (!itemIds.has(itemId)) {
        error(`${stageLabel} 物品不存在：${itemId}`);
      }
      if (!isValidPositiveInt(requirement.count)) {
        error(`${stageLabel} 数量必须是有限正整数`);
      }
    } else {
      const enemyId = asString(requirement.enemyId);
      if (!enemyId) {
        error(`${stageLabel} 敌人不能为空`);
      } else if (!enemyIds.has(enemyId)) {
        error(`${stageLabel} 敌人不存在：${enemyId}`);
      }
      if (!isValidPositiveInt(requirement.count)) {
        error(`${stageLabel} 数量必须是有限正整数`);
      }
    }
    if (!label) {
      warning(`${stageLabel} 条件说明（label）为空，运行时 HUD 会显示空标签，建议填写或使用引用名称`);
    }
  });
  if (quest.rewards !== undefined) {
    if (!isPlainObject(quest.rewards)) {
      error('奖励配置格式无效');
    } else {
      const rewards = quest.rewards;
      if (rewards.gold !== undefined && !isValidNonNegativeInt(rewards.gold)) {
        error('金币奖励必须是非负整数');
      }
      if (rewards.exp !== undefined && !isValidNonNegativeInt(rewards.exp)) {
        error('经验奖励必须是非负整数');
      }
      if (rewards.items !== undefined && !Array.isArray(rewards.items)) {
        error('奖励物品格式无效');
      } else if (Array.isArray(rewards.items)) {
        rewards.items.forEach((item, index) => {
          const label = `奖励物品 ${index + 1}`;
          if (!isPlainObject(item)) {
            error(`${label} 格式无效`);
            return;
          }
          const itemId = asString(item.itemId);
          if (!itemId) {
            error(`${label} 的物品 ID 不能为空`);
          } else if (!itemIds.has(itemId)) {
            error(`奖励物品不存在：${itemId}`);
          }
          if (!isValidPositiveInt(item.count)) {
            error(`${label} 数量必须是有限正整数`);
          }
        });
      }
    }
  }
  return issues;
}

/** 兼容旧接口：返回全部问题文本（error + warning） */
export function validateQuest(
  id: string,
  quest: QuestDef,
  references: QuestReferences,
): string[] {
  return validateQuestIssues(id, quest, references).map((issue) => issue.message);
}

/** 补充当前任务集合运行时生成的完成旗帜，避免被误报为未知旗帜 */
export function augmentQuestReferences(
  references: QuestReferences,
  quests: Record<string, QuestDef>,
): QuestReferences {
  if (!references.flags) {
    return references;
  }
  const flags = new Set(references.flags);
  for (const questId of Object.keys(quests)) {
    flags.add(`quest_completed:${questId}`);
  }
  return { ...references, flags: [...flags].sort() };
}

export function validateQuestMapIssues(
  quests: Record<string, QuestDef>,
  references: QuestReferences,
): QuestIssue[] {
  const augmented = augmentQuestReferences(references, quests);
  const issues: QuestIssue[] = [];
  for (const [id, quest] of Object.entries(quests)) {
    if (quest && quest.id !== id) {
      issues.push({
        severity: 'warning',
        message: `${id}：任务对象的 id 字段为「${quest.id}」，与键名不一致`,
      });
    }
    for (const issue of validateQuestIssues(id, quest, augmented)) {
      issues.push({ severity: issue.severity, message: `${id}：${issue.message}` });
    }
  }
  return issues;
}

export function validateQuestMap(
  quests: Record<string, QuestDef>,
  references: QuestReferences,
): string[] {
  return validateQuestMapIssues(quests, references).map((issue) => issue.message);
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

export function duplicateStage(
  stages: QuestStageDef[],
  index: number,
): QuestStageDef[] {
  const stage = stages[index];
  if (!stage) {
    return stages;
  }
  const copy = structuredClone(stage);
  copy.objective = `${copy.objective}（副本）`;
  const next = [...stages];
  next.splice(index + 1, 0, copy);
  return next;
}

export function reorderStage(
  stages: QuestStageDef[],
  from: number,
  to: number,
): QuestStageDef[] {
  if (from < 0 || to < 0 || from >= stages.length || to >= stages.length || from === to) {
    return stages;
  }
  const next = [...stages];
  const [entry] = next.splice(from, 1);
  if (!entry) {
    return stages;
  }
  next.splice(to, 0, entry);
  return next;
}
