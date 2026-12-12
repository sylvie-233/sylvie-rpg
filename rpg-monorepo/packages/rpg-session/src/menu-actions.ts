import type { EquipmentSlot, GameState, RpgContentPack } from '@sylvie/types';
import {
  chooseQuickItemTarget,
  craftRecipe,
  recipeUnlockHint,
} from '@sylvie/rpg-items';
import type { CraftingContext } from '@sylvie/rpg-items';
import {
  createSkillTreeState,
  respecSkillTree,
  skillTreeSpentPoints,
  unlockSkillNode,
} from '@sylvie/rpg-progression';

import {
  addItem,
  countItem,
  equip,
  findMember,
  freeCount,
  removeItem,
} from './adapters/inventory';
import { memberStats } from './adapters/stats';
import type { SessionNotify } from './shop-actions';

export interface MenuActionInput {
  content: RpgContentPack;
  state: GameState;
  notify: SessionNotify;
}

export function useFieldItem(
  input: MenuActionInput & { itemId: string; memberId: string },
): void {
  const { content, state, itemId, memberId, notify } = input;
  const item = content.items[itemId];
  const member = findMember(state, memberId);
  if (!item || !member) {
    return;
  }
  if (!item.usableInField) {
    notify('这个道具无法在战斗外使用。', 'warning');
    return;
  }
  const stats = memberStats(content, member);
  const wasDead = member.hp <= 0;
  if (wasDead && (item.reviveRatio === undefined || item.reviveRatio <= 0)) {
    notify('需要能够复活的道具。', 'warning');
    return;
  }
  if (
    !wasDead &&
    item.reviveRatio !== undefined &&
    item.reviveRatio > 0 &&
    item.healHp === undefined &&
    item.healMp === undefined &&
    !item.curePoison
  ) {
    notify('该角色没有倒下，不需要复活。', 'warning');
    return;
  }

  let changed = false;
  if (wasDead) {
    member.hp = Math.max(1, Math.round(stats.maxHp * (item.reviveRatio ?? 0.5)));
    changed = true;
  }
  if (item.healHp && member.hp < stats.maxHp) {
    member.hp = Math.min(stats.maxHp, member.hp + item.healHp);
    changed = true;
  }
  if (item.healMp && member.mp < stats.maxMp) {
    member.mp = Math.min(stats.maxMp, member.mp + item.healMp);
    changed = true;
  }
  const cures = item.curesStatuses ?? (item.curePoison ? ['poison'] : []);
  if (cures.length > 0 && member.statuses && member.statuses.length > 0) {
    const next = member.statuses.filter((status) => !cures.includes(status.id));
    if (next.length !== member.statuses.length) {
      member.statuses = next.length > 0 ? next : undefined;
      changed = true;
    }
  }
  if (!changed) {
    notify('现在使用没有效果。', 'warning');
    return;
  }
  removeItem(state, itemId, 1);
  notify(`使用了「${item.name}」。`, 'success');
}

export function useQuickItem(
  input: MenuActionInput & { itemId: string },
): void {
  const { content, state, itemId, notify } = input;
  const item = content.items[itemId];
  if (!item) {
    return;
  }
  const members = [...state.party, ...state.reserve].map((member) => {
    const stats = memberStats(content, member);
    return {
      id: member.id,
      hp: member.hp,
      mp: member.mp,
      maxHp: stats.maxHp,
      maxMp: stats.maxMp,
    };
  });
  const targetId = chooseQuickItemTarget(members, item);
  if (targetId) {
    useFieldItem({ content, state, itemId, memberId: targetId, notify });
  }
}

export function equipFieldItem(
  input: MenuActionInput & {
    memberId: string;
    slot: EquipmentSlot;
    itemId: string | null;
  },
): void {
  const { content, state, memberId, slot, itemId, notify } = input;
  const member = findMember(state, memberId);
  if (!member) {
    return;
  }
  if (!equip(state, content, memberId, slot, itemId)) {
    notify('无法装备该物品。', 'warning');
    return;
  }
  const stats = memberStats(content, member);
  member.hp = Math.min(member.hp, stats.maxHp);
  member.mp = Math.min(member.mp, stats.maxMp);
  if (itemId) {
    const item = content.items[itemId];
    notify(`装备了「${item?.name ?? itemId}」。`, 'success');
  } else {
    notify('卸下了装备。', 'info');
  }
}

export function unlockMemberSkill(
  input: MenuActionInput & { memberId: string; nodeId: string },
): void {
  const { content, state, memberId, nodeId, notify } = input;
  const member = findMember(state, memberId);
  const tree = content.skillTrees?.[memberId];
  if (!member || !tree) {
    return;
  }
  member.skillTree ??= createSkillTreeState(0);
  const result = unlockSkillNode(tree, member.skillTree, nodeId);
  if (!result.ok) {
    const reason =
      result.reason === 'max'
        ? '该天赋已满级。'
        : result.reason === 'points'
          ? '天赋点不足。'
          : result.reason === 'requires'
            ? '前置天赋尚未满足。'
            : '无法解锁该天赋。';
    notify(reason, 'warning');
    return;
  }
  member.skillTree = result.state;
  const stats = memberStats(content, member);
  member.hp = Math.min(member.hp, stats.maxHp);
  member.mp = Math.min(member.mp, stats.maxMp);
  notify(`解锁天赋「${tree.nodes[nodeId]?.name ?? nodeId}」。`, 'success');
}

export function respecMemberSkill(
  input: MenuActionInput & { memberId: string },
): void {
  const { content, state, memberId, notify } = input;
  const member = findMember(state, memberId);
  const tree = content.skillTrees?.[memberId];
  if (!member || !tree || !member.skillTree) {
    return;
  }
  const refunded = skillTreeSpentPoints(tree, member.skillTree);
  if (refunded <= 0) {
    notify('还没有投入天赋点。', 'info');
    return;
  }
  member.skillTree = respecSkillTree(tree, member.skillTree);
  const stats = memberStats(content, member);
  member.hp = Math.min(member.hp, stats.maxHp);
  member.mp = Math.min(member.mp, stats.maxMp);
  notify(`已重置天赋，返还 ${refunded} 点。`, 'info');
}

/** 合成/强化共用的背包与金币上下文 */
export function craftingContext(
  content: RpgContentPack,
  state: GameState,
): CraftingContext {
  return {
    countItem: (itemId) => countItem(state, itemId),
    freeCount: (itemId) => freeCount(state, itemId),
    addItem: (itemId, count) => addItem(state, content, itemId, count),
    removeItem: (itemId, count) => removeItem(state, itemId, count),
    getGold: () => state.gold,
    spendGold: (amount) => {
      if (state.gold < amount) {
        return false;
      }
      state.gold -= amount;
      return true;
    },
    addGold: (amount) => {
      state.gold += amount;
    },
  };
}

export function craftFromRecipe(
  input: MenuActionInput & { recipeId: string; now: number },
): void {
  const { content, state, recipeId, notify, now } = input;
  const recipe = content.recipes?.[recipeId];
  if (!recipe) {
    return;
  }
  const unlockHint = recipeUnlockHint(recipe, {
    hasFlag: (flag) => Boolean(state.flags[flag]),
    leaderLevel: state.party[0]?.level ?? 1,
  });
  if (unlockHint) {
    notify(unlockHint, 'warning');
    return;
  }
  const result = craftRecipe(recipe, craftingContext(content, state));
  if (!result.ok) {
    notify(
      result.failure === 'gold' ? '金币不足，无法制作。' : '材料不足，无法制作。',
      'warning',
    );
    return;
  }
  const output = content.items[recipe.output.itemId];
  state.updatedAt = now;
  notify(
    `制作了「${output?.name ?? recipe.output.itemId}」×${Math.max(
      1,
      recipe.output.count,
    )}。`,
    'success',
  );
}
