import { DIALOGUE_CONDITION_MAX_DEPTH } from '@sylvie/types';
import type {
  AchievementCondition,
  CutsceneDef,
  CutsceneStepDef,
  CutsceneTriggerDef,
  DialogueCondition,
  GameEffect,
  MiniGameConfigIssue,
  QuestRequirement,
  RpgContentPack,
  ShopEntry,
  Stats,
} from '@sylvie/types';

import { isValidActiveHours } from '@sylvie/rpg-world';

import { buildContentReferences } from './references';

export type ContentIssueSeverity = 'error' | 'warning';

export interface ContentIssue {
  severity: ContentIssueSeverity;
  code: string;
  path: string;
  message: string;
}

export interface ContentAssetChecks {
  iconExists?: (name: string) => boolean;
  portraitExists?: (name: string) => boolean;
  characterSpriteExists?: (name: string) => boolean;
  enemySpriteExists?: (name: string) => boolean;
  mapExists?: (mapId: string) => boolean;
  backgroundExists?: (name: string) => boolean;
  cutsceneVideoExists?: (name: string) => boolean;
  cutsceneImageExists?: (name: string) => boolean;
}

export type MiniGameConfigValidator = (
  config: unknown,
  context: { hasItem: (itemId: string) => boolean },
) => MiniGameConfigIssue[];

export interface ContentValidationOptions {
  assets?: ContentAssetChecks;
  /** 按小游戏 kind 注入插件配置校验器（内容包保持对具体插件的解耦） */
  miniGameConfigValidators?: Record<string, MiniGameConfigValidator>;
}

const STAT_KEYS: (keyof Stats)[] = [
  'maxHp',
  'maxMp',
  'attack',
  'defense',
  'magic',
  'spirit',
  'speed',
  'luck',
];

/**
 * 校验内容包引用完整性、数值合法性与可选资源文件。
 * 不依赖文件系统：资源检查通过回调注入，CLI / 编辑器 / 测试可复用。
 */
export function validateContentPack(
  content: RpgContentPack,
  options: ContentValidationOptions = {},
): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const error = (code: string, path: string, message: string): void => {
    issues.push({ severity: 'error', code, path, message });
  };
  const warn = (code: string, path: string, message: string): void => {
    issues.push({ severity: 'warning', code, path, message });
  };
  const hasItem = (id: string): boolean => Boolean(content.items[id]);
  const hasSkill = (id: string): boolean => Boolean(content.skills[id]);
  const hasEnemy = (id: string): boolean => Boolean(content.enemies[id]);
  const hasQuest = (id: string): boolean => Boolean(content.quests[id]);
  const hasMap = (id: string): boolean => Boolean(content.maps[id]);

  if (!content.id) {
    error('content.id', 'content.id', '内容包 id 不能为空');
  }
  if (!content.name) {
    error('content.name', 'content.name', '内容包 name 不能为空');
  }

  const checkStats = (stats: Stats, path: string): void => {
    for (const key of STAT_KEYS) {
      if (!Number.isFinite(stats[key]) || stats[key] < 0) {
        error('stats.value', `${path}.${key}`, `${key} 必须是非负有限数`);
      }
    }
    if (stats.maxHp <= 0) {
      error('stats.maxHp', `${path}.maxHp`, '最大 HP 必须大于 0');
    }
  };

  const checkCondition = (
    condition: DialogueCondition,
    path: string,
    depth = 0,
  ): void => {
    if (!condition || typeof condition !== 'object' || Array.isArray(condition)) {
      error('condition.type', path, '对话条件格式无效');
      return;
    }
    if (condition.itemId && !hasItem(condition.itemId)) {
      error('condition.item', path, `对话条件引用了不存在的物品：${condition.itemId}`);
    }
    if (condition.questId && !hasQuest(condition.questId)) {
      error('condition.quest', path, `对话条件引用了不存在的任务：${condition.questId}`);
    }
    if (condition.killEnemyId && !hasEnemy(condition.killEnemyId)) {
      error('condition.enemy', path, `对话条件引用了不存在的敌人：${condition.killEnemyId}`);
    }
    if (condition.affinityMemberId && !content.characters[condition.affinityMemberId]) {
      error(
        'condition.affinity',
        path,
        `羁绊条件引用了不存在的角色：${condition.affinityMemberId}`,
      );
    }
    if (condition.anyOf === undefined) {
      return;
    }
    if (!Array.isArray(condition.anyOf)) {
      error('condition.anyOf.type', `${path}.anyOf`, '对话条件 anyOf 必须是条件数组');
      return;
    }
    if (depth >= DIALOGUE_CONDITION_MAX_DEPTH) {
      error(
        'condition.anyOf.depth',
        `${path}.anyOf`,
        `对话条件 anyOf 嵌套超过最大深度 ${DIALOGUE_CONDITION_MAX_DEPTH}`,
      );
      return;
    }
    if (condition.anyOf.length === 0) {
      warn(
        'condition.anyOf.empty',
        `${path}.anyOf`,
        '对话条件 anyOf（任一满足）为空数组，运行时按无额外约束处理',
      );
      return;
    }
    condition.anyOf.forEach((child, index) => {
      const childPath = `${path}.anyOf[${index}]`;
      if (!child || typeof child !== 'object' || Array.isArray(child)) {
        error('condition.anyOf.item', childPath, 'anyOf 子条件必须是条件对象');
        return;
      }
      if (Object.keys(child).length === 0) {
        warn(
          'condition.anyOf.emptyChild',
          childPath,
          'anyOf 子条件为空条件（恒成立）',
        );
      }
      checkCondition(child, childPath, depth + 1);
    });
  };

  const checkEffect = (effect: GameEffect, path: string): void => {
    switch (effect.type) {
      case 'giveItem':
      case 'takeItem':
        if (!hasItem(effect.itemId)) {
          error('effect.item', path, `剧情效果引用了不存在的物品：${effect.itemId}`);
        }
        break;
      case 'joinParty':
        if (!content.characters[effect.memberId]) {
          error('effect.character', path, `入队效果引用了不存在的角色：${effect.memberId}`);
        }
        break;
      case 'startQuest':
      case 'advanceQuest':
      case 'completeQuest':
        if (!hasQuest(effect.questId)) {
          error('effect.quest', path, `任务效果引用了不存在的任务：${effect.questId}`);
        }
        break;
      case 'startBattle':
        if (!content.encounters[effect.encounterId]) {
          error('effect.encounter', path, `战斗效果引用了不存在的遭遇：${effect.encounterId}`);
        }
        break;
      case 'openShop':
        if (!content.shops[effect.shopId]) {
          error('effect.shop', path, `商店效果引用了不存在的商店：${effect.shopId}`);
        }
        break;
      case 'warp':
        if (!hasMap(effect.mapId)) {
          error('effect.map', path, `传送效果引用了不存在的地图：${effect.mapId}`);
        }
        break;
      case 'rest':
        if (effect.cost < 0) {
          error('effect.rest', path, '旅馆费用不能为负数');
        }
        break;
      case 'affinity':
        if (!content.characters[effect.memberId]) {
          error('effect.character', path, `羁绊效果引用了不存在的角色：${effect.memberId}`);
        }
        break;
      case 'puzzleSwitch': {
        const puzzle = content.puzzles?.[effect.puzzleId];
        if (!puzzle) {
          error('effect.puzzle', path, `机关效果引用了不存在的谜题：${effect.puzzleId}`);
        } else if (!puzzle.switches.some((entry) => entry.id === effect.switchId)) {
          error('effect.puzzle', path, `机关不存在开关：${effect.switchId}`);
        }
        break;
      }
      case 'playCutscene':
        if (!effect.cutsceneId?.trim()) {
          error('effect.cutscene', path, '播放剧情演出效果缺少 cutsceneId');
        } else if (!content.cutscenes?.[effect.cutsceneId]) {
          error(
            'effect.cutscene',
            path,
            `播放剧情演出效果引用了不存在的演出：${effect.cutsceneId}`,
          );
        }
        break;
      case 'startMiniGame':
        if (!effect.miniGameId?.trim()) {
          error('effect.minigame', path, '打开小游戏效果缺少 miniGameId');
        } else if (!content.miniGames?.[effect.miniGameId]) {
          error(
            'effect.minigame',
            path,
            `打开小游戏效果引用了不存在的小游戏：${effect.miniGameId}`,
          );
        }
        break;
      case 'openCustomScreen':
        if (!effect.screenId?.trim()) {
          error('effect.customScreen', path, '打开自定义界面效果缺少 screenId');
        }
        break;
      default:
        break;
    }
  };

  const checkRequirement = (requirement: QuestRequirement, path: string): void => {
    if (requirement.type === 'item' && !hasItem(requirement.itemId)) {
      error('requirement.item', path, `任务目标引用了不存在的物品：${requirement.itemId}`);
    }
    if (requirement.type === 'kill' && !hasEnemy(requirement.enemyId)) {
      error('requirement.enemy', path, `任务目标引用了不存在的敌人：${requirement.enemyId}`);
    }
  };

  const checkAchievementCondition = (
    condition: AchievementCondition,
    path: string,
  ): void => {
    if (condition.type === 'item' && !hasItem(condition.itemId)) {
      error('achievement.item', path, `成就引用了不存在的物品：${condition.itemId}`);
    } else if (condition.type === 'kill' && !hasEnemy(condition.enemyId)) {
      error('achievement.enemy', path, `成就引用了不存在的敌人：${condition.enemyId}`);
    } else if (condition.type === 'quest' && !hasQuest(condition.questId)) {
      error('achievement.quest', path, `成就引用了不存在的任务：${condition.questId}`);
    } else if (condition.type === 'all' || condition.type === 'any') {
      condition.conditions.forEach((entry, index) =>
        checkAchievementCondition(entry, `${path}.${index}`),
      );
    }
  };

  // ---------------- 规则与初始状态 ----------------

  const { rules, initial } = content;
  if (rules.maxParty <= 0) {
    error('rules.maxParty', 'rules.maxParty', '队伍上限必须大于 0');
  }
  if (rules.maxReserve !== undefined && rules.maxReserve < 0) {
    error('rules.maxReserve', 'rules.maxReserve', '后备队伍上限不能为负数');
  }
  if (rules.maxLevel <= 0) {
    error('rules.maxLevel', 'rules.maxLevel', '等级上限必须大于 0');
  }
  if (rules.saveVersion <= 0) {
    error('rules.saveVersion', 'rules.saveVersion', '存档版本必须大于 0');
  }
  if (rules.expCurve.base <= 0 || rules.expCurve.exponent <= 0) {
    error('rules.expCurve', 'rules.expCurve', '经验曲线参数必须大于 0');
  }
  if (rules.expCurve.maxLevel !== rules.maxLevel) {
    warn('rules.expCurve.maxLevel', 'rules.expCurve.maxLevel', '经验曲线上限与 rules.maxLevel 不一致');
  }
  if (rules.difficulties) {
    for (const [key, difficulty] of Object.entries(rules.difficulties)) {
      if (difficulty.id !== key) {
        warn('difficulty.id', `rules.difficulties.${key}.id`, '键名与难度 id 不一致');
      }
      if (!difficulty.name.trim()) {
        error('difficulty.name', `rules.difficulties.${key}.name`, '难度名称不能为空');
      }
      for (const field of ['enemyStatsMultiplier', 'expMultiplier', 'goldMultiplier'] as const) {
        const value = difficulty[field];
        if (value !== undefined && (!Number.isFinite(value) || value <= 0)) {
          error('difficulty.multiplier', `rules.difficulties.${key}.${field}`, '难度倍率必须大于 0');
        }
      }
    }
    if (rules.defaultDifficultyId && !rules.difficulties[rules.defaultDifficultyId]) {
      error('difficulty.default', 'rules.defaultDifficultyId', `默认难度不存在：${rules.defaultDifficultyId}`);
    }
  }
  if (rules.newGamePlus) {
    for (const key of ['enemyStatsMultiplier', 'expMultiplier', 'goldMultiplier'] as const) {
      const value = rules.newGamePlus[key];
      if (value !== undefined && (!Number.isFinite(value) || value <= 0)) {
        error('rules.newGamePlus', `rules.newGamePlus.${key}`, '二周目倍率必须大于 0');
      }
    }
  }
  for (const key of ['width', 'height', 'tileSize'] as const) {
    if (rules.display[key] <= 0) {
      error('rules.display', `rules.display.${key}`, `${key} 必须大于 0`);
    }
  }
  if (rules.mainQuestId && !hasQuest(rules.mainQuestId)) {
    error('rules.mainQuest', 'rules.mainQuestId', `主任务不存在：${rules.mainQuestId}`);
  }

  const weatherRules = rules.weather;
  if (weatherRules) {
    const weatherIds = Object.keys(weatherRules.weathers);
    if (weatherIds.length === 0) {
      error('weather.empty', 'rules.weather.weathers', '天气定义不能为空');
    }
    for (const [key, weather] of Object.entries(weatherRules.weathers)) {
      if (weather.id !== key) {
        warn('weather.id', `rules.weather.weathers.${key}.id`, '键名与天气 id 不一致');
      }
      if (!weather.name) {
        error('weather.name', `rules.weather.weathers.${key}.name`, '天气名称不能为空');
      }
      if (!weather.icon) {
        error('weather.icon', `rules.weather.weathers.${key}.icon`, '天气图标不能为空');
      } else if (options.assets?.iconExists && !options.assets.iconExists(weather.icon)) {
        warn('asset.icon', `rules.weather.weathers.${key}.icon`, `缺少天气图标：${weather.icon}`);
      }
      if (weather.battle) {
        for (const [element, value] of Object.entries(weather.battle.elementDamage ?? {})) {
          if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 3)) {
            error('weather.battle.element', `rules.weather.weathers.${key}.battle.elementDamage.${element}`, '天气元素倍率必须在 0-3 之间');
          }
        }
        const accuracy = weather.battle.accuracyModifier;
        if (accuracy !== undefined && (!Number.isFinite(accuracy) || accuracy < -0.5 || accuracy > 0.5)) {
          error('weather.battle.accuracy', `rules.weather.weathers.${key}.battle.accuracyModifier`, '天气命中修正必须在 -0.5 到 0.5 之间');
        }
      }
      if (
        weather.encounterMultiplier !== undefined &&
        (!Number.isFinite(weather.encounterMultiplier) || weather.encounterMultiplier < 0)
      ) {
        error(
          'weather.multiplier',
          `rules.weather.weathers.${key}.encounterMultiplier`,
          '遇敌倍率必须是非负有限数',
        );
      }
    }
    if (weatherRules.initial && !weatherRules.weathers[weatherRules.initial]) {
      error('weather.initial', 'rules.weather.initial', `初始天气不存在：${weatherRules.initial}`);
    }
    for (const id of weatherRules.cycle ?? []) {
      if (!weatherRules.weathers[id]) {
        error('weather.cycle', 'rules.weather.cycle', `轮换天气不存在：${id}`);
      }
    }
    if (
      weatherRules.minDurationMinutes !== undefined &&
      weatherRules.minDurationMinutes <= 0
    ) {
      error('weather.duration', 'rules.weather.minDurationMinutes', '最短持续时间必须大于 0');
    }
    if (
      weatherRules.maxDurationMinutes !== undefined &&
      weatherRules.minDurationMinutes !== undefined &&
      weatherRules.maxDurationMinutes < weatherRules.minDurationMinutes
    ) {
      error('weather.duration', 'rules.weather.maxDurationMinutes', '最长持续时间不能小于最短持续时间');
    }
  }

  if (rules.skillTree) {
    if ((rules.skillTree.pointsPerLevel ?? 0) < 0) {
      error('skillTree.points', 'rules.skillTree.pointsPerLevel', '每级天赋点不能为负数');
    }
    if ((rules.skillTree.initialPoints ?? 0) < 0) {
      error('skillTree.points', 'rules.skillTree.initialPoints', '初始天赋点不能为负数');
    }
  }
  for (const [characterId, tree] of Object.entries(content.skillTrees ?? {})) {
    if (!content.characters[characterId]) {
      error('skillTree.character', `skillTrees.${characterId}`, `天赋树角色不存在：${characterId}`);
    }
    if (tree.id !== characterId) {
      warn('skillTree.id', `skillTrees.${characterId}.id`, '键名与天赋树 id 不一致');
    }
    if (!tree.name) {
      error('skillTree.name', `skillTrees.${characterId}.name`, '天赋树名称不能为空');
    }
    for (const [nodeId, node] of Object.entries(tree.nodes)) {
      const path = `skillTrees.${characterId}.nodes.${nodeId}`;
      if (node.id !== nodeId) {
        warn('skillTree.node.id', `${path}.id`, '键名与节点 id 不一致');
      }
      if (!node.name) {
        error('skillTree.node.name', `${path}.name`, '天赋节点名称不能为空');
      }
      if (node.icon && options.assets?.iconExists && !options.assets.iconExists(node.icon)) {
        warn('asset.icon', `${path}.icon`, `缺少天赋图标：${node.icon}`);
      }
      if (!Number.isFinite(node.cost) || node.cost < 0) {
        error('skillTree.node.cost', `${path}.cost`, '天赋消耗必须是非负有限数');
      }
      if (!Number.isFinite(node.maxRank) || node.maxRank < 1) {
        error('skillTree.node.rank', `${path}.maxRank`, '天赋最大等级必须大于 0');
      }
      if (node.grantSkillId && !hasSkill(node.grantSkillId)) {
        error('skillTree.node.skill', `${path}.grantSkillId`, `天赋引用了不存在的技能：${node.grantSkillId}`);
      }
      for (const [stat, value] of Object.entries(node.statsPerRank ?? {})) {
        if (!Number.isFinite(value) || (value as number) < 0) {
          error('skillTree.node.stats', `${path}.statsPerRank.${stat}`, '天赋属性加成必须是非负有限数');
        }
      }
      for (const requirement of node.requires ?? []) {
        if (!tree.nodes[requirement.nodeId]) {
          error('skillTree.node.requires', `${path}.requires`, `前置天赋不存在：${requirement.nodeId}`);
        }
        if (!Number.isFinite(requirement.rank) || requirement.rank < 1) {
          error('skillTree.node.requires', `${path}.requires`, '前置天赋等级必须大于 0');
        }
      }
    }
  }

  if (initial.party.length === 0) {
    error('initial.party', 'initial.party', '初始队伍不能为空');
  }
  for (const [index, entry] of initial.party.entries()) {
    const character = content.characters[entry.characterId];
    if (!character) {
      error('initial.party', `initial.party[${index}]`, `角色不存在：${entry.characterId}`);
      continue;
    }
    if (entry.level < 1 || entry.level > rules.maxLevel) {
      error('initial.level', `initial.party[${index}].level`, '初始等级超出范围');
    }
  }
  for (const [index, entry] of initial.inventory.entries()) {
    if (!hasItem(entry.itemId)) {
      error('initial.item', `initial.inventory[${index}]`, `物品不存在：${entry.itemId}`);
    }
    if (entry.count <= 0) {
      error('initial.count', `initial.inventory[${index}].count`, '初始物品数量必须大于 0');
    }
  }
  if (!hasMap(initial.mapId)) {
    error('initial.map', 'initial.mapId', `初始地图不存在：${initial.mapId}`);
  }
  for (const questId of initial.quests) {
    if (!hasQuest(questId)) {
      error('initial.quest', 'initial.quests', `初始任务不存在：${questId}`);
    }
  }

  // ---------------- 角色 / 物品 / 技能 / 敌人 ----------------

  for (const [key, character] of Object.entries(content.characters)) {
    if (character.id !== key) {
      warn('character.id', `characters.${key}.id`, '键名与角色 id 不一致');
    }
    checkStats(character.baseStats, `characters.${key}.baseStats`);
    checkStats(character.growth, `characters.${key}.growth`);
    for (const [slot, itemId] of Object.entries(character.initialEquipment)) {
      if (!itemId) {
        continue;
      }
      const item = content.items[itemId];
      if (!item) {
        error('character.equipment', `characters.${key}.initialEquipment.${slot}`, `装备不存在：${itemId}`);
      } else if (item.kind !== slot) {
        error('character.equipment.kind', `characters.${key}.initialEquipment.${slot}`, `装备类型不匹配：${item.kind} ≠ ${slot}`);
      }
    }
    for (const skill of character.skills) {
      if (!hasSkill(skill.skillId)) {
        error('character.skill', `characters.${key}.skills`, `技能不存在：${skill.skillId}`);
      }
      if (skill.level < 1 || skill.level > rules.maxLevel) {
        error('character.skill.level', `characters.${key}.skills`, '技能解锁等级超出范围');
      }
    }
    if (options.assets?.portraitExists && !options.assets.portraitExists(character.portrait)) {
      warn('asset.portrait', `characters.${key}.portrait`, `缺少立绘：${character.portrait}`);
    }
    if (
      options.assets?.characterSpriteExists &&
      !options.assets.characterSpriteExists(character.sprite)
    ) {
      warn('asset.sprite', `characters.${key}.sprite`, `缺少角色行走图：${character.sprite}`);
    }
  }

  const hasStatus = (id: string): boolean => Boolean(content.statusEffects?.[id]);

  for (const [key, status] of Object.entries(content.statusEffects ?? {})) {
    if (status.id !== key) {
      warn('status.id', `statusEffects.${key}.id`, '键名与状态 id 不一致');
    }
    if (status.duration <= 0) {
      error('status.duration', `statusEffects.${key}.duration`, '状态持续回合必须大于 0');
    }
    if (options.assets?.iconExists && !options.assets.iconExists(status.icon)) {
      warn('asset.icon', `statusEffects.${key}.icon`, `缺少状态图标：${status.icon}`);
    }
  }

  for (const [key, item] of Object.entries(content.items)) {
    if (item.id !== key) {
      warn('item.id', `items.${key}.id`, '键名与物品 id 不一致');
    }
    if (item.price < 0) {
      error('item.price', `items.${key}.price`, '价格不能为负数');
    }
    for (const statusId of item.curesStatuses ?? []) {
      if (!hasStatus(statusId)) {
        error('item.status', `items.${key}.curesStatuses`, `解除状态不存在：${statusId}`);
      }
    }
    if (options.assets?.iconExists && !options.assets.iconExists(item.icon)) {
      warn('asset.icon', `items.${key}.icon`, `缺少物品图标：${item.icon}`);
    }
  }

  for (const [key, set] of Object.entries(content.itemSets ?? {})) {
    const path = `itemSets.${key}`;
    if (set.id !== key) {
      warn('itemSet.id', `${path}.id`, '键名与套装 id 不一致');
    }
    if (!set.name.trim()) {
      error('itemSet.name', `${path}.name`, '套装名称不能为空');
    }
    const uniqueMembers = new Set<string>();
    set.members.forEach((itemId, index) => {
      const item = content.items[itemId];
      if (!item) {
        error('itemSet.member', `${path}.members[${index}]`, `套装引用了不存在的物品：${itemId}`);
        return;
      }
      if (item.kind !== 'weapon' && item.kind !== 'armor' && item.kind !== 'accessory') {
        error('itemSet.member.kind', `${path}.members[${index}]`, `套装成员不是装备：${itemId}`);
      }
      if (uniqueMembers.has(itemId)) {
        warn('itemSet.member.duplicate', `${path}.members[${index}]`, `套装成员重复：${itemId}`);
      }
      uniqueMembers.add(itemId);
    });
    if (set.members.length === 0) {
      error('itemSet.members', `${path}.members`, '套装至少需要一个成员');
    }
    if (set.bonuses.length === 0) {
      error('itemSet.bonuses', `${path}.bonuses`, '套装至少需要一个加成档位');
    }
    let lastPieces = 0;
    for (const [index, tier] of set.bonuses.entries()) {
      const tierPath = `${path}.bonuses[${index}]`;
      if (!Number.isFinite(tier.pieces) || tier.pieces < 1) {
        error('itemSet.tier.pieces', tierPath, '档位件数必须至少为 1');
      } else if (tier.pieces > uniqueMembers.size) {
        error('itemSet.tier.pieces', tierPath, '档位件数不能超过套装成员数');
      } else if (tier.pieces <= lastPieces) {
        warn('itemSet.tier.order', tierPath, '档位件数应按升序排列且不能重复');
      }
      lastPieces = tier.pieces;
      for (const [statKey, value] of Object.entries(tier.stats ?? {})) {
        if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
          error('itemSet.tier.stat', `${tierPath}.stats.${statKey}`, '套装属性加成必须是非负有限数');
        }
      }
    }
  }

  for (const [key, skill] of Object.entries(content.skills)) {
    if (skill.id !== key) {
      warn('skill.id', `skills.${key}.id`, '键名与技能 id 不一致');
    }
    if (skill.mpCost < 0) {
      error('skill.mp', `skills.${key}.mpCost`, 'MP 消耗不能为负数');
    }
    if (skill.power < 0) {
      error('skill.power', `skills.${key}.power`, '技能倍率不能为负数');
    }
    if (
      skill.cooldown !== undefined &&
      (!Number.isInteger(skill.cooldown) || skill.cooldown < 0)
    ) {
      error('skill.cooldown', `skills.${key}.cooldown`, '技能冷却必须是非负整数');
    }
    for (const [index, infliction] of (skill.inflicts ?? []).entries()) {
      if (!hasStatus(infliction.statusId)) {
        error(
          'skill.status',
          `skills.${key}.inflicts[${index}]`,
          `状态不存在：${infliction.statusId}`,
        );
      }
      if (infliction.chance !== undefined && (infliction.chance < 0 || infliction.chance > 1)) {
        error('skill.status.chance', `skills.${key}.inflicts[${index}]`, '状态概率必须在 0-1 之间');
      }
    }
    if (options.assets?.iconExists && !options.assets.iconExists(skill.icon)) {
      warn('asset.icon', `skills.${key}.icon`, `缺少技能图标：${skill.icon}`);
    }
  }

  for (const [key, companion] of Object.entries(content.companions ?? {})) {
    const path = `companions.${key}`;
    if (companion.id !== key) {
      warn('companion.id', `${path}.id`, '键名与伙伴 id 不一致');
    }
    if (!companion.name.trim()) {
      error('companion.name', `${path}.name`, '伙伴名称不能为空');
    }
    if (!companion.description.trim()) {
      error('companion.description', `${path}.description`, '伙伴描述不能为空');
    }
    if (!companion.icon.trim()) {
      error('companion.icon', `${path}.icon`, '伙伴图标不能为空');
    } else if (options.assets?.iconExists && !options.assets.iconExists(companion.icon)) {
      warn('asset.icon', `${path}.icon`, `缺少伙伴图标：${companion.icon}`);
    }
    if (companion.unlockQuestId && !hasQuest(companion.unlockQuestId)) {
      error('companion.quest', `${path}.unlockQuestId`, `伙伴解锁任务不存在：${companion.unlockQuestId}`);
    }
    if (companion.unlockItemId && !hasItem(companion.unlockItemId)) {
      error('companion.item', `${path}.unlockItemId`, `伙伴解锁物品不存在：${companion.unlockItemId}`);
    }
    if (companion.favoriteItemId && !hasItem(companion.favoriteItemId)) {
      error('companion.favorite', `${path}.favoriteItemId`, `伙伴偏好物品不存在：${companion.favoriteItemId}`);
    }
    for (const [statKey, value] of Object.entries(companion.stats ?? {})) {
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
        error('companion.stat', `${path}.stats.${statKey}`, '伙伴属性加成必须是非负有限数');
      }
    }
    if (companion.portrait && options.assets?.portraitExists && !options.assets.portraitExists(companion.portrait)) {
      warn('asset.portrait', `${path}.portrait`, `缺少伙伴立绘：${companion.portrait}`);
    }
    if (companion.fieldSkill) {
      const skill = companion.fieldSkill;
      if (!skill.id.trim()) {
        error('companion.fieldSkill.id', `${path}.fieldSkill.id`, '伙伴主动技能 id 不能为空');
      }
      if (!skill.name.trim()) {
        error('companion.fieldSkill.name', `${path}.fieldSkill.name`, '伙伴主动技能名称不能为空');
      }
      if (!skill.description.trim()) {
        error('companion.fieldSkill.description', `${path}.fieldSkill.description`, '伙伴主动技能描述不能为空');
      }
      if (
        !Number.isFinite(skill.healRatio) ||
        skill.healRatio <= 0 ||
        skill.healRatio > 1
      ) {
        error('companion.fieldSkill.heal', `${path}.fieldSkill.healRatio`, '治疗比例必须在 0-1 之间');
      }
      if (!Number.isInteger(skill.cooldownDays) || skill.cooldownDays < 1) {
        error('companion.fieldSkill.cooldown', `${path}.fieldSkill.cooldownDays`, '冷却天数必须至少为 1');
      }
    }
    if (companion.battle) {
      checkStats(companion.battle.stats, `${path}.battle.stats`);
      for (const [index, skillId] of (companion.battle.skills ?? []).entries()) {
        if (!hasSkill(skillId)) {
          error('companion.battle.skill', `${path}.battle.skills[${index}]`, `伙伴战斗技能不存在：${skillId}`);
        }
      }
    }
  }

  for (const [key, enemy] of Object.entries(content.enemies)) {
    if (enemy.id !== key) {
      warn('enemy.id', `enemies.${key}.id`, '键名与敌人 id 不一致');
    }
    checkStats(enemy.stats, `enemies.${key}.stats`);
    if (enemy.exp < 0 || enemy.gold < 0) {
      error('enemy.reward', `enemies.${key}`, '经验与金币不能为负数');
    }
    for (const action of enemy.actions) {
      if (!hasSkill(action.skillId)) {
        error('enemy.skill', `enemies.${key}.actions`, `敌人技能不存在：${action.skillId}`);
      }
    }
    let previousThreshold: number | undefined;
    for (const [index, phase] of (enemy.phases ?? []).entries()) {
      const path = `enemies.${key}.phases[${index}]`;
      if (!phase.id?.trim()) {
        error('enemy.phase.id', path, '阶段 id 不能为空');
      }
      if (
        phase.hpBelow !== undefined &&
        (!Number.isFinite(phase.hpBelow) || phase.hpBelow < 0 || phase.hpBelow > 1)
      ) {
        error('enemy.phase.hp', `${path}.hpBelow`, '阶段 HP 阈值必须在 0-1 之间');
      } else if (
        phase.hpBelow !== undefined &&
        previousThreshold !== undefined &&
        phase.hpBelow >= previousThreshold
      ) {
        warn('enemy.phase.order', `${path}.hpBelow`, '阶段 HP 阈值应按从高到低排列');
      }
      if (phase.hpBelow !== undefined) {
        previousThreshold = phase.hpBelow;
      }
      for (const action of phase.actions ?? []) {
        if (!hasSkill(action.skillId)) {
          error('enemy.phase.skill', `${path}.actions`, `阶段技能不存在：${action.skillId}`);
        }
        if (!Number.isFinite(action.weight) || action.weight <= 0) {
          error('enemy.phase.weight', `${path}.actions`, '阶段技能权重必须大于 0');
        }
      }
    }
    for (const drop of enemy.drops ?? []) {
      if (!hasItem(drop.itemId)) {
        error('enemy.drop', `enemies.${key}.drops`, `掉落物品不存在：${drop.itemId}`);
      }
    }
    if (options.assets?.enemySpriteExists && !options.assets.enemySpriteExists(enemy.sprite)) {
      warn('asset.sprite', `enemies.${key}.sprite`, `缺少敌人贴图：${enemy.sprite}`);
    }
  }

  // ---------------- 遭遇 / 地图 / 任务 / 商店 ----------------

  for (const [key, encounter] of Object.entries(content.encounters)) {
    if (encounter.id !== key) {
      warn('encounter.id', `encounters.${key}.id`, '键名与遭遇 id 不一致');
    }
    if (encounter.enemies.length === 0) {
      error('encounter.empty', `encounters.${key}.enemies`, '遭遇不能没有敌人');
    }
    for (const enemyId of encounter.enemies) {
      if (!hasEnemy(enemyId)) {
        error('encounter.enemy', `encounters.${key}.enemies`, `敌人不存在：${enemyId}`);
      }
    }
    for (const [index, effect] of (encounter.victoryEffects ?? []).entries()) {
      checkEffect(effect, `encounters.${key}.victoryEffects[${index}]`);
    }
    if (options.assets?.backgroundExists && !options.assets.backgroundExists(encounter.background)) {
      warn('asset.background', `encounters.${key}.background`, `缺少战斗背景：${encounter.background}`);
    }
  }

  for (const [key, map] of Object.entries(content.maps)) {
    if (map.id !== key) {
      warn('map.id', `maps.${key}.id`, '键名与地图 id 不一致');
    }
    if (map.width <= 0 || map.height <= 0) {
      error('map.size', `maps.${key}`, '地图尺寸必须大于 0');
    }
    if (map.encounterRate < 0 || map.encounterRate > 1) {
      error('map.rate', `maps.${key}.encounterRate`, '遇敌率必须在 0-1 之间');
    }
    for (const entry of map.encounters) {
      if (!content.encounters[entry.encounterId]) {
        error('map.encounter', `maps.${key}.encounters`, `遭遇不存在：${entry.encounterId}`);
      }
      if (entry.weight <= 0) {
        error('map.weight', `maps.${key}.encounters`, '遭遇权重必须大于 0');
      }
    }
    if (map.world) {
      if (!Number.isFinite(map.world.x) || !Number.isFinite(map.world.y)) {
        error('map.world', `maps.${key}.world`, '世界地图坐标必须为有限数字');
      }
    }
    if (map.fastTravel) {
      if (!map.fastTravel.name?.trim()) {
        error('map.fastTravel', `maps.${key}.fastTravel.name`, '快速旅行名称不能为空');
      }
      if (!map.fastTravel.spawn?.trim()) {
        error('map.fastTravel', `maps.${key}.fastTravel.spawn`, '快速旅行必须设置出生点');
      }
    }
    if (options.assets?.mapExists && !options.assets.mapExists(key)) {
      warn('asset.map', `maps.${key}`, `缺少地图文件：${key}.json`);
    }
  }

  for (const [key, quest] of Object.entries(content.quests)) {
    if (quest.id !== key) {
      warn('quest.id', `quests.${key}.id`, '键名与任务 id 不一致');
    }
    if (quest.stages.length === 0) {
      error('quest.stages', `quests.${key}.stages`, '任务至少需要一个阶段');
    }
    for (const [index, stage] of quest.stages.entries()) {
      if (stage.requirement) {
        checkRequirement(stage.requirement, `quests.${key}.stages[${index}].requirement`);
      }
      if (stage.marker) {
        const map = content.maps[stage.marker.mapId];
        const markerPath = `quests.${key}.stages[${index}].marker`;
        if (!map) {
          error('quest.marker.map', markerPath, `任务标记地图不存在：${stage.marker.mapId}`);
        } else if (
          !Number.isFinite(stage.marker.x) ||
          !Number.isFinite(stage.marker.y) ||
          stage.marker.x < 0 ||
          stage.marker.y < 0 ||
          stage.marker.x >= map.width ||
          stage.marker.y >= map.height
        ) {
          error(
            'quest.marker.bounds',
            markerPath,
            `任务标记坐标超出地图 ${map.id} 范围（${stage.marker.x}, ${stage.marker.y}）`,
          );
        }
      }
    }
    for (const item of quest.rewards?.items ?? []) {
      if (!hasItem(item.itemId)) {
        error('quest.reward', `quests.${key}.rewards`, `奖励物品不存在：${item.itemId}`);
      }
    }
  }

  for (const [key, shop] of Object.entries(content.shops)) {
    if (shop.id !== key) {
      warn('shop.id', `shops.${key}.id`, '键名与商店 id 不一致');
    }
    const entries: ShopEntry[] = shop.items?.length
      ? shop.items
      : (shop.itemIds ?? []).map((itemId) => ({ itemId }));
    const seen = new Set<string>();
    for (const entry of entries) {
      if (!hasItem(entry.itemId)) {
        error('shop.item', `shops.${key}.items`, `商品不存在：${entry.itemId}`);
      }
      if (seen.has(entry.itemId)) {
        warn('shop.item', `shops.${key}.items`, `商品重复：${entry.itemId}`);
      }
      seen.add(entry.itemId);
      if (entry.price !== undefined && entry.price <= 0) {
        error('shop.price', `shops.${key}.items`, `商品价格必须大于 0：${entry.itemId}`);
      }
      if (entry.stock !== undefined && (!Number.isInteger(entry.stock) || entry.stock < 0)) {
        error('shop.stock', `shops.${key}.items`, `库存必须是非负整数：${entry.itemId}`);
      }
    }
    if (shop.buyMultiplier !== undefined && shop.buyMultiplier <= 0) {
      error('shop.price', `shops.${key}.buyMultiplier`, '购买价格倍率必须大于 0');
    }
    if (shop.sellMultiplier !== undefined && shop.sellMultiplier <= 0) {
      error('shop.price', `shops.${key}.sellMultiplier`, '出售价格倍率必须大于 0');
    }
    if (shop.currencyItemId && !hasItem(shop.currencyItemId)) {
      error('shop.currency', `shops.${key}.currencyItemId`, `货币物品不存在：${shop.currencyItemId}`);
    }
    if (shop.hours !== undefined && !isValidActiveHours(shop.hours)) {
      error(
        'shop.hours',
        `shops.${key}.hours`,
        `营业时间格式无效：${shop.hours}（示例 08:00-20:00）`,
      );
    }
  }

  for (const [key, recipe] of Object.entries(content.recipes ?? {})) {
    if (recipe.id !== key) {
      warn('recipe.id', `recipes.${key}.id`, '键名与配方 id 不一致');
    }
    if (!hasItem(recipe.output.itemId)) {
      error('recipe.output', `recipes.${key}.output`, `产物不存在：${recipe.output.itemId}`);
    }
    if (recipe.output.count <= 0) {
      error('recipe.output.count', `recipes.${key}.output`, '产物数量必须大于 0');
    }
    if ((recipe.gold ?? 0) < 0) {
      error('recipe.gold', `recipes.${key}.gold`, '配方金币消耗不能为负数');
    }
    for (const [index, material] of recipe.materials.entries()) {
      if (!hasItem(material.itemId)) {
        error(
          'recipe.material',
          `recipes.${key}.materials[${index}]`,
          `材料不存在：${material.itemId}`,
        );
      }
      if (material.count <= 0) {
        error(
          'recipe.material.count',
          `recipes.${key}.materials[${index}]`,
          '材料数量必须大于 0',
        );
      }
    }
  }

  for (const [key, def] of Object.entries(content.enhancements ?? {})) {
    if (def.id !== key) {
      warn('enhancement.id', `enhancements.${key}.id`, '键名与强化 id 不一致');
    }
    if (!hasItem(def.sourceItemId)) {
      error(
        'enhancement.source',
        `enhancements.${key}.sourceItemId`,
        `源装备不存在：${def.sourceItemId}`,
      );
    }
    if (!hasItem(def.resultItemId)) {
      error(
        'enhancement.result',
        `enhancements.${key}.resultItemId`,
        `结果装备不存在：${def.resultItemId}`,
      );
    }
    if ((def.gold ?? 0) < 0) {
      error('enhancement.gold', `enhancements.${key}.gold`, '强化金币消耗不能为负数');
    }
    for (const [index, material] of def.materials.entries()) {
      if (!hasItem(material.itemId)) {
        error(
          'enhancement.material',
          `enhancements.${key}.materials[${index}]`,
          `材料不存在：${material.itemId}`,
        );
      }
      if (material.count <= 0) {
        error(
          'enhancement.material.count',
          `enhancements.${key}.materials[${index}]`,
          '材料数量必须大于 0',
        );
      }
    }
  }

  for (const [key, puzzle] of Object.entries(content.puzzles ?? {})) {
    if (puzzle.id !== key) {
      warn('puzzle.id', `puzzles.${key}.id`, '键名与谜题 id 不一致');
    }
    if (puzzle.switches.length === 0) {
      error('puzzle.switches', `puzzles.${key}.switches`, '谜题至少需要一个开关');
    }
    const seen = new Set<string>();
    for (const entry of puzzle.switches) {
      if (seen.has(entry.id)) {
        error('puzzle.switches', `puzzles.${key}.switches`, `开关重复：${entry.id}`);
      }
      seen.add(entry.id);
    }
    if (!puzzle.solvedFlag.trim()) {
      error('puzzle.flag', `puzzles.${key}.solvedFlag`, '完成旗帜不能为空');
    }
    if ((puzzle.rewards?.gold ?? 0) < 0) {
      error('puzzle.gold', `puzzles.${key}.rewards`, '奖励金币不能为负数');
    }
    for (const [index, item] of (puzzle.rewards?.items ?? []).entries()) {
      if (!hasItem(item.itemId)) {
        error(
          'puzzle.reward',
          `puzzles.${key}.rewards.items[${index}]`,
          `奖励物品不存在：${item.itemId}`,
        );
      }
      if (item.count <= 0) {
        error(
          'puzzle.reward.count',
          `puzzles.${key}.rewards.items[${index}]`,
          '奖励数量必须大于 0',
        );
      }
    }
  }

  // ---------------- 对话 / 成就 ----------------

  for (const [key, dialogue] of Object.entries(content.dialogues)) {
    if (dialogue.id !== key) {
      warn('dialogue.id', `dialogues.${key}.id`, '键名与对话 id 不一致');
    }
    if (!dialogue.nodes[dialogue.entry]) {
      error('dialogue.entry', `dialogues.${key}.entry`, `入口节点不存在：${dialogue.entry}`);
    }
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      const path = `dialogues.${key}.nodes.${nodeId}`;
      if (node.next && !dialogue.nodes[node.next]) {
        error('dialogue.next', path, `next 节点不存在：${node.next}`);
      }
      if (node.fallback && !dialogue.nodes[node.fallback]) {
        error('dialogue.fallback', path, `fallback 节点不存在：${node.fallback}`);
      }
      if (node.condition) {
        checkCondition(node.condition, `${path}.condition`);
      }
      for (const [index, effect] of (node.effects ?? []).entries()) {
        checkEffect(effect, `${path}.effects[${index}]`);
      }
      if (node.portrait && options.assets?.portraitExists && !options.assets.portraitExists(node.portrait)) {
        warn('asset.portrait', `${path}.portrait`, `缺少立绘：${node.portrait}`);
      }
      for (const [index, choice] of (node.choices ?? []).entries()) {
        if (choice.next && !dialogue.nodes[choice.next]) {
          error('dialogue.choice.next', `${path}.choices[${index}]`, `选项目标节点不存在：${choice.next}`);
        }
        if (choice.condition) {
          checkCondition(choice.condition, `${path}.choices[${index}].condition`);
        }
        for (const [effectIndex, effect] of (choice.effects ?? []).entries()) {
          checkEffect(effect, `${path}.choices[${index}].effects[${effectIndex}]`);
        }
      }
    }
  }

  for (const [index, achievement] of content.achievements.entries()) {
    checkAchievementCondition(achievement.condition, `achievements[${index}].condition`);
    if (
      achievement.icon &&
      options.assets?.iconExists &&
      !options.assets.iconExists(achievement.icon)
    ) {
      warn('asset.icon', `achievements[${index}].icon`, `缺少成就图标：${achievement.icon}`);
    }
  }

  // ---------------- 剧情演出（Cutscene） ----------------

  const knownFlags = new Set(buildContentReferences(content).flags);
  const checkCutsceneTrigger = (
    trigger: CutsceneTriggerDef,
    path: string,
  ): void => {
    if (!trigger || typeof trigger !== 'object') {
      error('cutscene.trigger', path, '剧情演出触发器格式无效');
      return;
    }
    switch (trigger.type) {
      case 'flag':
        if (!trigger.flag?.trim()) {
          error('cutscene.trigger.flag', path, '旗帜触发器缺少 flag');
        } else if (!knownFlags.has(trigger.flag)) {
          warn(
            'cutscene.trigger.flag',
            path,
            `旗帜触发器引用了未在内容包中出现的旗帜：${trigger.flag}`,
          );
        }
        break;
      case 'achievement':
        if (!trigger.achievementId?.trim()) {
          error('cutscene.trigger.achievement', path, '成就触发器缺少 achievementId');
        } else if (
          !content.achievements.some((entry) => entry.id === trigger.achievementId)
        ) {
          error(
            'cutscene.trigger.achievement',
            path,
            `成就触发器引用了不存在的成就：${trigger.achievementId}`,
          );
        }
        break;
      case 'enter-map':
        if (!trigger.mapId?.trim()) {
          error('cutscene.trigger.map', path, '地图触发器缺少 mapId');
        } else if (!hasMap(trigger.mapId)) {
          error(
            'cutscene.trigger.map',
            path,
            `地图触发器引用了不存在的地图：${trigger.mapId}`,
          );
        }
        break;
      case 'manual':
        break;
      default:
        error('cutscene.trigger', path, '未知的剧情演出触发器类型');
    }
  };

  const checkDuration = (
    value: number | undefined,
    path: string,
    label: string,
  ): void => {
    if (
      value !== undefined &&
      (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    ) {
      error('cutscene.duration', path, `${label}必须是非负有限数字`);
    }
  };

  const checkCutsceneStep = (
    step: CutsceneStepDef,
    path: string,
  ): void => {
    if (!step || typeof step !== 'object') {
      error('cutscene.step', path, '剧情演出步骤格式无效');
      return;
    }
    if (step.skippable !== undefined && typeof step.skippable !== 'boolean') {
      error('cutscene.step', `${path}.skippable`, 'skippable 必须是布尔值');
    }
    for (const [effectIndex, effect] of (step.effects ?? []).entries()) {
      checkEffect(effect, `${path}.effects[${effectIndex}]`);
    }
    switch (step.type) {
      case 'video':
        if (!step.src?.trim()) {
          error('cutscene.video', `${path}.src`, '视频步骤缺少 src');
        } else if (
          options.assets?.cutsceneVideoExists &&
          !options.assets.cutsceneVideoExists(step.src)
        ) {
          warn('asset.video', `${path}.src`, `缺少剧情视频资源：${step.src}`);
        }
        if (
          step.volume !== undefined &&
          (typeof step.volume !== 'number' ||
            !Number.isFinite(step.volume) ||
            step.volume < 0 ||
            step.volume > 1)
        ) {
          error('cutscene.video', `${path}.volume`, '视频音量必须在 0-1 之间');
        }
        checkDuration(step.fallbackDuration, `${path}.fallbackDuration`, '兜底停留时间');
        break;
      case 'image':
        if (!step.src?.trim()) {
          error('cutscene.image', `${path}.src`, '图片步骤缺少 src');
        } else if (
          options.assets?.cutsceneImageExists &&
          !options.assets.cutsceneImageExists(step.src)
        ) {
          warn('asset.image', `${path}.src`, `缺少剧情图片资源：${step.src}`);
        }
        if (step.fit !== undefined && step.fit !== 'cover' && step.fit !== 'contain') {
          error('cutscene.image', `${path}.fit`, '图片 fit 只能是 cover 或 contain');
        }
        checkDuration(step.duration, `${path}.duration`, '图片时长');
        break;
      case 'text':
        if (!step.text?.trim()) {
          error('cutscene.text', `${path}.text`, '文本步骤内容不能为空');
        }
        checkDuration(step.duration, `${path}.duration`, '文本时长');
        break;
      case 'wait':
        if (
          typeof step.duration !== 'number' ||
          !Number.isFinite(step.duration) ||
          step.duration < 0
        ) {
          error('cutscene.wait', `${path}.duration`, '等待步骤需要非负有限 duration');
        }
        break;
      case 'fade':
        checkDuration(step.duration, `${path}.duration`, '淡入淡出时长');
        if (
          step.direction !== undefined &&
          step.direction !== 'in' &&
          step.direction !== 'out'
        ) {
          error('cutscene.fade', `${path}.direction`, 'fade.direction 只能是 in 或 out');
        }
        break;
      case 'flash':
        checkDuration(step.duration, `${path}.duration`, '闪光时长');
        break;
      case 'command':
        if (!step.command?.trim()) {
          error('cutscene.command', `${path}.command`, '命令步骤缺少 command');
        }
        if (
          step.args !== undefined &&
          (typeof step.args !== 'object' || step.args === null || Array.isArray(step.args))
        ) {
          error('cutscene.command', `${path}.args`, 'command.args 必须是对象');
        }
        break;
      default:
        error('cutscene.step', `${path}.type`, '未知的剧情演出步骤类型');
    }
  };

  const checkCutscene = (cutsceneId: string, def: CutsceneDef): void => {
    const path = `cutscenes.${cutsceneId}`;
    if (!def || typeof def !== 'object') {
      error('cutscene.def', path, '剧情演出定义格式无效');
      return;
    }
    if (def.id !== cutsceneId) {
      warn('cutscene.id', `${path}.id`, '键名与剧情演出 id 不一致');
    }
    if (def.title !== undefined && typeof def.title !== 'string') {
      error('cutscene.title', `${path}.title`, 'title 必须是字符串');
    }
    if (def.once !== undefined && typeof def.once !== 'boolean') {
      error('cutscene.once', `${path}.once`, 'once 必须是布尔值');
    }
    if (def.skippable !== undefined && typeof def.skippable !== 'boolean') {
      error('cutscene.skippable', `${path}.skippable`, 'skippable 必须是布尔值');
    }
    if (!Array.isArray(def.steps) || def.steps.length === 0) {
      error('cutscene.steps', `${path}.steps`, '剧情演出至少需要一个步骤');
    } else {
      def.steps.forEach((step, index) => checkCutsceneStep(step, `${path}.steps[${index}]`));
    }
    if (def.triggers !== undefined) {
      if (!Array.isArray(def.triggers)) {
        error('cutscene.triggers', `${path}.triggers`, 'triggers 必须是数组');
      } else {
        def.triggers.forEach((trigger, index) =>
          checkCutsceneTrigger(trigger, `${path}.triggers[${index}]`),
        );
      }
    }
  };

  for (const [cutsceneId, def] of Object.entries(content.cutscenes ?? {})) {
    checkCutscene(cutsceneId, def);
  }

  for (const [miniGameId, def] of Object.entries(content.miniGames ?? {})) {
    const path = `miniGames.${miniGameId}`;
    if (!def || typeof def !== 'object') {
      error('miniGame.def', path, '小游戏定义格式无效');
      continue;
    }
    if (def.id !== miniGameId) {
      warn('miniGame.id', `${path}.id`, '键名与小游戏 id 不一致');
    }
    if (typeof def.name !== 'string' || !def.name.trim()) {
      error('miniGame.name', `${path}.name`, '小游戏名称不能为空');
    }
    if (typeof def.kind !== 'string' || !def.kind.trim()) {
      error('miniGame.kind', `${path}.kind`, '小游戏类型不能为空');
    }
    if (
      !def.config ||
      typeof def.config !== 'object' ||
      Array.isArray(def.config)
    ) {
      error('miniGame.config', `${path}.config`, '小游戏 config 必须是对象');
    }
    if (
      def.requiresFlag !== undefined &&
      (typeof def.requiresFlag !== 'string' || !def.requiresFlag.trim())
    ) {
      error('miniGame.flag', `${path}.requiresFlag`, 'requiresFlag 必须是非空字符串');
    }
    if (def.cost) {
      if (
        def.cost.gold !== undefined &&
        (typeof def.cost.gold !== 'number' ||
          !Number.isFinite(def.cost.gold) ||
          def.cost.gold < 0)
      ) {
        error('miniGame.cost', `${path}.cost.gold`, '小游戏金币消耗不能为负数');
      }
      if (def.cost.itemId !== undefined) {
        if (typeof def.cost.itemId !== 'string' || !def.cost.itemId.trim()) {
          error('miniGame.cost', `${path}.cost.itemId`, '小游戏消耗物品不能为空');
        } else if (!hasItem(def.cost.itemId)) {
          error(
            'miniGame.cost',
            `${path}.cost.itemId`,
            `小游戏消耗物品不存在：${def.cost.itemId}`,
          );
        }
        if (
          def.cost.count !== undefined &&
          (!Number.isInteger(def.cost.count) || def.cost.count <= 0)
        ) {
          error('miniGame.cost', `${path}.cost.count`, '小游戏消耗物品数量必须是正整数');
        }
      }
    }
    const validator =
      typeof def.kind === 'string'
        ? options.miniGameConfigValidators?.[def.kind]
        : undefined;
    if (
      validator &&
      def.config &&
      typeof def.config === 'object' &&
      !Array.isArray(def.config)
    ) {
      for (const issue of validator(def.config, { hasItem })) {
        const issuePath = issue.path
          ? `${path}.config.${issue.path}`
          : `${path}.config`;
        if (issue.severity === 'error') {
          error('miniGame.config', issuePath, issue.message);
        } else {
          warn('miniGame.config', issuePath, issue.message);
        }
      }
    }
  }

  return issues;
}
