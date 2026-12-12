import type {
  AchievementCondition,
  DialogueCondition,
  DialogueDef,
  GameEffect,
  RpgContentPack,
} from '@sylvie/types';

export interface ReferenceOption {
  id: string;
  name: string;
  detail?: string;
}

export interface ContentReferenceIndex {
  items: ReferenceOption[];
  quests: ReferenceOption[];
  shops: ReferenceOption[];
  encounters: ReferenceOption[];
  enemies: ReferenceOption[];
  characters: ReferenceOption[];
  maps: ReferenceOption[];
  dialogues: ReferenceOption[];
  skills: ReferenceOption[];
  portraits: string[];
  speakers: string[];
  /** 内容包中可推导出的旗帜名，供编辑器自动补全 */
  flags: string[];
}

function options(
  values: Record<string, unknown>[],
  idOf: (value: Record<string, unknown>) => string,
  nameOf: (value: Record<string, unknown>) => string,
  detailOf?: (value: Record<string, unknown>) => string | undefined,
): ReferenceOption[] {
  return values
    .map((value) => {
      const id = idOf(value);
      return {
        id,
        name: nameOf(value) || id,
        ...(detailOf ? { detail: detailOf(value) } : {}),
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

function addConditionFlags(flags: Set<string>, condition: DialogueCondition | undefined): void {
  if (!condition) {
    return;
  }
  if (condition.flag) {
    flags.add(condition.flag);
  }
  if (condition.notFlag) {
    flags.add(condition.notFlag);
  }
}

function addEffectFlags(flags: Set<string>, effects: GameEffect[] | undefined): void {
  for (const effect of effects ?? []) {
    if (effect.type === 'setFlag') {
      flags.add(effect.flag);
    }
  }
}

function addAchievementFlags(flags: Set<string>, condition: AchievementCondition): void {
  switch (condition.type) {
    case 'flag':
      flags.add(condition.flag);
      break;
    case 'all':
    case 'any':
      for (const child of condition.conditions) {
        addAchievementFlags(flags, child);
      }
      break;
    default:
      break;
  }
}

function collectFlags(content: RpgContentPack): string[] {
  const flags = new Set<string>();
  for (const quest of Object.values(content.quests)) {
    for (const stage of quest.stages) {
      if (stage.requirement?.type === 'flag') {
        flags.add(stage.requirement.flag);
      }
    }
  }
  for (const dialogue of Object.values(content.dialogues)) {
    for (const node of Object.values(dialogue.nodes)) {
      addConditionFlags(flags, node.condition);
      addEffectFlags(flags, node.effects);
      for (const choice of node.choices ?? []) {
        addConditionFlags(flags, choice.condition);
        addEffectFlags(flags, choice.effects);
      }
    }
  }
  for (const achievement of content.achievements) {
    addAchievementFlags(flags, achievement.condition);
  }
  for (const encounter of Object.values(content.encounters)) {
    if (encounter.victoryFlag) {
      flags.add(encounter.victoryFlag);
    }
  }
  return [...flags].sort();
}

/**
 * 从 RpgContentPack 构建编辑器共用的引用索引。
 * 与渲染无关，可同时用于地图编辑器、对话编辑器和内容校验工具。
 */
export function buildContentReferences(
  content: RpgContentPack,
): ContentReferenceIndex {
  const itemValues = Object.values(content.items) as unknown as Record<string, unknown>[];
  const questValues = Object.values(content.quests) as unknown as Record<string, unknown>[];
  const shopValues = Object.values(content.shops) as unknown as Record<string, unknown>[];
  const encounterValues = Object.values(
    content.encounters,
  ) as unknown as Record<string, unknown>[];
  const enemyValues = Object.values(content.enemies) as unknown as Record<string, unknown>[];
  const characterValues = Object.values(
    content.characters,
  ) as unknown as Record<string, unknown>[];
  const mapValues = Object.values(content.maps) as unknown as Record<string, unknown>[];
  const dialogueValues = Object.values(
    content.dialogues,
  ) as unknown as Record<string, unknown>[];
  const skillValues = Object.values(content.skills) as unknown as Record<string, unknown>[];
  const portraits = new Set<string>();
  const speakers = new Set<string>();
  for (const character of characterValues) {
    if (typeof character.name === 'string' && character.name) {
      speakers.add(character.name);
    }
    if (typeof character.portrait === 'string' && character.portrait) {
      portraits.add(character.portrait);
    }
  }
  for (const dialogue of dialogueValues) {
    if (typeof dialogue.speaker === 'string' && dialogue.speaker) {
      speakers.add(dialogue.speaker);
    }
    if (typeof dialogue.portrait === 'string' && dialogue.portrait) {
      portraits.add(dialogue.portrait);
    }
    const nodes = dialogue.nodes;
    if (nodes && typeof nodes === 'object') {
      for (const node of Object.values(nodes as Record<string, unknown>)) {
        if (!node || typeof node !== 'object') {
          continue;
        }
        const value = node as Record<string, unknown>;
        if (typeof value.speaker === 'string' && value.speaker) {
          speakers.add(value.speaker);
        }
        if (typeof value.portrait === 'string' && value.portrait) {
          portraits.add(value.portrait);
        }
      }
    }
  }

  return {
    items: options(itemValues, (item) => String(item.id), (item) => String(item.name ?? '')),
    quests: options(
      questValues,
      (quest) => String(quest.id),
      (quest) => String(quest.title ?? ''),
      (quest) => (quest.kind === 'main' ? '主线' : '支线'),
    ),
    shops: options(shopValues, (shop) => String(shop.id), (shop) => String(shop.name ?? '')),
    encounters: options(
      encounterValues,
      (encounter) => String(encounter.id),
      (encounter) => String(encounter.id),
      (encounter) => (encounter.boss ? 'BOSS' : undefined),
    ),
    enemies: options(
      enemyValues,
      (enemy) => String(enemy.id),
      (enemy) => String(enemy.name ?? ''),
    ),
    characters: options(
      characterValues,
      (character) => String(character.id),
      (character) => String(character.name ?? ''),
    ),
    maps: options(mapValues, (map) => String(map.id), (map) => String(map.name ?? '')),
    dialogues: options(
      dialogueValues,
      (dialogue) => String(dialogue.id),
      (dialogue) => String(dialogue.id),
      (dialogue) => (typeof dialogue.speaker === 'string' ? dialogue.speaker : undefined),
    ),
    skills: options(
      skillValues,
      (skill) => String(skill.id),
      (skill) => String(skill.name ?? ''),
    ),
    portraits: [...portraits].sort(),
    speakers: [...speakers].sort(),
    flags: collectFlags(content),
  };
}

export interface DialogueReferenceIssue {
  severity: 'error' | 'warning';
  dialogueId: string;
  nodeId?: string;
  message: string;
}

export interface DialogueReferenceSets {
  items: string[];
  quests: string[];
  shops: string[];
  encounters: string[];
  enemies: string[];
  characters: string[];
  maps: string[];
}

export function referenceSetsFromIndex(
  index: ContentReferenceIndex,
): DialogueReferenceSets {
  return {
    items: index.items.map((entry) => entry.id),
    quests: index.quests.map((entry) => entry.id),
    shops: index.shops.map((entry) => entry.id),
    encounters: index.encounters.map((entry) => entry.id),
    enemies: index.enemies.map((entry) => entry.id),
    characters: index.characters.map((entry) => entry.id),
    maps: index.maps.map((entry) => entry.id),
  };
}

/** 校验对话中的物品/任务/商店/遭遇/地图/角色引用是否存在于内容包。 */
export function validateDialogueReferences(
  dialogues: Record<string, DialogueDef>,
  sets: DialogueReferenceSets,
): DialogueReferenceIssue[] {
  const known = {
    items: new Set(sets.items),
    quests: new Set(sets.quests),
    shops: new Set(sets.shops),
    encounters: new Set(sets.encounters),
    enemies: new Set(sets.enemies),
    characters: new Set(sets.characters),
    maps: new Set(sets.maps),
  };
  const issues: DialogueReferenceIssue[] = [];
  const check = (
    dialogueId: string,
    nodeId: string | undefined,
    kind: string,
    value: string | undefined,
  ): void => {
    if (!value) {
      return;
    }
    const lookup =
      kind === 'items'
        ? known.items
        : kind === 'quests'
          ? known.quests
          : kind === 'shops'
            ? known.shops
            : kind === 'encounters'
              ? known.encounters
              : kind === 'enemies'
                ? known.enemies
                : kind === 'characters'
                  ? known.characters
                  : known.maps;
    if (!lookup.has(value)) {
      issues.push({
        severity: 'error',
        dialogueId,
        nodeId,
        message: `${kind} 引用了不存在的内容：${value}`,
      });
    }
  };

  for (const [dialogueId, dialogue] of Object.entries(dialogues)) {
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      const checkEffects = (effects: GameEffect[] | undefined): void => {
        for (const effect of effects ?? []) {
          switch (effect.type) {
            case 'giveItem':
            case 'takeItem':
              check(dialogueId, nodeId, 'items', effect.itemId);
              break;
            case 'startQuest':
            case 'advanceQuest':
            case 'completeQuest':
              check(dialogueId, nodeId, 'quests', effect.questId);
              break;
            case 'joinParty':
            case 'affinity':
              check(dialogueId, nodeId, 'characters', effect.memberId);
              break;
            case 'startBattle':
              check(dialogueId, nodeId, 'encounters', effect.encounterId);
              break;
            case 'openShop':
              check(dialogueId, nodeId, 'shops', effect.shopId);
              break;
            case 'warp':
              check(dialogueId, nodeId, 'maps', effect.mapId);
              break;
            default:
              break;
          }
        }
      };
      const checkCondition = (condition: DialogueCondition | undefined): void => {
        if (!condition) {
          return;
        }
        check(dialogueId, nodeId, 'items', condition.itemId);
        check(dialogueId, nodeId, 'quests', condition.questId);
        check(dialogueId, nodeId, 'enemies', condition.killEnemyId);
      };
      checkCondition(node.condition);
      checkEffects(node.effects);
      for (const choice of node.choices ?? []) {
        checkCondition(choice.condition);
        checkEffects(choice.effects);
      }
    }
  }
  return issues;
}
