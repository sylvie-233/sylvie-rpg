import type {
  AchievementCondition,
  AchievementDef,
  DialogueChoiceDef,
  DialogueCondition,
  DialogueDef,
  DialogueNodeDef,
  GameEffect,
  MapMeta,
  QuestDef,
  QuestRequirement,
  QuestRewardDef,
  RpgContentPack,
} from '@sylvie/types';

import { isRecord } from './cutscene-model';

/**
 * 内容包 JSON 快照解析（纯函数）。
 * 服务端每次请求从磁盘读取 dialogues.json / maps.json / achievements.json / quests.json，
 * 解析失败或格式异常时由调用方回退到内存内容包，并附带可读 warning。
 */

export interface ParsedResult<T> {
  value?: T;
  warnings: string[];
}

export interface ParsedContentParts {
  dialogues?: Record<string, DialogueDef>;
  maps?: MapMeta[];
  achievements?: AchievementDef[];
  quests?: Record<string, QuestDef>;
}

export interface MapChestSource {
  mapId: string;
  mapName: string;
  objectName: string;
  itemId?: string;
  count?: number;
}

function setOwnEntry<T>(
  target: Record<string, T>,
  key: string,
  value: T,
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function parseEffectList(
  raw: unknown,
  path: string,
  warnings: string[],
): GameEffect[] | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (!Array.isArray(raw)) {
    warnings.push(`${path} 不是数组，已忽略`);
    return undefined;
  }
  const effects: GameEffect[] = [];
  raw.forEach((item, index) => {
    if (!isRecord(item)) {
      warnings.push(`${path}[${index}] 不是对象，已忽略`);
      return;
    }
    const type = trimmedString(item.type);
    if (!type) {
      warnings.push(`${path}[${index}] 缺少 type，已忽略`);
      return;
    }
    effects.push({ ...item, type } as GameEffect);
  });
  return effects;
}

function parseChoice(
  raw: unknown,
  path: string,
  warnings: string[],
): DialogueChoiceDef | undefined {
  if (!isRecord(raw)) {
    warnings.push(`${path} 不是对象，已忽略`);
    return undefined;
  }
  const label = typeof raw.label === 'string' ? raw.label : '';
  const effects = parseEffectList(raw.effects, `${path}.effects`, warnings);
  const condition =
    raw.condition === undefined || raw.condition === null
      ? undefined
      : isRecord(raw.condition)
        ? (raw.condition as DialogueCondition)
        : undefined;
  if (
    raw.condition !== undefined &&
    raw.condition !== null &&
    !isRecord(raw.condition)
  ) {
    warnings.push(`${path}.condition 格式无效，已忽略`);
  }
  const choice: DialogueChoiceDef = { label };
  if (condition) {
    choice.condition = condition;
  }
  if (effects && effects.length > 0) {
    choice.effects = effects;
  }
  if (typeof raw.next === 'string') {
    choice.next = raw.next;
  }
  return choice;
}

function parseDialogueNode(
  raw: Record<string, unknown>,
  path: string,
  warnings: string[],
): DialogueNodeDef {
  const text = typeof raw.text === 'string' ? raw.text : '';
  const speaker = typeof raw.speaker === 'string' ? raw.speaker : undefined;
  const portrait =
    typeof raw.portrait === 'string'
      ? raw.portrait
      : raw.portrait === null
        ? null
        : undefined;
  const condition =
    raw.condition === undefined || raw.condition === null
      ? undefined
      : isRecord(raw.condition)
        ? (raw.condition as DialogueCondition)
        : undefined;
  if (
    raw.condition !== undefined &&
    raw.condition !== null &&
    !isRecord(raw.condition)
  ) {
    warnings.push(`${path}.condition 格式无效，已忽略`);
  }
  const effects = parseEffectList(raw.effects, `${path}.effects`, warnings);
  const choices: DialogueChoiceDef[] = [];
  if (raw.choices !== undefined && raw.choices !== null) {
    if (!Array.isArray(raw.choices)) {
      warnings.push(`${path}.choices 不是数组，已忽略`);
    } else {
      raw.choices.forEach((choice, index) => {
        const parsed = parseChoice(choice, `${path}.choices[${index}]`, warnings);
        if (parsed) {
          choices.push(parsed);
        }
      });
    }
  }
  const node: DialogueNodeDef = { text };
  if (speaker !== undefined) {
    node.speaker = speaker;
  }
  if (portrait !== undefined) {
    node.portrait = portrait;
  }
  if (condition) {
    node.condition = condition;
  }
  if (effects && effects.length > 0) {
    node.effects = effects;
  }
  if (choices.length > 0) {
    node.choices = choices;
  }
  if (typeof raw.next === 'string') {
    node.next = raw.next;
  }
  if (typeof raw.fallback === 'string') {
    node.fallback = raw.fallback;
  }
  if (Array.isArray(raw.tags)) {
    const tags = raw.tags.filter((tag): tag is string => typeof tag === 'string');
    if (tags.length > 0) {
      node.tags = tags;
    }
  }
  if (typeof raw.note === 'string' && raw.note) {
    node.note = raw.note;
  }
  return node;
}

/** 解析 dialogues.json；顶层结构无效时返回 undefined 供调用方回退 */
export function parseDialoguesData(
  raw: unknown,
): ParsedResult<Record<string, DialogueDef>> {
  if (!isRecord(raw)) {
    return { warnings: ['顶层必须是以对话 ID 为键的对象'] };
  }
  const warnings: string[] = [];
  const dialogues: Record<string, DialogueDef> = {};
  for (const [rawKey, rawDialogue] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key) {
      warnings.push('存在空对话 ID 键，已忽略');
      continue;
    }
    if (!isRecord(rawDialogue)) {
      warnings.push(`对话 ${key} 格式无效，已忽略`);
      continue;
    }
    const nodes: Record<string, DialogueNodeDef> = {};
    if (rawDialogue.nodes === undefined || rawDialogue.nodes === null) {
      warnings.push(`对话 ${key} 缺少 nodes 对象`);
    } else if (!isRecord(rawDialogue.nodes)) {
      warnings.push(`对话 ${key} 的 nodes 不是对象`);
    } else {
      for (const [rawNodeKey, rawNode] of Object.entries(rawDialogue.nodes)) {
        const nodeId = rawNodeKey.trim();
        if (!nodeId) {
          warnings.push(`对话 ${key} 存在空节点 ID，已忽略`);
          continue;
        }
        if (!isRecord(rawNode)) {
          warnings.push(`对话 ${key} 节点 ${nodeId} 格式无效，已忽略`);
          continue;
        }
        setOwnEntry(
          nodes,
          nodeId,
          parseDialogueNode(
            rawNode,
            `dialogues.${key}.nodes.${nodeId}`,
            warnings,
          ),
        );
      }
    }
    const nodeIds = Object.keys(nodes);
    const id = trimmedString(rawDialogue.id) || key;
    const entry =
      trimmedString(rawDialogue.entry) || nodeIds[0] || '';
    const speaker =
      typeof rawDialogue.speaker === 'string' ? rawDialogue.speaker : undefined;
    const dialogue: DialogueDef = {
      id,
      entry,
      nodes,
      ...(speaker !== undefined ? { speaker } : {}),
    };
    setOwnEntry(dialogues, key, dialogue);
  }
  return { value: dialogues, warnings };
}

/** 解析 maps.json 元数据数组 */
export function parseMapsData(raw: unknown): ParsedResult<MapMeta[]> {
  if (!Array.isArray(raw)) {
    return { warnings: ['顶层必须是地图元数据数组'] };
  }
  const warnings: string[] = [];
  const maps: MapMeta[] = [];
  const seen = new Set<string>();
  raw.forEach((item, index) => {
    if (!isRecord(item)) {
      warnings.push(`第 ${index + 1} 项不是对象，已忽略`);
      return;
    }
    const id = trimmedString(item.id);
    if (!id) {
      warnings.push(`第 ${index + 1} 项缺少地图 id，已忽略`);
      return;
    }
    if (seen.has(id)) {
      warnings.push(`地图 id 重复：${id}，已忽略后者`);
      return;
    }
    seen.add(id);
    const name = trimmedString(item.name) || id;
    const encounters: MapMeta['encounters'] = [];
    if (Array.isArray(item.encounters)) {
      item.encounters.forEach((entry, encounterIndex) => {
        if (!isRecord(entry)) {
          warnings.push(`maps.${id}.encounters[${encounterIndex}] 格式无效，已忽略`);
          return;
        }
        const encounterId = trimmedString(entry.encounterId);
        if (!encounterId) {
          warnings.push(`maps.${id}.encounters[${encounterIndex}] 缺少 encounterId，已忽略`);
          return;
        }
        const weight = finiteNumber(entry.weight) ?? 1;
        encounters.push({ encounterId, weight });
      });
    }
    maps.push({
      id,
      name,
      width: finiteNumber(item.width) ?? 0,
      height: finiteNumber(item.height) ?? 0,
      safe: item.safe === true,
      encounterRate: finiteNumber(item.encounterRate) ?? 0,
      encounters,
    });
  });
  return { value: maps, warnings };
}

function parseAchievementCondition(
  raw: unknown,
  path: string,
  warnings: string[],
  depth = 0,
): AchievementCondition | undefined {
  if (depth > 24) {
    warnings.push(`${path} 条件嵌套过深，已忽略`);
    return undefined;
  }
  if (!isRecord(raw)) {
    warnings.push(`${path} 条件格式无效，已忽略`);
    return undefined;
  }
  const type = trimmedString(raw.type);
  switch (type) {
    case 'flag': {
      const flag = trimmedString(raw.flag);
      if (!flag) {
        warnings.push(`${path} 缺少 flag，已忽略`);
        return undefined;
      }
      return {
        type: 'flag',
        flag,
        ...(typeof raw.value === 'boolean' ? { value: raw.value } : {}),
      };
    }
    case 'kill': {
      const enemyId = trimmedString(raw.enemyId);
      if (!enemyId) {
        warnings.push(`${path} 缺少 enemyId，已忽略`);
        return undefined;
      }
      return { type: 'kill', enemyId, count: finiteNumber(raw.count) ?? 0 };
    }
    case 'item': {
      const itemId = trimmedString(raw.itemId);
      if (!itemId) {
        warnings.push(`${path} 缺少 itemId，已忽略`);
        return undefined;
      }
      return { type: 'item', itemId, count: finiteNumber(raw.count) ?? 0 };
    }
    case 'quest': {
      const questId = trimmedString(raw.questId);
      if (!questId) {
        warnings.push(`${path} 缺少 questId，已忽略`);
        return undefined;
      }
      return {
        type: 'quest',
        questId,
        ...(raw.status === 'active' || raw.status === 'completed'
          ? { status: raw.status }
          : {}),
      };
    }
    case 'all':
    case 'any': {
      const conditions: AchievementCondition[] = [];
      if (!Array.isArray(raw.conditions)) {
        warnings.push(`${path}.conditions 不是数组，已忽略`);
      } else {
        raw.conditions.forEach((child, index) => {
          const parsed = parseAchievementCondition(
            child,
            `${path}.conditions[${index}]`,
            warnings,
            depth + 1,
          );
          if (parsed) {
            conditions.push(parsed);
          }
        });
      }
      return { type, conditions };
    }
    case 'custom': {
      const key = trimmedString(raw.key);
      if (!key) {
        warnings.push(`${path} 缺少 key，已忽略`);
        return undefined;
      }
      return { type: 'custom', key };
    }
    default:
      warnings.push(`${path} 条件类型未知：${type || '缺失'}，已忽略`);
      return undefined;
  }
}

/** 解析 achievements.json 数组 */
export function parseAchievementsData(raw: unknown): ParsedResult<AchievementDef[]> {
  if (!Array.isArray(raw)) {
    return { warnings: ['顶层必须是成就数组'] };
  }
  const warnings: string[] = [];
  const achievements: AchievementDef[] = [];
  const seen = new Set<string>();
  raw.forEach((item, index) => {
    if (!isRecord(item)) {
      warnings.push(`第 ${index + 1} 项不是对象，已忽略`);
      return;
    }
    const id = trimmedString(item.id);
    if (!id) {
      warnings.push(`第 ${index + 1} 项缺少成就 id，已忽略`);
      return;
    }
    if (seen.has(id)) {
      warnings.push(`成就 id 重复：${id}，已忽略后者`);
      return;
    }
    seen.add(id);
    const condition =
      parseAchievementCondition(
        item.condition,
        `achievements.${id}.condition`,
        warnings,
      ) ?? { type: 'custom', key: 'invalid_condition' };
    const points = finiteNumber(item.points);
    const icon = trimmedString(item.icon);
    const category = trimmedString(item.category);
    achievements.push({
      id,
      title: trimmedString(item.title) || id,
      description: typeof item.description === 'string' ? item.description : '',
      ...(item.hidden === true ? { hidden: true } : {}),
      ...(points !== undefined ? { points } : {}),
      ...(icon ? { icon } : {}),
      ...(category ? { category } : {}),
      condition,
    });
  });
  return { value: achievements, warnings };
}

function parseQuestRequirement(
  raw: unknown,
  path: string,
  warnings: string[],
): QuestRequirement | undefined {
  if (!isRecord(raw)) {
    warnings.push(`${path} 格式无效，已忽略`);
    return undefined;
  }
  const label = typeof raw.label === 'string' ? raw.label : '';
  switch (raw.type) {
    case 'flag': {
      const flag = trimmedString(raw.flag);
      if (!flag) {
        warnings.push(`${path} 缺少 flag，已忽略`);
        return undefined;
      }
      return { type: 'flag', flag, label };
    }
    case 'item': {
      const itemId = trimmedString(raw.itemId);
      if (!itemId) {
        warnings.push(`${path} 缺少 itemId，已忽略`);
        return undefined;
      }
      return { type: 'item', itemId, count: finiteNumber(raw.count) ?? 1, label };
    }
    case 'kill': {
      const enemyId = trimmedString(raw.enemyId);
      if (!enemyId) {
        warnings.push(`${path} 缺少 enemyId，已忽略`);
        return undefined;
      }
      return { type: 'kill', enemyId, count: finiteNumber(raw.count) ?? 1, label };
    }
    default:
      warnings.push(`${path} 条件类型未知，已忽略`);
      return undefined;
  }
}

function parseQuestRewards(
  raw: unknown,
  path: string,
  warnings: string[],
): QuestRewardDef | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (!isRecord(raw)) {
    warnings.push(`${path} 格式无效，已忽略`);
    return undefined;
  }
  const rewards: QuestRewardDef = {};
  const gold = finiteNumber(raw.gold);
  const exp = finiteNumber(raw.exp);
  if (gold !== undefined) {
    rewards.gold = gold;
  }
  if (exp !== undefined) {
    rewards.exp = exp;
  }
  if (Array.isArray(raw.items)) {
    const items: { itemId: string; count: number }[] = [];
    raw.items.forEach((item, index) => {
      if (!isRecord(item)) {
        warnings.push(`${path}.items[${index}] 格式无效，已忽略`);
        return;
      }
      const itemId = trimmedString(item.itemId);
      if (!itemId) {
        warnings.push(`${path}.items[${index}] 缺少 itemId，已忽略`);
        return;
      }
      items.push({ itemId, count: finiteNumber(item.count) ?? 1 });
    });
    if (items.length > 0) {
      rewards.items = items;
    }
  }
  return rewards;
}

/** 解析 quests.json（以任务 ID 为键的对象） */
export function parseQuestsData(
  raw: unknown,
): ParsedResult<Record<string, QuestDef>> {
  if (!isRecord(raw)) {
    return { warnings: ['顶层必须是以任务 ID 为键的对象'] };
  }
  const warnings: string[] = [];
  const quests: Record<string, QuestDef> = {};
  for (const [rawKey, item] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key) {
      warnings.push('存在空任务 ID 键，已忽略');
      continue;
    }
    if (!isRecord(item)) {
      warnings.push(`任务 ${key} 格式无效，已忽略`);
      continue;
    }
    const stages: QuestDef['stages'] = [];
    if (!Array.isArray(item.stages)) {
      warnings.push(`任务 ${key} 的 stages 不是数组`);
    } else {
      item.stages.forEach((stage, index) => {
        if (!isRecord(stage)) {
          warnings.push(`quests.${key}.stages[${index}] 格式无效，已忽略`);
          return;
        }
        const objective = typeof stage.objective === 'string' ? stage.objective : '';
        const requirement =
          stage.requirement === undefined || stage.requirement === null
            ? undefined
            : parseQuestRequirement(
                stage.requirement,
                `quests.${key}.stages[${index}].requirement`,
                warnings,
              );
        stages.push({
          objective,
          ...(requirement ? { requirement } : {}),
        });
      });
    }
    const rewards = parseQuestRewards(
      item.rewards,
      `quests.${key}.rewards`,
      warnings,
    );
    const id = trimmedString(item.id) || key;
    const quest: QuestDef = {
      id,
      title: trimmedString(item.title) || id,
      summary: typeof item.summary === 'string' ? item.summary : '',
      kind: item.kind === 'main' ? 'main' : 'side',
      stages,
      ...(rewards && Object.keys(rewards).length > 0 ? { rewards } : {}),
    };
    setOwnEntry(quests, key, quest);
  }
  return { value: quests, warnings };
}

/** 用最新磁盘解析结果覆盖内存内容包对应部分 */
export function createEffectiveContent(
  base: RpgContentPack,
  parts: ParsedContentParts,
): RpgContentPack {
  let maps: Record<string, MapMeta> | undefined;
  if (parts.maps !== undefined) {
    maps = {};
    for (const map of parts.maps) {
      setOwnEntry(maps, map.id, map);
    }
  }
  return {
    ...base,
    ...(parts.dialogues !== undefined ? { dialogues: parts.dialogues } : {}),
    ...(maps !== undefined ? { maps } : {}),
    ...(parts.achievements !== undefined
      ? { achievements: parts.achievements }
      : {}),
    ...(parts.quests !== undefined ? { quests: parts.quests } : {}),
  };
}
