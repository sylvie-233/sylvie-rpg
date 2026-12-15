import type { AchievementCondition, CutsceneDef } from '@sylvie/types';

import {
  achievementHref,
  cutsceneHref,
  dialogueHref,
  enemyHref,
  mapHref,
  mapObjectHref,
  questHref,
  recipeHref,
  shopHref,
} from './editor-links';

export type ProvenanceKind =
  | 'dialogue'
  | 'cutscene'
  | 'quest'
  | 'map'
  | 'shop'
  | 'recipe'
  | 'encounter'
  | 'puzzle'
  | 'companion'
  | 'initial'
  | 'achievement'
  | 'enemy'
  | 'item'
  | 'other';

export const PROVENANCE_KIND_LABELS: Record<ProvenanceKind, string> = {
  dialogue: '对话',
  cutscene: '演出',
  quest: '任务',
  map: '地图',
  shop: '商店',
  recipe: '配方',
  encounter: '遭遇',
  puzzle: '机关',
  companion: '伙伴',
  initial: '初始',
  achievement: '成就',
  enemy: '敌人',
  item: '物品',
  other: '其他',
};

export type ProvenanceRole = 'producer' | 'consumer';

export interface ProvenanceLocation {
  dialogueId?: string;
  nodeId?: string;
  choiceIndex?: number;
  cutsceneId?: string;
  stepIndex?: number;
  mapId?: string;
  objectName?: string;
  questId?: string;
  achievementId?: string;
  itemId?: string;
  enemyId?: string;
  encounterId?: string;
  puzzleId?: string;
  companionId?: string;
  recipeId?: string;
  shopId?: string;
  flag?: string;
}

export interface ProvenanceSource {
  kind: ProvenanceKind;
  /** 生产者/写入位置与消费者/需求位置；非旗帜/物品/任务来源可缺省 */
  role?: ProvenanceRole;
  /** 面向使用者的可读来源标题 */
  label: string;
  /** 具体动作或条件说明 */
  detail?: string;
  /** 可跳转到对应编辑器的外链 */
  href?: string;
  location?: ProvenanceLocation;
}

export interface MapObjectSource {
  mapId: string;
  mapName?: string;
  objectName: string;
  type: string;
  properties: Record<string, unknown>;
}

export interface AchievementProvenanceInput {
  dialogues?: unknown;
  quests?: unknown;
  achievements?: readonly unknown[] | null;
  enemies?: unknown;
  items?: unknown;
  skills?: unknown;
  shops?: unknown;
  recipes?: unknown;
  encounters?: unknown;
  puzzles?: unknown;
  companions?: unknown;
  cutscenes?: unknown;
  maps?: unknown;
  mapObjects?: readonly MapObjectSource[] | null;
  initial?: unknown;
  mainQuestId?: string | null;
}

export interface AchievementProvenance {
  flagSources: Map<string, ProvenanceSource[]>;
  itemSources: Map<string, ProvenanceSource[]>;
  enemySources: Map<string, ProvenanceSource[]>;
  questSources: Map<string, ProvenanceSource[]>;
  cutscenesByAchievement: Map<string, CutsceneDef[]>;
}

/** 可安全穿过 Next.js 服务端 → 客户端边界的来源索引（Map 转为普通对象） */
export interface AchievementProvenanceData {
  flagSources: Record<string, ProvenanceSource[]>;
  itemSources: Record<string, ProvenanceSource[]>;
  enemySources: Record<string, ProvenanceSource[]>;
  questSources: Record<string, ProvenanceSource[]>;
  cutscenesByAchievement: Record<string, CutsceneDef[]>;
}

interface ProvenanceBuilder {
  flagSources: Map<string, ProvenanceSource[]>;
  itemSources: Map<string, ProvenanceSource[]>;
  enemySources: Map<string, ProvenanceSource[]>;
  questSources: Map<string, ProvenanceSource[]>;
  cutscenesByAchievement: Map<string, CutsceneDef[]>;
  itemNames: Map<string, string>;
  enemyNames: Map<string, string>;
  questNames: Map<string, string>;
  encounterEnemies: Map<string, string[]>;
}

interface MapEntry {
  id: string;
  name: string;
  encounterIds: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readCount(value: unknown, fallback = 1): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : fallback;
}

function readRequirementCount(value: unknown, fallback = 1): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(1, Math.floor(value))
    : fallback;
}

function entriesOf(value: unknown): Array<[string, Record<string, unknown>]> {
  if (!isRecord(value)) {
    return [];
  }
  const entries: Array<[string, Record<string, unknown>]> = [];
  for (const [key, entry] of Object.entries(value)) {
    if (isRecord(entry)) {
      entries.push([key, entry]);
    }
  }
  return entries;
}

function buildNameMap(
  value: unknown,
  nameKeys: readonly string[],
): Map<string, string> {
  const names = new Map<string, string>();
  for (const [key, record] of entriesOf(value)) {
    const id = readString(record.id) || key;
    if (!id) {
      continue;
    }
    let name = '';
    for (const nameKey of nameKeys) {
      const candidate = readString(record[nameKey]);
      if (candidate) {
        name = candidate;
        break;
      }
    }
    names.set(id, name || id);
  }
  return names;
}

function displayName(id: string, names: ReadonlyMap<string, string>): string {
  const name = names.get(id);
  return name && name !== id ? `${name}（${id}）` : id;
}

function sourceKey(source: ProvenanceSource): string {
  const location = source.location;
  return [
    source.kind,
    source.role ?? '',
    source.label,
    source.detail ?? '',
    source.href ?? '',
    location?.dialogueId ?? '',
    location?.nodeId ?? '',
    location?.choiceIndex ?? '',
    location?.cutsceneId ?? '',
    location?.stepIndex ?? '',
    location?.mapId ?? '',
    location?.objectName ?? '',
    location?.questId ?? '',
    location?.achievementId ?? '',
    location?.itemId ?? '',
    location?.enemyId ?? '',
    location?.encounterId ?? '',
    location?.flag ?? '',
  ].join('|');
}

function addSource(
  index: Map<string, ProvenanceSource[]>,
  targetId: string,
  source: ProvenanceSource,
): void {
  if (!targetId) {
    return;
  }
  const list = index.get(targetId) ?? [];
  const key = sourceKey(source);
  if (list.some((existing) => sourceKey(existing) === key)) {
    return;
  }
  list.push(source);
  index.set(targetId, list);
}

function addCutscene(
  index: Map<string, CutsceneDef[]>,
  achievementId: string,
  cutscene: CutsceneDef,
): void {
  if (!achievementId) {
    return;
  }
  const list = index.get(achievementId) ?? [];
  if (list.some((existing) => existing.id === cutscene.id)) {
    return;
  }
  list.push(cutscene);
  index.set(achievementId, list);
}

function sortSources(list: ProvenanceSource[]): ProvenanceSource[] {
  return [...list].sort((left, right) => {
    const leftKey = `${left.role ?? ''}|${left.kind}|${left.label}|${left.detail ?? ''}|${left.href ?? ''}`;
    const rightKey = `${right.role ?? ''}|${right.kind}|${right.label}|${right.detail ?? ''}|${right.href ?? ''}`;
    return leftKey.localeCompare(rightKey);
  });
}

function finalizeSources(
  index: Map<string, ProvenanceSource[]>,
): Map<string, ProvenanceSource[]> {
  const result = new Map<string, ProvenanceSource[]>();
  for (const key of [...index.keys()].sort()) {
    const list = index.get(key);
    if (list && list.length > 0) {
      result.set(key, sortSources(list));
    }
  }
  return result;
}

function finalizeCutscenes(
  index: Map<string, CutsceneDef[]>,
): Map<string, CutsceneDef[]> {
  const result = new Map<string, CutsceneDef[]>();
  for (const key of [...index.keys()].sort()) {
    const list = index.get(key);
    if (!list || list.length === 0) {
      continue;
    }
    const seen = new Set<string>();
    const sorted = [...list]
      .sort((left, right) => left.id.localeCompare(right.id))
      .filter((cutscene) => {
        if (seen.has(cutscene.id)) {
          return false;
        }
        seen.add(cutscene.id);
        return true;
      });
    result.set(key, sorted);
  }
  return result;
}

function toCutsceneDef(id: string, record: Record<string, unknown>): CutsceneDef {
  const title = readString(record.title);
  const description = readString(record.description);
  const steps = Array.isArray(record.steps)
    ? (record.steps as unknown as CutsceneDef['steps'])
    : [];
  const triggers = Array.isArray(record.triggers)
    ? (record.triggers as unknown as NonNullable<CutsceneDef['triggers']>)
    : undefined;
  return {
    id,
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(triggers ? { triggers } : {}),
    steps,
  };
}

interface EffectContext {
  kind: 'dialogue' | 'cutscene' | 'encounter';
  label: string;
  href?: string;
  location: ProvenanceLocation;
  detailPrefix?: string;
}

function collectEffects(
  builder: ProvenanceBuilder,
  effects: unknown,
  context: EffectContext,
): void {
  if (!Array.isArray(effects)) {
    return;
  }
  const prefix = context.detailPrefix ?? '';
  for (const raw of effects) {
    if (!isRecord(raw)) {
      continue;
    }
    switch (raw.type) {
      case 'setFlag': {
        const flag = readString(raw.flag);
        if (!flag) {
          break;
        }
        const valueText = raw.value === false ? '（设为未设置）' : '';
        addSource(builder.flagSources, flag, {
          kind: context.kind,
          role: 'producer',
          label: context.label,
          detail: `${prefix}设置旗帜 ${flag}${valueText}`,
          ...(context.href ? { href: context.href } : {}),
          location: { ...context.location, flag },
        });
        break;
      }
      case 'giveItem': {
        const itemId = readString(raw.itemId);
        if (!itemId) {
          break;
        }
        const count = readCount(raw.count);
        addSource(builder.itemSources, itemId, {
          kind: context.kind,
          role: 'producer',
          label: context.label,
          detail: `${prefix}获得物品 ${displayName(itemId, builder.itemNames)} ×${count}`,
          ...(context.href ? { href: context.href } : {}),
          location: { ...context.location, itemId },
        });
        break;
      }
      case 'startQuest':
      case 'advanceQuest':
      case 'completeQuest': {
        const questId = readString(raw.questId);
        if (!questId) {
          break;
        }
        const action =
          raw.type === 'startQuest'
            ? '开始任务'
            : raw.type === 'advanceQuest'
              ? '推进任务'
              : '完成任务';
        addSource(builder.questSources, questId, {
          kind: context.kind,
          role: 'producer',
          label: context.label,
          detail: `${prefix}${action} ${displayName(questId, builder.questNames)}`,
          ...(context.href ? { href: context.href } : {}),
          location: { ...context.location, questId },
        });
        break;
      }
      case 'startBattle': {
        const encounterId = readString(raw.encounterId);
        if (!encounterId) {
          break;
        }
        const enemies = builder.encounterEnemies.get(encounterId) ?? [];
        for (const enemyId of enemies) {
          addSource(builder.enemySources, enemyId, {
            kind: context.kind,
            role: 'producer',
            label: context.label,
            detail: `${prefix}触发战斗 ${encounterId}`,
            ...(context.href ? { href: context.href } : {}),
            location: { ...context.location, enemyId, encounterId },
          });
        }
        break;
      }
      default:
        break;
    }
  }
}

interface DialogueConditionContext {
  dialogueId: string;
  nodeId: string;
  label: string;
  scope: string;
  href: string;
  location: ProvenanceLocation;
}

function collectDialogueCondition(
  builder: ProvenanceBuilder,
  condition: unknown,
  context: DialogueConditionContext,
): void {
  if (!isRecord(condition)) {
    return;
  }
  if (Array.isArray(condition.anyOf)) {
    for (const child of condition.anyOf) {
      collectDialogueCondition(builder, child, context);
    }
  }
  const flagFields = [
    { key: 'flag', requirement: '已设置' },
    { key: 'notFlag', requirement: '未设置' },
  ] as const;
  for (const { key, requirement } of flagFields) {
    const flag = readString(condition[key]);
    if (!flag) {
      continue;
    }
    addSource(builder.flagSources, flag, {
      kind: 'dialogue',
      role: 'consumer',
      label: context.label,
      detail: `${context.scope}：要求旗帜 ${flag} ${requirement}`,
      href: context.href,
      location: { ...context.location, flag },
    });
  }
  const itemId = readString(condition.itemId);
  if (itemId) {
    const minItem = readRequirementCount(condition.minItem);
    addSource(builder.itemSources, itemId, {
      kind: 'dialogue',
      role: 'consumer',
      label: context.label,
      detail: `${context.scope}：需要物品 ${displayName(itemId, builder.itemNames)} ×${minItem}`,
      href: context.href,
      location: { ...context.location, itemId },
    });
  }
  const killEnemyId = readString(condition.killEnemyId);
  if (killEnemyId) {
    const minKills = readRequirementCount(condition.minKills);
    addSource(builder.enemySources, killEnemyId, {
      kind: 'dialogue',
      role: 'consumer',
      label: context.label,
      detail: `${context.scope}：需要击杀 ${displayName(killEnemyId, builder.enemyNames)} ×${minKills}`,
      href: context.href,
      location: { ...context.location, enemyId: killEnemyId },
    });
  }
  const questId = readString(condition.questId);
  if (questId) {
    const parts: string[] = [];
    if (condition.questStatus === 'active') {
      parts.push('进行中');
    } else if (condition.questStatus === 'completed') {
      parts.push('已完成');
    } else {
      parts.push('任意状态');
    }
    if (
      typeof condition.questStage === 'number' &&
      Number.isFinite(condition.questStage)
    ) {
      parts.push(`阶段 ${condition.questStage + 1}`);
    }
    addSource(builder.questSources, questId, {
      kind: 'dialogue',
      role: 'consumer',
      label: context.label,
      detail: `${context.scope}：要求任务 ${displayName(questId, builder.questNames)} ${parts.join(' · ')}`,
      href: context.href,
      location: { ...context.location, questId },
    });
  }
}

interface AchievementConditionContext {
  label: string;
  achievementId: string;
  href?: string;
}

function collectAchievementCondition(
  builder: ProvenanceBuilder,
  condition: unknown,
  context: AchievementConditionContext,
): void {
  if (!isRecord(condition)) {
    return;
  }
  if (condition.type === 'all' || condition.type === 'any') {
    if (Array.isArray(condition.conditions)) {
      for (const child of condition.conditions) {
        collectAchievementCondition(builder, child, context);
      }
    }
    return;
  }
  const locationBase: ProvenanceLocation = context.achievementId
    ? { achievementId: context.achievementId }
    : {};
  if (condition.type === 'flag') {
    const flag = readString(condition.flag);
    if (!flag) {
      return;
    }
    const requirement = condition.value === false ? '未设置' : '已设置';
    addSource(builder.flagSources, flag, {
      kind: 'achievement',
      role: 'consumer',
      label: context.label,
      detail: `成就条件：需要旗帜 ${flag} ${requirement}`,
      ...(context.href ? { href: context.href } : {}),
      location: { ...locationBase, flag },
    });
    return;
  }
  if (condition.type === 'quest') {
    const questId = readString(condition.questId);
    if (!questId) {
      return;
    }
    const status =
      condition.status === 'active'
        ? '进行中'
        : condition.status === 'completed'
          ? '已完成'
          : '任意状态';
    addSource(builder.questSources, questId, {
      kind: 'achievement',
      role: 'consumer',
      label: context.label,
      detail: `成就条件：任务 ${displayName(questId, builder.questNames)} ${status}`,
      ...(context.href ? { href: context.href } : {}),
      location: { ...locationBase, questId },
    });
    return;
  }
  if (condition.type === 'item') {
    const itemId = readString(condition.itemId);
    if (!itemId) {
      return;
    }
    const count = readRequirementCount(condition.count);
    addSource(builder.itemSources, itemId, {
      kind: 'achievement',
      role: 'consumer',
      label: context.label,
      detail: `成就条件：需要持有物品 ${displayName(itemId, builder.itemNames)} ×${count}`,
      ...(context.href ? { href: context.href } : {}),
      location: { ...locationBase, itemId },
    });
    return;
  }
  if (condition.type === 'kill') {
    const enemyId = readString(condition.enemyId);
    if (!enemyId) {
      return;
    }
    const count = readRequirementCount(condition.count);
    addSource(builder.enemySources, enemyId, {
      kind: 'achievement',
      role: 'consumer',
      label: context.label,
      detail: `成就条件：需要击杀 ${displayName(enemyId, builder.enemyNames)} ×${count}`,
      ...(context.href ? { href: context.href } : {}),
      location: { ...locationBase, enemyId },
    });
  }
}

function readMapEntries(
  value: unknown,
  mapNames: Map<string, string>,
): MapEntry[] {
  const entries: MapEntry[] = [];
  const push = (fallbackId: string, rawRecord: unknown): void => {
    if (!isRecord(rawRecord)) {
      return;
    }
    const id = readString(rawRecord.id) || fallbackId;
    if (!id) {
      return;
    }
    const name = readString(rawRecord.name) || mapNames.get(id) || id;
    mapNames.set(id, name);
    const encounterIds: string[] = [];
    if (Array.isArray(rawRecord.encounters)) {
      for (const rawEncounter of rawRecord.encounters) {
        if (!isRecord(rawEncounter)) {
          continue;
        }
        const encounterId = readString(rawEncounter.encounterId);
        if (encounterId && !encounterIds.includes(encounterId)) {
          encounterIds.push(encounterId);
        }
      }
    }
    entries.push({ id, name, encounterIds });
  };
  if (Array.isArray(value)) {
    value.forEach((item, index) => push(`map_${index + 1}`, item));
  } else if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      push(key, item);
    }
  }
  return entries;
}

/** 从 Tiled 地图 JSON 提取对象属性，供来源分析（hideFlag/requiresFlag/宝箱 itemId）使用 */
export function extractMapObjectSources(
  raw: unknown,
  mapId: string,
  mapName?: string,
): MapObjectSource[] {
  if (!isRecord(raw) || !Array.isArray(raw.layers)) {
    return [];
  }
  const sources: MapObjectSource[] = [];
  for (const rawLayer of raw.layers) {
    if (
      !isRecord(rawLayer) ||
      rawLayer.type !== 'objectgroup' ||
      !Array.isArray(rawLayer.objects)
    ) {
      continue;
    }
    for (const rawObject of rawLayer.objects) {
      if (!isRecord(rawObject)) {
        continue;
      }
      const type = readString(rawObject.type);
      const name = readString(rawObject.name);
      if (!name && !type) {
        continue;
      }
      const properties: Record<string, unknown> = {};
      if (Array.isArray(rawObject.properties)) {
        for (const rawProp of rawObject.properties) {
          if (!isRecord(rawProp)) {
            continue;
          }
          const propName = readString(rawProp.name);
          if (propName) {
            properties[propName] = rawProp.value;
          }
        }
      } else if (isRecord(rawObject.properties)) {
        Object.assign(properties, rawObject.properties);
      }
      sources.push({
        mapId,
        ...(mapName ? { mapName } : {}),
        objectName: name || `${type || 'object'}_${sources.length + 1}`,
        type,
        properties,
      });
    }
  }
  return sources;
}

/**
 * 基于当前内容（JSON 与内容包静态数据）构建成就条件的来源/可达性索引。
 * 纯函数，不读写磁盘；服务端在每次请求时组装输入后调用。
 */
export function buildAchievementProvenance(
  input: AchievementProvenanceInput,
): AchievementProvenance {
  const itemNames = buildNameMap(input.items, ['name']);
  const enemyNames = buildNameMap(input.enemies, ['name']);
  const questNames = buildNameMap(input.quests, ['title', 'name']);
  const mapNames = new Map<string, string>();
  const mapEntries = readMapEntries(input.maps, mapNames);

  const builder: ProvenanceBuilder = {
    flagSources: new Map(),
    itemSources: new Map(),
    enemySources: new Map(),
    questSources: new Map(),
    cutscenesByAchievement: new Map(),
    itemNames,
    enemyNames,
    questNames,
    encounterEnemies: new Map(),
  };

  for (const [enemyKey, enemy] of entriesOf(input.enemies)) {
    const enemyId = readString(enemy.id) || enemyKey;
    if (!enemyId) {
      continue;
    }
    const drops = Array.isArray(enemy.drops) ? enemy.drops : [];
    for (const rawDrop of drops) {
      if (!isRecord(rawDrop)) {
        continue;
      }
      const itemId = readString(rawDrop.itemId);
      if (!itemId) {
        continue;
      }
      const chance =
        typeof rawDrop.chance === 'number' && Number.isFinite(rawDrop.chance)
          ? Math.round(rawDrop.chance * 100)
          : 0;
      addSource(builder.itemSources, itemId, {
        kind: 'enemy',
        role: 'producer',
        label: `敌人「${enemyNames.get(enemyId) ?? enemyId}」掉落`,
        detail: `掉落 ${displayName(itemId, builder.itemNames)} ${chance}%`,
        href: enemyHref(enemyId),
        location: { enemyId, itemId },
      });
    }
  }

  const encounterEntries = entriesOf(input.encounters).map(([key, record]) => {
    const id = readString(record.id) || key;
    const enemies = Array.isArray(record.enemies)
      ? [
          ...new Set(
            record.enemies
              .map((value) => readString(value))
              .filter((value) => value.length > 0),
          ),
        ]
      : [];
    if (id) {
      builder.encounterEnemies.set(id, enemies);
    }
    return { id, record, enemies };
  });

  for (const { id, record, enemies } of encounterEntries) {
    if (!id) {
      continue;
    }
    const label = `遭遇「${id}」`;
    const victoryLabel = `${label}胜利`;
    const victoryFlag = readString(record.victoryFlag);
    if (victoryFlag) {
      addSource(builder.flagSources, victoryFlag, {
        kind: 'encounter',
        role: 'producer',
        label: victoryLabel,
        detail: `胜利后设置旗帜 ${victoryFlag}`,
        location: { encounterId: id, flag: victoryFlag },
      });
    }
    collectEffects(builder, record.victoryEffects, {
      kind: 'encounter',
      label: victoryLabel,
      detailPrefix: '胜利后',
      location: { encounterId: id },
    });
    const boss = record.boss === true;
    for (const enemyId of enemies) {
      addSource(builder.enemySources, enemyId, {
        kind: 'encounter',
        role: 'producer',
        label,
        detail: boss ? 'BOSS 遭遇可能出现' : '遭遇可能出现',
        location: { encounterId: id, enemyId },
      });
    }
  }

  for (const [questKey, quest] of entriesOf(input.quests)) {
    const questId = readString(quest.id) || questKey;
    if (!questId) {
      continue;
    }
    const title = questNames.get(questId) ?? questId;
    const href = questHref(questId);
    const stages = Array.isArray(quest.stages) ? quest.stages : [];
    stages.forEach((rawStage, stageIndex) => {
      if (!isRecord(rawStage) || !isRecord(rawStage.requirement)) {
        return;
      }
      const requirement = rawStage.requirement;
      const stageLabel = `任务「${title}」阶段 ${stageIndex + 1}`;
      if (requirement.type === 'flag') {
        const flag = readString(requirement.flag);
        if (flag) {
          addSource(builder.flagSources, flag, {
            kind: 'quest',
            role: 'consumer',
            label: stageLabel,
            detail: `阶段目标：需要旗帜 ${flag} 已设置`,
            href,
            location: { questId, flag },
          });
        }
      } else if (requirement.type === 'item') {
        const itemId = readString(requirement.itemId);
        if (itemId) {
          const count = readRequirementCount(requirement.count);
          addSource(builder.itemSources, itemId, {
            kind: 'quest',
            role: 'consumer',
            label: stageLabel,
            detail: `阶段目标：需要物品 ${displayName(itemId, builder.itemNames)} ×${count}`,
            href,
            location: { questId, itemId },
          });
        }
      } else if (requirement.type === 'kill') {
        const enemyId = readString(requirement.enemyId);
        if (enemyId) {
          const count = readRequirementCount(requirement.count);
          addSource(builder.enemySources, enemyId, {
            kind: 'quest',
            role: 'consumer',
            label: stageLabel,
            detail: `阶段目标：需要击杀 ${displayName(enemyId, builder.enemyNames)} ×${count}`,
            href,
            location: { questId, enemyId },
          });
        }
      }
    });
    const rewards = isRecord(quest.rewards) ? quest.rewards : undefined;
    const rewardItems =
      rewards && Array.isArray(rewards.items) ? rewards.items : [];
    for (const rawItem of rewardItems) {
      if (!isRecord(rawItem)) {
        continue;
      }
      const itemId = readString(rawItem.itemId);
      if (!itemId) {
        continue;
      }
      const count = readCount(rawItem.count);
      addSource(builder.itemSources, itemId, {
        kind: 'quest',
        role: 'producer',
        label: `任务「${title}」奖励`,
        detail: `任务奖励 ${displayName(itemId, builder.itemNames)} ×${count}`,
        href,
        location: { questId, itemId },
      });
    }
  }

  for (const [dialogueKey, dialogue] of entriesOf(input.dialogues)) {
    const dialogueId = readString(dialogue.id) || dialogueKey;
    if (!dialogueId) {
      continue;
    }
    const nodes = isRecord(dialogue.nodes) ? entriesOf(dialogue.nodes) : [];
    for (const [nodeKey, node] of nodes) {
      const nodeId = nodeKey;
      const nodeLabel = `对话「${dialogueId}」节点 ${nodeId}`;
      const nodeHref = dialogueHref(dialogueId, nodeId);
      const nodeLocation: ProvenanceLocation = { dialogueId, nodeId };
      collectDialogueCondition(builder, node.condition, {
        dialogueId,
        nodeId,
        label: nodeLabel,
        scope: '节点条件',
        href: nodeHref,
        location: nodeLocation,
      });
      collectEffects(builder, node.effects, {
        kind: 'dialogue',
        label: nodeLabel,
        href: nodeHref,
        location: nodeLocation,
      });
      const choices = Array.isArray(node.choices) ? node.choices : [];
      choices.forEach((rawChoice, choiceIndex) => {
        if (!isRecord(rawChoice)) {
          return;
        }
        const choiceLabel = readString(rawChoice.label);
        const label = `${nodeLabel} · 选项「${choiceLabel || choiceIndex + 1}」`;
        const choiceLocation: ProvenanceLocation = {
          dialogueId,
          nodeId,
          choiceIndex,
        };
        collectDialogueCondition(builder, rawChoice.condition, {
          dialogueId,
          nodeId,
          label,
          scope: '选项条件',
          href: nodeHref,
          location: choiceLocation,
        });
        collectEffects(builder, rawChoice.effects, {
          kind: 'dialogue',
          label,
          href: nodeHref,
          location: choiceLocation,
        });
      });
    }
  }

  for (const [cutsceneKey, record] of entriesOf(input.cutscenes)) {
    const cutsceneId = readString(record.id) || cutsceneKey;
    if (!cutsceneId) {
      continue;
    }
    const title = readString(record.title) || cutsceneId;
    const baseLabel = `演出「${title}」`;
    const href = cutsceneHref(cutsceneId);
    const cutsceneDef = toCutsceneDef(cutsceneId, record);
    const triggers = Array.isArray(record.triggers) ? record.triggers : [];
    for (const rawTrigger of triggers) {
      if (!isRecord(rawTrigger)) {
        continue;
      }
      if (rawTrigger.type === 'flag') {
        const flag = readString(rawTrigger.flag);
        if (!flag) {
          continue;
        }
        const requirement = rawTrigger.value === false ? '未设置' : '已设置';
        addSource(builder.flagSources, flag, {
          kind: 'cutscene',
          role: 'consumer',
          label: `${baseLabel}触发器`,
          detail: `触发器：旗帜 ${flag} ${requirement}`,
          href,
          location: { cutsceneId, flag },
        });
      } else if (rawTrigger.type === 'achievement') {
        const achievementId = readString(rawTrigger.achievementId);
        if (achievementId) {
          addCutscene(builder.cutscenesByAchievement, achievementId, cutsceneDef);
        }
      }
    }
    const steps = Array.isArray(record.steps) ? record.steps : [];
    steps.forEach((rawStep, stepIndex) => {
      if (!isRecord(rawStep)) {
        return;
      }
      const stepLabel = readString(rawStep.label);
      const label = `${baseLabel}步骤 ${stepIndex + 1}${
        stepLabel ? `（${stepLabel}）` : ''
      }`;
      collectEffects(builder, rawStep.effects, {
        kind: 'cutscene',
        label,
        href,
        location: { cutsceneId, stepIndex },
      });
    });
  }

  const achievements = Array.isArray(input.achievements)
    ? input.achievements
    : [];
  for (const rawAchievement of achievements) {
    if (!isRecord(rawAchievement)) {
      continue;
    }
    const achievementId = readString(rawAchievement.id);
    const title = readString(rawAchievement.title) || achievementId || '未命名';
    collectAchievementCondition(builder, rawAchievement.condition, {
      label: `成就「${title}」`,
      achievementId,
      ...(achievementId ? { href: achievementHref(achievementId) } : {}),
    });
  }

  for (const [puzzleKey, puzzle] of entriesOf(input.puzzles)) {
    const puzzleId = readString(puzzle.id) || puzzleKey;
    if (!puzzleId) {
      continue;
    }
    const name = readString(puzzle.name) || puzzleId;
    const label = `机关「${name}」`;
    const solvedFlag = readString(puzzle.solvedFlag);
    if (solvedFlag) {
      addSource(builder.flagSources, solvedFlag, {
        kind: 'puzzle',
        role: 'producer',
        label: `${label}完成`,
        detail: `解谜后设置旗帜 ${solvedFlag}`,
        location: { puzzleId, flag: solvedFlag },
      });
    }
    const rewards = isRecord(puzzle.rewards) ? puzzle.rewards : undefined;
    const rewardItems =
      rewards && Array.isArray(rewards.items) ? rewards.items : [];
    for (const rawItem of rewardItems) {
      if (!isRecord(rawItem)) {
        continue;
      }
      const itemId = readString(rawItem.itemId);
      if (!itemId) {
        continue;
      }
      const count = readCount(rawItem.count);
      addSource(builder.itemSources, itemId, {
        kind: 'puzzle',
        role: 'producer',
        label: `${label}奖励`,
        detail: `解谜奖励 ${displayName(itemId, builder.itemNames)} ×${count}`,
        location: { puzzleId, itemId },
      });
    }
  }

  for (const [companionKey, companion] of entriesOf(input.companions)) {
    const companionId = readString(companion.id) || companionKey;
    if (!companionId) {
      continue;
    }
    const name = readString(companion.name) || companionId;
    const label = `伙伴「${name}」`;
    const unlockFlag = readString(companion.unlockFlag);
    if (unlockFlag) {
      addSource(builder.flagSources, unlockFlag, {
        kind: 'companion',
        role: 'consumer',
        label: `${label}解锁条件`,
        detail: `需要旗帜 ${unlockFlag} 已设置`,
        location: { companionId, flag: unlockFlag },
      });
    }
    const unlockItemId = readString(companion.unlockItemId);
    if (unlockItemId) {
      addSource(builder.itemSources, unlockItemId, {
        kind: 'companion',
        role: 'consumer',
        label: `${label}解锁条件`,
        detail: `解锁需要物品 ${displayName(unlockItemId, builder.itemNames)}`,
        location: { companionId, itemId: unlockItemId },
      });
    }
    const favoriteItemId = readString(companion.favoriteItemId);
    if (favoriteItemId) {
      addSource(builder.itemSources, favoriteItemId, {
        kind: 'companion',
        role: 'consumer',
        label: `${label}偏好物品`,
        detail: `喂食偏好 ${displayName(favoriteItemId, builder.itemNames)}`,
        location: { companionId, itemId: favoriteItemId },
      });
    }
    const unlockQuestId = readString(companion.unlockQuestId);
    if (unlockQuestId) {
      addSource(builder.questSources, unlockQuestId, {
        kind: 'companion',
        role: 'consumer',
        label: `${label}解锁条件`,
        detail: `需要完成任务 ${displayName(unlockQuestId, builder.questNames)}`,
        location: { companionId, questId: unlockQuestId },
      });
    }
  }

  for (const [shopKey, shop] of entriesOf(input.shops)) {
    const shopId = readString(shop.id) || shopKey;
    if (!shopId) {
      continue;
    }
    const name = readString(shop.name) || shopId;
    const label = `商店「${name}」`;
    const href = shopHref(shopId);
    const seenItems = new Set<string>();
    const addShopItem = (itemId: string, stock?: number): void => {
      if (!itemId || seenItems.has(itemId)) {
        return;
      }
      seenItems.add(itemId);
      const stockText =
        typeof stock === 'number' && Number.isFinite(stock)
          ? `（库存 ${Math.max(0, Math.floor(stock))}）`
          : '';
      addSource(builder.itemSources, itemId, {
        kind: 'shop',
        role: 'producer',
        label,
        detail: `可购买 ${displayName(itemId, builder.itemNames)}${stockText}`,
        href,
        location: { shopId, itemId },
      });
    };
    const items = Array.isArray(shop.items) ? shop.items : [];
    for (const rawItem of items) {
      if (!isRecord(rawItem)) {
        continue;
      }
      const itemId = readString(rawItem.itemId);
      const stock =
        typeof rawItem.stock === 'number' && Number.isFinite(rawItem.stock)
          ? rawItem.stock
          : undefined;
      addShopItem(itemId, stock);
    }
    if (Array.isArray(shop.itemIds)) {
      for (const rawItemId of shop.itemIds) {
        addShopItem(readString(rawItemId));
      }
    }
  }

  for (const [recipeKey, recipe] of entriesOf(input.recipes)) {
    const recipeId = readString(recipe.id) || recipeKey;
    if (!recipeId) {
      continue;
    }
    const name = readString(recipe.name) || recipeId;
    const label = `配方「${name}」`;
    const href = recipeHref(recipeId);
    const unlockFlag = readString(recipe.unlockFlag);
    if (unlockFlag) {
      addSource(builder.flagSources, unlockFlag, {
        kind: 'recipe',
        role: 'consumer',
        label: `${label}解锁条件`,
        detail: `需要旗帜 ${unlockFlag} 已设置`,
        href,
        location: { recipeId, flag: unlockFlag },
      });
    }
    const output = isRecord(recipe.output) ? recipe.output : undefined;
    const itemId = output ? readString(output.itemId) : '';
    if (output && itemId) {
      const count = readCount(output.count);
      addSource(builder.itemSources, itemId, {
        kind: 'recipe',
        role: 'producer',
        label: `${label}产物`,
        detail: `合成获得 ${displayName(itemId, builder.itemNames)} ×${count}`,
        href,
        location: { recipeId, itemId },
      });
    }
  }

  for (const mapEntry of mapEntries) {
    for (const encounterId of mapEntry.encounterIds) {
      const enemies = builder.encounterEnemies.get(encounterId) ?? [];
      for (const enemyId of enemies) {
        addSource(builder.enemySources, enemyId, {
          kind: 'map',
          role: 'producer',
          label: `地图「${mapEntry.name}」遭遇表`,
          detail: `遭遇表包含 ${encounterId}`,
          href: mapHref(mapEntry.id),
          location: { mapId: mapEntry.id, encounterId, enemyId },
        });
      }
    }
  }

  for (const object of input.mapObjects ?? []) {
    if (!isRecord(object)) {
      continue;
    }
    const mapId = readString(object.mapId);
    const objectName = readString(object.objectName);
    if (!mapId || !objectName) {
      continue;
    }
    const objectType = readString(object.type);
    const properties = isRecord(object.properties) ? object.properties : {};
    const mapName = mapNames.get(mapId) || readString(object.mapName) || mapId;
    const typeLabel =
      objectType === 'chest'
        ? '宝箱'
        : objectType === 'npc'
          ? 'NPC'
          : objectType === 'transition'
            ? '传送点'
            : '对象';
    const label = `地图「${mapName}」${typeLabel} ${objectName}`;
    const href = mapObjectHref(mapId, objectName);
    const hideFlag = readString(properties.hideFlag);
    if (hideFlag) {
      addSource(builder.flagSources, hideFlag, {
        kind: 'map',
        role: 'consumer',
        label,
        detail: `hideFlag：需要旗帜 ${hideFlag} 已设置`,
        href,
        location: { mapId, objectName, flag: hideFlag },
      });
    }
    const requiresFlag = readString(properties.requiresFlag);
    if (requiresFlag) {
      addSource(builder.flagSources, requiresFlag, {
        kind: 'map',
        role: 'consumer',
        label,
        detail: `requiresFlag：需要旗帜 ${requiresFlag} 已设置`,
        href,
        location: { mapId, objectName, flag: requiresFlag },
      });
    }
    if (objectType === 'chest') {
      const itemId = readString(properties.itemId);
      if (itemId) {
        const count = readCount(properties.count);
        addSource(builder.itemSources, itemId, {
          kind: 'map',
          role: 'producer',
          label,
          detail: `宝箱物品 ${displayName(itemId, builder.itemNames)} ×${count}`,
          href,
          location: { mapId, objectName, itemId },
        });
      }
    }
  }

  const initial = isRecord(input.initial) ? input.initial : undefined;
  if (initial) {
    if (isRecord(initial.flags)) {
      for (const [flagKey, rawValue] of Object.entries(initial.flags)) {
        const flag = readString(flagKey);
        if (!flag || rawValue === false) {
          continue;
        }
        addSource(builder.flagSources, flag, {
          kind: 'initial',
          role: 'producer',
          label: '初始状态 · flags',
          detail: `初始已设置旗帜 ${flag}`,
          location: { flag },
        });
      }
    }
    if (Array.isArray(initial.inventory)) {
      for (const rawEntry of initial.inventory) {
        if (!isRecord(rawEntry)) {
          continue;
        }
        const itemId = readString(rawEntry.itemId);
        if (!itemId) {
          continue;
        }
        const count = readCount(rawEntry.count);
        addSource(builder.itemSources, itemId, {
          kind: 'initial',
          role: 'producer',
          label: '初始背包',
          detail: `初始携带 ${displayName(itemId, builder.itemNames)} ×${count}`,
          location: { itemId },
        });
      }
    }
    if (Array.isArray(initial.quests)) {
      for (const rawQuestId of initial.quests) {
        const questId = readString(rawQuestId);
        if (!questId) {
          continue;
        }
        addSource(builder.questSources, questId, {
          kind: 'initial',
          role: 'producer',
          label: '初始任务 · initial.quests',
          detail: `初始已接取任务 ${displayName(questId, builder.questNames)}`,
          href: questHref(questId),
          location: { questId },
        });
      }
    }
  }
  const mainQuestId = readString(input.mainQuestId);
  if (mainQuestId) {
    addSource(builder.questSources, mainQuestId, {
      kind: 'initial',
      role: 'producer',
      label: '规则 · mainQuestId',
      detail: `主任务配置 ${displayName(mainQuestId, builder.questNames)}`,
      href: questHref(mainQuestId),
      location: { questId: mainQuestId },
    });
  }

  return {
    flagSources: finalizeSources(builder.flagSources),
    itemSources: finalizeSources(builder.itemSources),
    enemySources: finalizeSources(builder.enemySources),
    questSources: finalizeSources(builder.questSources),
    cutscenesByAchievement: finalizeCutscenes(builder.cutscenesByAchievement),
  };
}

function mapToRecord<T>(index: Map<string, T[]>): Record<string, T[]> {
  const record: Record<string, T[]> = {};
  for (const [key, value] of index) {
    record[key] = value;
  }
  return record;
}

/** 将来源索引转为可跨 RSC 边界传递的普通对象 */
export function serializeAchievementProvenance(
  provenance: AchievementProvenance,
): AchievementProvenanceData {
  return {
    flagSources: mapToRecord(provenance.flagSources),
    itemSources: mapToRecord(provenance.itemSources),
    enemySources: mapToRecord(provenance.enemySources),
    questSources: mapToRecord(provenance.questSources),
    cutscenesByAchievement: mapToRecord(provenance.cutscenesByAchievement),
  };
}

export function cutscenesForAchievement(
  provenance: Pick<AchievementProvenance, 'cutscenesByAchievement'> | Pick<AchievementProvenanceData, 'cutscenesByAchievement'>,
  achievementId: string,
): CutsceneDef[] {
  if (!achievementId) {
    return [];
  }
  const index = provenance.cutscenesByAchievement;
  if (index instanceof Map) {
    return [...(index.get(achievementId) ?? [])];
  }
  return [...(index[achievementId] ?? [])];
}

/* ------------------------------------------------------------------ */
/* 客户端条件来源分析                                                  */
/* ------------------------------------------------------------------ */

export interface ConditionProvenanceLeaf {
  /** 叶子在条件树中的路径（root / 0 / 0.1） */
  path: string;
  condition: AchievementCondition;
  kind: 'flag' | 'kill' | 'item' | 'quest' | 'custom' | 'unknown';
  targetId: string;
  status: 'ok' | 'missing' | 'dynamic' | 'empty';
  /** 生产者/获取/出现/启动来源 */
  sources: ProvenanceSource[];
  /** 消费/需求位置（旗帜、物品、任务引用） */
  consumers: ProvenanceSource[];
  warning?: string;
  note?: string;
  /** 任务是否在 quests.json / 内容包中定义；未提供 questIds 时为 undefined */
  definitionExists?: boolean;
}

export interface ConditionProvenanceAnalysis {
  leaves: ConditionProvenanceLeaf[];
  warnings: string[];
  missingCount: number;
  resolvedCount: number;
  dynamicCount: number;
}

export interface ConditionProvenanceOptions {
  questIds?: readonly string[] | ReadonlySet<string>;
}

type SourceCollection =
  | ReadonlyMap<string, readonly ProvenanceSource[]>
  | Record<string, readonly ProvenanceSource[] | undefined>;

export interface ProvenanceIndexLike {
  flagSources: SourceCollection;
  itemSources: SourceCollection;
  enemySources: SourceCollection;
  questSources: SourceCollection;
}

function lookupSources(
  collection: SourceCollection | undefined,
  key: string,
): ProvenanceSource[] {
  if (!collection || !key) {
    return [];
  }
  if (collection instanceof Map) {
    return [...(collection.get(key) ?? [])];
  }
  const value = (collection as Record<string, readonly ProvenanceSource[] | undefined>)[
    key
  ];
  return value ? [...value] : [];
}

function isSetLike(value: unknown): value is ReadonlySet<string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { has?: unknown }).has === 'function'
  );
}

function toQuestSet(
  questIds: ConditionProvenanceOptions['questIds'],
): ReadonlySet<string> | undefined {
  if (!questIds) {
    return undefined;
  }
  if (isSetLike(questIds)) {
    return questIds;
  }
  return new Set(questIds);
}

/** 递归展开条件树中的叶子条件；格式异常或空组会被安全跳过 */
export function collectConditionLeaves(
  condition: unknown,
  path = '',
  depth = 1,
): Array<{ path: string; condition: AchievementCondition }> {
  if (!isRecord(condition) || depth > 32) {
    return [];
  }
  if (
    (condition.type === 'all' || condition.type === 'any') &&
    Array.isArray(condition.conditions)
  ) {
    const leaves: Array<{ path: string; condition: AchievementCondition }> = [];
    condition.conditions.forEach((child, index) => {
      leaves.push(
        ...collectConditionLeaves(
          child,
          path ? `${path}.${index}` : String(index),
          depth + 1,
        ),
      );
    });
    return leaves;
  }
  return [
    {
      path: path || 'root',
      condition: condition as unknown as AchievementCondition,
    },
  ];
}

function analyzeLeaf(
  condition: AchievementCondition,
  path: string,
  provenance: ProvenanceIndexLike,
  questSet: ReadonlySet<string> | undefined,
): ConditionProvenanceLeaf {
  const base = { path, condition };
  switch (condition.type) {
    case 'flag': {
      const flag = readString(condition.flag);
      if (!flag) {
        return {
          ...base,
          kind: 'flag',
          targetId: '',
          status: 'empty',
          sources: [],
          consumers: [],
          note: '尚未填写旗帜名称',
        };
      }
      const all = lookupSources(provenance.flagSources, flag);
      const sources = all.filter((source) => source.role !== 'consumer');
      const consumers = all.filter((source) => source.role === 'consumer');
      if (sources.length === 0) {
        const unset = condition.value === false;
        return {
          ...base,
          kind: 'flag',
          targetId: flag,
          status: 'missing',
          sources,
          consumers,
          warning: unset
            ? `未找到写入旗帜「${flag}」的 setFlag 来源；若运行时也不写入，该「未设置」条件会直接成立（可能由运行时代码动态写入）`
            : `未找到写入旗帜「${flag}」的 setFlag 来源，可能由运行时代码动态写入`,
        };
      }
      return {
        ...base,
        kind: 'flag',
        targetId: flag,
        status: 'ok',
        sources,
        consumers,
      };
    }
    case 'kill': {
      const enemyId = readString(condition.enemyId);
      if (!enemyId) {
        return {
          ...base,
          kind: 'kill',
          targetId: '',
          status: 'empty',
          sources: [],
          consumers: [],
          note: '尚未选择敌人',
        };
      }
      const all = lookupSources(provenance.enemySources, enemyId);
      const sources = all.filter((source) => source.role !== 'consumer');
      const consumers = all.filter((source) => source.role === 'consumer');
      if (sources.length === 0) {
        return {
          ...base,
          kind: 'kill',
          targetId: enemyId,
          status: 'missing',
          sources,
          consumers,
          warning: `未找到敌人「${enemyId}」的出现遭遇，可能由运行时代码触发战斗`,
        };
      }
      return {
        ...base,
        kind: 'kill',
        targetId: enemyId,
        status: 'ok',
        sources,
        consumers,
      };
    }
    case 'item': {
      const itemId = readString(condition.itemId);
      if (!itemId) {
        return {
          ...base,
          kind: 'item',
          targetId: '',
          status: 'empty',
          sources: [],
          consumers: [],
          note: '尚未选择物品',
        };
      }
      const all = lookupSources(provenance.itemSources, itemId);
      const sources = all.filter((source) => source.role !== 'consumer');
      const consumers = all.filter((source) => source.role === 'consumer');
      if (sources.length === 0) {
        return {
          ...base,
          kind: 'item',
          targetId: itemId,
          status: 'missing',
          sources,
          consumers,
          warning: `未找到物品「${itemId}」的获取来源（商店 / 配方 / 掉落 / 对话 / 演出 / 宝箱 / 任务奖励 / 初始），可能由运行时代码发放`,
        };
      }
      return {
        ...base,
        kind: 'item',
        targetId: itemId,
        status: 'ok',
        sources,
        consumers,
      };
    }
    case 'quest': {
      const questId = readString(condition.questId);
      if (!questId) {
        return {
          ...base,
          kind: 'quest',
          targetId: '',
          status: 'empty',
          sources: [],
          consumers: [],
          note: '尚未选择任务',
        };
      }
      const all = lookupSources(provenance.questSources, questId);
      const sources = all.filter((source) => source.role !== 'consumer');
      const consumers = all.filter((source) => source.role === 'consumer');
      const definitionExists = questSet ? questSet.has(questId) : undefined;
      if (definitionExists === false) {
        return {
          ...base,
          kind: 'quest',
          targetId: questId,
          status: 'missing',
          sources,
          consumers,
          definitionExists,
          warning: `任务「${questId}」未在 quests.json 或内容包中定义`,
        };
      }
      if (sources.length === 0) {
        return {
          ...base,
          kind: 'quest',
          targetId: questId,
          status: 'missing',
          sources,
          consumers,
          definitionExists,
          warning: `未找到任务「${questId}」的启动或初始配置来源，可能由运行时代码启动`,
        };
      }
      return {
        ...base,
        kind: 'quest',
        targetId: questId,
        status: 'ok',
        sources,
        consumers,
        definitionExists,
      };
    }
    case 'custom': {
      const key = readString(condition.key);
      return {
        ...base,
        kind: 'custom',
        targetId: key,
        status: 'dynamic',
        sources: [],
        consumers: [],
        note: '自定义键由运行时逻辑写入，无法静态分析来源',
      };
    }
    default:
      return {
        ...base,
        kind: 'unknown',
        targetId: '',
        status: 'empty',
        sources: [],
        consumers: [],
        note: '未知条件类型，无法分析来源',
      };
  }
}

/** 递归分析当前条件树每个叶子的来源可达性；缺失来源仅提示，不阻止保存 */
export function analyzeConditionProvenance(
  condition: unknown,
  provenance: ProvenanceIndexLike,
  options: ConditionProvenanceOptions = {},
): ConditionProvenanceAnalysis {
  const questSet = toQuestSet(options.questIds);
  const leaves = collectConditionLeaves(condition).map(({ path, condition: leaf }) =>
    analyzeLeaf(leaf, path, provenance, questSet),
  );
  const warnings = leaves.flatMap((leaf) => (leaf.warning ? [leaf.warning] : []));
  return {
    leaves,
    warnings,
    missingCount: leaves.filter((leaf) => leaf.status === 'missing').length,
    resolvedCount: leaves.filter((leaf) => leaf.status === 'ok').length,
    dynamicCount: leaves.filter((leaf) => leaf.status === 'dynamic').length,
  };
}
