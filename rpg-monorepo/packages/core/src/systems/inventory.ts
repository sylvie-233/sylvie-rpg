import type {
  EquipmentSlot,
  GameState,
  InventoryEntryView,
  ItemDef,
  PartyMemberState,
} from '@sylvie/types';

import { getItem } from '../data/items';

const KIND_ORDER: Record<ItemDef['kind'], number> = {
  consumable: 0,
  weapon: 1,
  armor: 2,
  accessory: 3,
  key: 4,
  material: 5,
};

export function countItem(state: GameState, itemId: string): number {
  return state.inventory.find((stack) => stack.itemId === itemId)?.count ?? 0;
}

export function hasItem(state: GameState, itemId: string, count = 1): boolean {
  return countItem(state, itemId) >= count;
}

export function addItem(state: GameState, itemId: string, count: number): boolean {
  if (count <= 0 || !getItem(itemId)) {
    return false;
  }
  const stack = state.inventory.find((entry) => entry.itemId === itemId);
  if (stack) {
    stack.count += count;
  } else {
    state.inventory.push({ itemId, count });
  }
  return true;
}

export function removeItem(state: GameState, itemId: string, count: number): boolean {
  if (count <= 0) {
    return true;
  }
  const stack = state.inventory.find((entry) => entry.itemId === itemId);
  if (!stack || stack.count < count) {
    return false;
  }
  stack.count -= count;
  if (stack.count <= 0) {
    state.inventory = state.inventory.filter((entry) => entry !== stack);
  }
  return true;
}

export function equippedCount(state: GameState, itemId: string): number {
  let count = 0;
  for (const member of state.party) {
    if (
      member.equipment.weapon === itemId ||
      member.equipment.armor === itemId ||
      member.equipment.accessory === itemId
    ) {
      count += 1;
    }
  }
  return count;
}

/** 可自由使用/出售的数量（扣除已装备） */
export function freeCount(state: GameState, itemId: string): number {
  return Math.max(0, countItem(state, itemId) - equippedCount(state, itemId));
}

export function inventoryEntries(state: GameState): InventoryEntryView[] {
  return state.inventory
    .map((stack) => {
      const item = getItem(stack.itemId);
      if (!item) {
        return null;
      }
      return {
        item,
        count: stack.count,
        equippedCount: equippedCount(state, stack.itemId),
      };
    })
    .filter((entry): entry is InventoryEntryView => entry !== null)
    .sort((a, b) => {
      const kindDiff = KIND_ORDER[a.item.kind] - KIND_ORDER[b.item.kind];
      return kindDiff !== 0 ? kindDiff : a.item.name.localeCompare(b.item.name, 'zh-CN');
    });
}

export function findMember(state: GameState, memberId: string): PartyMemberState | undefined {
  return state.party.find((member) => member.id === memberId);
}

export function slotOfItem(item: ItemDef): EquipmentSlot | null {
  if (item.kind === 'weapon' || item.kind === 'armor' || item.kind === 'accessory') {
    return item.kind;
  }
  return null;
}

export function canEquip(state: GameState, memberId: string, slot: EquipmentSlot, itemId: string): boolean {
  const member = findMember(state, memberId);
  const item = getItem(itemId);
  if (!member || !item || slotOfItem(item) !== slot) {
    return false;
  }
  if (member.equipment[slot] === itemId) {
    return true;
  }
  return countItem(state, itemId) > equippedCount(state, itemId);
}

/** 装备 / 卸下；返回是否成功 */
export function equip(
  state: GameState,
  memberId: string,
  slot: EquipmentSlot,
  itemId: string | null,
): boolean {
  const member = findMember(state, memberId);
  if (!member) {
    return false;
  }
  if (itemId === null) {
    member.equipment[slot] = null;
    return true;
  }
  if (!canEquip(state, memberId, slot, itemId)) {
    return false;
  }
  member.equipment[slot] = itemId;
  return true;
}
