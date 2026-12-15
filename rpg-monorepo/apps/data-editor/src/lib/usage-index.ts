import type {
  AchievementCondition,
  AchievementDef,
  DialogueCondition,
  GameEffect,
  RpgContentPack,
} from '@sylvie/types';

import type { TableKind } from './table-model';

export type UsageEditor = 'quest' | 'achievement' | 'dialogue' | 'map' | 'cutscene';

export interface DataUsage {
  /** 展示给使用者的引用说明 */
  label: string;
  /** 需要跳转的编辑器 */
  editor?: UsageEditor;
  /** 目标实体 id；含义由 editor 决定 */
  targetId?: string;
  /** 地图编辑器需要的额外参数 */
  mapId?: string;
  /** 对话编辑器需要的节点参数 */
  nodeId?: string;
}

export type DataUsageIndex = Record<TableKind, Record<string, DataUsage[]>>;

export interface MapChestUsage {
  mapId: string;
  mapName: string;
  objectName: string;
  itemId: string;
}

function push(
  index: DataUsageIndex,
  kind: TableKind,
  id: string,
  usage: DataUsage,
): void {
  (index[kind][id] ??= []).push(usage);
}

function visitAchievementCondition(
  index: DataUsageIndex,
  condition: AchievementCondition,
  achievement: AchievementDef,
): void {
  if (condition.type === 'item') {
    push(index, 'items', condition.itemId, {
      label: `成就「${achievement.title}」持有条件`,
      editor: 'achievement',
      targetId: achievement.id,
    });
  } else if (condition.type === 'kill') {
    push(index, 'enemies', condition.enemyId, {
      label: `成就「${achievement.title}」击杀条件`,
      editor: 'achievement',
      targetId: achievement.id,
    });
  } else if (condition.type === 'all' || condition.type === 'any') {
    for (const child of condition.conditions) {
      visitAchievementCondition(index, child, achievement);
    }
  }
}

function visitDialogueCondition(
  index: DataUsageIndex,
  condition: DialogueCondition | undefined,
  dialogueId: string,
  nodeId: string,
): void {
  if (!condition) {
    return;
  }
  if (condition.itemId) {
    push(index, 'items', condition.itemId, {
      label: `对话「${dialogueId}」节点「${nodeId}」条件`,
      editor: 'dialogue',
      targetId: dialogueId,
      nodeId,
    });
  }
  if (condition.killEnemyId) {
    push(index, 'enemies', condition.killEnemyId, {
      label: `对话「${dialogueId}」节点「${nodeId}」击杀条件`,
      editor: 'dialogue',
      targetId: dialogueId,
      nodeId,
    });
  }
  if (Array.isArray(condition.anyOf)) {
    for (const child of condition.anyOf) {
      visitDialogueCondition(index, child, dialogueId, nodeId);
    }
  }
}

function visitDialogueEffect(
  index: DataUsageIndex,
  effect: GameEffect,
  dialogueId: string,
  nodeId: string,
): void {
  if (effect.type === 'giveItem' || effect.type === 'takeItem') {
    push(index, 'items', effect.itemId, {
      label: `对话「${dialogueId}」节点「${nodeId}」${
        effect.type === 'giveItem' ? '给予物品' : '收取物品'
      }`,
      editor: 'dialogue',
      targetId: dialogueId,
      nodeId,
    });
  }
  if (effect.type === 'openShop') {
    push(index, 'shops', effect.shopId, {
      label: `对话「${dialogueId}」节点「${nodeId}」打开商店`,
      editor: 'dialogue',
      targetId: dialogueId,
      nodeId,
    });
  }
}

function visitVictoryEffect(
  index: DataUsageIndex,
  effect: GameEffect,
  encounterId: string,
): void {
  if (effect.type === 'giveItem' || effect.type === 'takeItem') {
    push(index, 'items', effect.itemId, {
      label: `遭遇「${encounterId}」胜利${effect.type === 'giveItem' ? '奖励' : '扣除'}`,
    });
  }
}

function visitCutsceneEffect(
  index: DataUsageIndex,
  effect: GameEffect,
  cutsceneId: string,
  stepIndex: number,
): void {
  const labelSuffix = `步骤 ${stepIndex + 1}`;
  if (effect.type === 'giveItem' || effect.type === 'takeItem') {
    push(index, 'items', effect.itemId, {
      label: `演出「${cutsceneId}」${labelSuffix}${effect.type === 'giveItem' ? '给予物品' : '扣除物品'}`,
      editor: 'cutscene',
      targetId: cutsceneId,
    });
  } else if (effect.type === 'openShop') {
    push(index, 'shops', effect.shopId, {
      label: `演出「${cutsceneId}」${labelSuffix}打开商店`,
      editor: 'cutscene',
      targetId: cutsceneId,
    });
  }
}

/**
 * 汇总物品 / 技能 / 敌人在当前内容包中的全部引用位置。
 * 纯函数，便于测试；地图宝箱由调用方先扫描成 MapChestUsage。
 */
export function buildDataUsageIndex(
  content: RpgContentPack,
  mapChests: MapChestUsage[] = [],
): DataUsageIndex {
  const index: DataUsageIndex = { items: {}, skills: {}, enemies: {}, shops: {}, recipes: {} };

  for (const [indexInParty, entry] of (content.initial.inventory ?? []).entries()) {
    push(index, 'items', entry.itemId, {
      label: `初始背包第 ${indexInParty + 1} 格`,
    });
  }
  for (const character of Object.values(content.characters)) {
    for (const [slot, itemId] of Object.entries(character.initialEquipment)) {
      if (itemId) {
        push(index, 'items', itemId, {
          label: `角色「${character.name}」初始 ${slot}`,
        });
      }
    }
    for (const entry of character.skills) {
      push(index, 'skills', entry.skillId, {
        label: `角色「${character.name}」Lv.${entry.level} 技能`,
      });
    }
  }

  for (const shop of Object.values(content.shops)) {
    for (const entry of shop.items ?? []) {
      push(index, 'items', entry.itemId, { label: `商店「${shop.name}」货单` });
    }
    for (const itemId of shop.itemIds ?? []) {
      push(index, 'items', itemId, { label: `商店「${shop.name}」货单` });
    }
    if (shop.currencyItemId) {
      push(index, 'items', shop.currencyItemId, {
        label: `商店「${shop.name}」特殊货币`,
      });
    }
  }

  for (const companion of Object.values(content.companions ?? {})) {
    if (companion.unlockItemId) {
      push(index, 'items', companion.unlockItemId, {
        label: `伙伴「${companion.name}」解锁条件`,
      });
    }
    if (companion.favoriteItemId) {
      push(index, 'items', companion.favoriteItemId, {
        label: `伙伴「${companion.name}」偏好物品`,
      });
    }
    for (const skillId of companion.battle?.skills ?? []) {
      push(index, 'skills', skillId, {
        label: `伙伴「${companion.name}」参战技能`,
      });
    }
  }

  for (const itemSet of Object.values(content.itemSets ?? {})) {
    for (const itemId of itemSet.members ?? []) {
      push(index, 'items', itemId, {
        label: `套装「${itemSet.name}」成员`,
      });
    }
  }

  for (const enemy of Object.values(content.enemies)) {
    for (const action of enemy.actions) {
      push(index, 'skills', action.skillId, {
        label: `敌人「${enemy.name}」行动`,
      });
    }
    for (const phase of enemy.phases ?? []) {
      for (const action of phase.actions ?? []) {
        push(index, 'skills', action.skillId, {
          label: `敌人「${enemy.name}」阶段「${phase.name ?? phase.id}」`,
        });
      }
    }
    for (const drop of enemy.drops ?? []) {
      push(index, 'items', drop.itemId, {
        label: `敌人「${enemy.name}」掉落`,
      });
    }
  }

  for (const [questId, quest] of Object.entries(content.quests)) {
    quest.stages.forEach((stage, stageIndex) => {
      const requirement = stage.requirement;
      if (!requirement) {
        return;
      }
      if (requirement.type === 'item') {
        push(index, 'items', requirement.itemId, {
          label: `任务「${quest.title}」阶段 ${stageIndex + 1} 目标`,
          editor: 'quest',
          targetId: questId,
        });
      } else if (requirement.type === 'kill') {
        push(index, 'enemies', requirement.enemyId, {
          label: `任务「${quest.title}」阶段 ${stageIndex + 1} 目标`,
          editor: 'quest',
          targetId: questId,
        });
      }
    });
    for (const item of quest.rewards?.items ?? []) {
      push(index, 'items', item.itemId, {
        label: `任务「${quest.title}」奖励`,
        editor: 'quest',
        targetId: questId,
      });
    }
  }

  for (const achievement of content.achievements) {
    visitAchievementCondition(index, achievement.condition, achievement);
  }

  for (const recipe of Object.values(content.recipes ?? {})) {
    push(index, 'items', recipe.output.itemId, {
      label: `配方「${recipe.name}」产物`,
    });
    for (const material of recipe.materials) {
      push(index, 'items', material.itemId, {
        label: `配方「${recipe.name}」材料`,
      });
    }
  }

  for (const enhancement of Object.values(content.enhancements ?? {})) {
    push(index, 'items', enhancement.sourceItemId, {
      label: `强化「${enhancement.name}」源装备`,
    });
    push(index, 'items', enhancement.resultItemId, {
      label: `强化「${enhancement.name}」结果装备`,
    });
    for (const material of enhancement.materials) {
      push(index, 'items', material.itemId, {
        label: `强化「${enhancement.name}」材料`,
      });
    }
  }

  for (const puzzle of Object.values(content.puzzles ?? {})) {
    for (const item of puzzle.rewards?.items ?? []) {
      push(index, 'items', item.itemId, {
        label: `机关「${puzzle.name}」奖励`,
      });
    }
  }

  for (const [dialogueId, dialogue] of Object.entries(content.dialogues)) {
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      visitDialogueCondition(index, node.condition, dialogueId, nodeId);
      for (const effect of node.effects ?? []) {
        visitDialogueEffect(index, effect, dialogueId, nodeId);
      }
      for (const choice of node.choices ?? []) {
        visitDialogueCondition(index, choice.condition, dialogueId, nodeId);
        for (const effect of choice.effects ?? []) {
          visitDialogueEffect(index, effect, dialogueId, nodeId);
        }
      }
    }
  }

  for (const tree of Object.values(content.skillTrees ?? {})) {
    for (const node of Object.values(tree.nodes)) {
      if (node.grantSkillId) {
        push(index, 'skills', node.grantSkillId, {
          label: `天赋树「${tree.name}」节点「${node.name}」`,
        });
      }
    }
  }

  for (const encounter of Object.values(content.encounters)) {
    for (const enemyId of encounter.enemies) {
      push(index, 'enemies', enemyId, {
        label: `遭遇「${encounter.id}」`,
      });
    }
    for (const effect of encounter.victoryEffects ?? []) {
      visitVictoryEffect(index, effect, encounter.id);
    }
  }

  for (const [cutsceneKey, cutscene] of Object.entries(content.cutscenes ?? {})) {
    const cutsceneId = cutscene.id || cutsceneKey;
    cutscene.steps.forEach((step, stepIndex) => {
      for (const effect of step.effects ?? []) {
        visitCutsceneEffect(index, effect, cutsceneId, stepIndex);
      }
    });
  }

  for (const chest of mapChests) {
    push(index, 'items', chest.itemId, {
      label: `地图「${chest.mapName}」宝箱「${chest.objectName}」`,
      editor: 'map',
      targetId: chest.objectName,
      mapId: chest.mapId,
    });
  }

  return index;
}
