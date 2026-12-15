import { DIALOGUE_CONDITION_MAX_DEPTH } from '@sylvie/types';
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
  /** 内容包中的机关谜题 */
  puzzles: ReferenceOption[];
  /** 谜题 ID -> 开关 ID 列表 */
  puzzleSwitches: Record<string, string[]>;
  /** 内容包中的剧情演出 */
  cutscenes: ReferenceOption[];
  /** 内容包中的小游戏定义 */
  miniGames: ReferenceOption[];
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
  if (!condition || typeof condition !== 'object') {
    return;
  }
  if (condition.flag) {
    flags.add(condition.flag);
  }
  if (condition.notFlag) {
    flags.add(condition.notFlag);
  }
  if (Array.isArray(condition.anyOf)) {
    for (const child of condition.anyOf) {
      addConditionFlags(flags, child);
    }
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
  for (const flag of Object.keys(content.initial?.flags ?? {})) {
    flags.add(flag);
  }
  for (const questId of Object.keys(content.quests)) {
    flags.add(`quest_completed:${questId}`);
  }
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
    for (const effect of encounter.victoryEffects ?? []) {
      if (effect.type === 'setFlag') {
        flags.add(effect.flag);
      }
    }
  }
  for (const puzzle of Object.values(content.puzzles ?? {})) {
    if (puzzle.solvedFlag) {
      flags.add(puzzle.solvedFlag);
    }
  }
  for (const companion of Object.values(content.companions ?? {})) {
    if (companion.unlockFlag) {
      flags.add(companion.unlockFlag);
    }
  }
  for (const recipe of Object.values(content.recipes ?? {})) {
    if (recipe.unlockFlag) {
      flags.add(recipe.unlockFlag);
    }
  }
  for (const miniGame of Object.values(content.miniGames ?? {})) {
    if (miniGame.requiresFlag) {
      flags.add(miniGame.requiresFlag);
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
  const puzzleValues = Object.values(
    content.puzzles ?? {},
  ) as unknown as Record<string, unknown>[];
  const cutsceneValues = Object.values(
    content.cutscenes ?? {},
  ) as unknown as Record<string, unknown>[];
  const miniGameValues = Object.values(
    content.miniGames ?? {},
  ) as unknown as Record<string, unknown>[];
  const puzzleSwitches: Record<string, string[]> = {};
  for (const [puzzleId, puzzle] of Object.entries(content.puzzles ?? {})) {
    puzzleSwitches[puzzleId] = puzzle.switches.map((entry) => entry.id);
  }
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
    puzzles: options(
      puzzleValues,
      (puzzle) => String(puzzle.id),
      (puzzle) => String(puzzle.name ?? ''),
    ),
    puzzleSwitches,
    cutscenes: options(
      cutsceneValues,
      (cutscene) => String(cutscene.id),
      (cutscene) => String(cutscene.title ?? cutscene.id),
    ),
    miniGames: options(
      miniGameValues,
      (miniGame) => String(miniGame.id),
      (miniGame) => String(miniGame.name ?? miniGame.id),
      (miniGame) =>
        typeof miniGame.kind === 'string' ? `类型：${miniGame.kind}` : undefined,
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
  /** 可选：提供时校验 puzzleSwitch 的谜题是否存在 */
  puzzles?: string[];
  /** 可选：提供时校验 puzzleSwitch 的开关是否存在 */
  puzzleSwitches?: Record<string, string[]>;
  /** 可选：地图 ID -> 出生点名称，提供时校验 warp.spawn */
  mapSpawns?: Record<string, string[]>;
  /** 可选：剧情演出 ID，提供时校验 playCutscene */
  cutscenes?: string[];
  /** 可选：小游戏 ID，提供时校验 startMiniGame */
  miniGames?: string[];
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
    puzzles: index.puzzles.map((entry) => entry.id),
    puzzleSwitches: { ...index.puzzleSwitches },
    cutscenes: index.cutscenes.map((entry) => entry.id),
    miniGames: index.miniGames.map((entry) => entry.id),
  };
}

/** 校验对话中的物品/任务/商店/遭遇/地图/角色/机关引用是否存在于内容包，并检查空必填值。 */
export function validateDialogueReferences(
  dialogues: Record<string, DialogueDef>,
  sets: DialogueReferenceSets,
): DialogueReferenceIssue[] {
  const lookups = {
    items: new Set(sets.items),
    quests: new Set(sets.quests),
    shops: new Set(sets.shops),
    encounters: new Set(sets.encounters),
    enemies: new Set(sets.enemies),
    characters: new Set(sets.characters),
    maps: new Set(sets.maps),
    puzzles: sets.puzzles ? new Set(sets.puzzles) : undefined,
    cutscenes: sets.cutscenes ? new Set(sets.cutscenes) : undefined,
    miniGames: sets.miniGames ? new Set(sets.miniGames) : undefined,
  };
  const issues: DialogueReferenceIssue[] = [];
  const pushError = (
    dialogueId: string,
    nodeId: string | undefined,
    message: string,
  ): void => {
    issues.push({ severity: 'error', dialogueId, nodeId, message });
  };
  const pushWarning = (
    dialogueId: string,
    nodeId: string | undefined,
    message: string,
  ): void => {
    issues.push({ severity: 'warning', dialogueId, nodeId, message });
  };
  const isBlank = (value: unknown): boolean =>
    typeof value === 'string' && value.trim() === '';

  type ReferenceKind = keyof typeof lookups;
  const check = (
    dialogueId: string,
    nodeId: string | undefined,
    kind: ReferenceKind,
    value: string | undefined,
    options: { required?: boolean; requiredIfPresent?: boolean; label?: string } = {},
  ): void => {
    const label = options.label ?? kind;
    if (value === undefined) {
      if (options.required) {
        pushError(dialogueId, nodeId, `${label}不能为空`);
      }
      return;
    }
    if (isBlank(value)) {
      if (options.required || options.requiredIfPresent) {
        pushError(dialogueId, nodeId, `${label}不能为空`);
      }
      return;
    }
    const lookup = lookups[kind];
    if (lookup && !lookup.has(value)) {
      pushError(dialogueId, nodeId, `${kind} 引用了不存在的内容：${value}`);
    }
  };
  const checkText = (
    dialogueId: string,
    nodeId: string | undefined,
    label: string,
    value: string | undefined,
    required = false,
  ): void => {
    if (value === undefined) {
      if (required) {
        pushError(dialogueId, nodeId, `${label}不能为空`);
      }
      return;
    }
    if (isBlank(value)) {
      pushError(dialogueId, nodeId, `${label}不能为空`);
    }
  };

  for (const [dialogueId, dialogue] of Object.entries(dialogues)) {
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      const checkEffects = (effects: GameEffect[] | undefined): void => {
        for (const effect of effects ?? []) {
          switch (effect.type) {
            case 'giveItem':
            case 'takeItem':
              check(dialogueId, nodeId, 'items', effect.itemId, { required: true });
              break;
            case 'startQuest':
            case 'advanceQuest':
            case 'completeQuest':
              check(dialogueId, nodeId, 'quests', effect.questId, { required: true });
              break;
            case 'joinParty':
            case 'affinity':
              check(dialogueId, nodeId, 'characters', effect.memberId, {
                required: true,
                label: '角色',
              });
              break;
            case 'startBattle':
              check(dialogueId, nodeId, 'encounters', effect.encounterId, {
                required: true,
              });
              break;
            case 'openShop':
              check(dialogueId, nodeId, 'shops', effect.shopId, { required: true });
              break;
            case 'setFlag':
              checkText(dialogueId, nodeId, '旗帜', effect.flag, true);
              break;
            case 'warp': {
              check(dialogueId, nodeId, 'maps', effect.mapId, { required: true });
              const spawns =
                effect.mapId && sets.mapSpawns
                  ? sets.mapSpawns[effect.mapId]
                  : undefined;
              if (isBlank(effect.spawn) || effect.spawn === undefined) {
                pushError(dialogueId, nodeId, '出生点不能为空');
              } else if (spawns && !spawns.includes(effect.spawn)) {
                pushError(
                  dialogueId,
                  nodeId,
                  `warp 引用了不存在的出生点：${effect.mapId}/${effect.spawn}`,
                );
              }
              break;
            }
            case 'puzzleSwitch': {
              check(dialogueId, nodeId, 'puzzles', effect.puzzleId, {
                required: true,
                label: '谜题',
              });
              checkText(dialogueId, nodeId, '开关', effect.switchId, true);
              const knownSwitches =
                effect.puzzleId && sets.puzzleSwitches
                  ? sets.puzzleSwitches[effect.puzzleId]
                  : undefined;
              if (
                knownSwitches &&
                !isBlank(effect.switchId) &&
                !knownSwitches.includes(effect.switchId)
              ) {
                pushError(
                  dialogueId,
                  nodeId,
                  `puzzleSwitch 引用了不存在的开关：${effect.switchId}`,
                );
              }
              break;
            }
            case 'playCutscene':
              check(dialogueId, nodeId, 'cutscenes', effect.cutsceneId, {
                required: true,
                label: '剧情演出',
              });
              break;
            case 'startMiniGame':
              check(dialogueId, nodeId, 'miniGames', effect.miniGameId, {
                required: true,
                label: '小游戏',
              });
              break;
            case 'openCustomScreen':
              checkText(dialogueId, nodeId, '自定义界面 ID', effect.screenId, true);
              break;
            case 'notify':
              checkText(dialogueId, nodeId, '提示文本', effect.text, true);
              break;
            default:
              break;
          }
        }
      };
      const hasConditionField = (condition: DialogueCondition): boolean =>
        condition.flag !== undefined ||
        condition.notFlag !== undefined ||
        condition.itemId !== undefined ||
        condition.minItem !== undefined ||
        condition.questId !== undefined ||
        condition.questStage !== undefined ||
        condition.questStatus !== undefined ||
        condition.killEnemyId !== undefined ||
        condition.minKills !== undefined ||
        condition.minGold !== undefined ||
        condition.affinityMemberId !== undefined ||
        condition.minAffinity !== undefined;

      const checkCondition = (
        condition: DialogueCondition | undefined,
        depth = 0,
      ): void => {
        if (!condition) {
          return;
        }
        if (typeof condition !== 'object' || Array.isArray(condition)) {
          pushError(dialogueId, nodeId, '对话条件格式无效');
          return;
        }
        checkText(dialogueId, nodeId, '旗帜', condition.flag);
        checkText(dialogueId, nodeId, '排除旗帜', condition.notFlag);
        check(dialogueId, nodeId, 'items', condition.itemId, {
          requiredIfPresent: true,
          label: '物品',
        });
        check(dialogueId, nodeId, 'quests', condition.questId, {
          requiredIfPresent: true,
          label: '任务',
        });
        check(dialogueId, nodeId, 'enemies', condition.killEnemyId, {
          requiredIfPresent: true,
          label: '敌人',
        });
        check(dialogueId, nodeId, 'characters', condition.affinityMemberId, {
          requiredIfPresent: true,
          label: '羁绊角色',
        });
        if (condition.anyOf === undefined) {
          return;
        }
        if (!Array.isArray(condition.anyOf)) {
          pushError(dialogueId, nodeId, 'anyOf 必须是条件数组');
          return;
        }
        if (depth >= DIALOGUE_CONDITION_MAX_DEPTH) {
          pushError(
            dialogueId,
            nodeId,
            `anyOf 嵌套超过最大深度 ${DIALOGUE_CONDITION_MAX_DEPTH}`,
          );
          return;
        }
        if (condition.anyOf.length === 0) {
          pushWarning(
            dialogueId,
            nodeId,
            'anyOf（任一满足）条件组为空，运行时按无额外约束处理',
          );
          return;
        }
        condition.anyOf.forEach((child, index) => {
          const label = `任一满足（OR）子条件 ${index + 1}`;
          if (!child || typeof child !== 'object' || Array.isArray(child)) {
            pushError(dialogueId, nodeId, `${label}不是有效的条件对象`);
            return;
          }
          if (!hasConditionField(child) && child.anyOf === undefined) {
            pushWarning(dialogueId, nodeId, `${label}为空条件（恒成立）`);
          }
          checkCondition(child, depth + 1);
        });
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
