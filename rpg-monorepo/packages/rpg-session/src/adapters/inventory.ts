import type {
  EquipmentSlot,
  GameState,
  InventoryEntryView,
  ItemDef,
  PartyMemberState,
  RpgContentPack,
} from '@sylvie/types';
import {
  addItem as addStack,
  buildInventoryView,
  countItem as countStack,
  freeCount as freeStackCount,
  hasItem as hasStack,
  removeItem as removeStack,
} from '@sylvie/rpg-items';

const KIND_ORDER: Record<ItemDef['kind'], number> = {
  consumable: 0,
  weapon: 1,
  armor: 2,
  accessory: 3,
  key: 4,
  material: 5,
  fish: 6,
};

export function countItem(state: GameState, itemId: string): number {
  return countStack(state.inventory, itemId);
}

export function hasItem(state: GameState, itemId: string, count = 1): boolean {
  return hasStack(state.inventory, itemId, count);
}

export function addItem(
  state: GameState,
  content: RpgContentPack,
  itemId: string,
  count: number,
): boolean {
  if (count <= 0 || !content.items[itemId]) {
    return false;
  }
  return addStack(state.inventory, itemId, count);
}

export function removeItem(state: GameState, itemId: string, count: number): boolean {
  return removeStack(state.inventory, itemId, count);
}

export function equippedCount(state: GameState, itemId: string): number {
  let count = 0;
  for (const member of [...state.party, ...(state.reserve ?? [])]) {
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

export function freeCount(state: GameState, itemId: string): number {
  return freeStackCount(countItem(state, itemId), equippedCount(state, itemId));
}

export function inventoryEntries(
  state: GameState,
  content: RpgContentPack,
): InventoryEntryView[] {
  return buildInventoryView(
    state.inventory,
    (itemId) => content.items[itemId],
    (itemId) => equippedCount(state, itemId),
    (a, b) => {
      const kindDiff = KIND_ORDER[a.item.kind] - KIND_ORDER[b.item.kind];
      return kindDiff !== 0 ? kindDiff : a.item.name.localeCompare(b.item.name, 'zh-CN');
    },
  );
}

export function findMember(state: GameState, memberId: string): PartyMemberState | undefined {
  return (
    state.party.find((member) => member.id === memberId) ??
    state.reserve?.find((member) => member.id === memberId)
  );
}

export function slotOfItem(item: ItemDef): EquipmentSlot | null {
  if (item.kind === 'weapon' || item.kind === 'armor' || item.kind === 'accessory') {
    return item.kind;
  }
  return null;
}

export function canEquip(
  state: GameState,
  content: RpgContentPack,
  memberId: string,
  slot: EquipmentSlot,
  itemId: string,
): boolean {
  const member = findMember(state, memberId);
  const item = content.items[itemId];
  if (!member || !item || slotOfItem(item) !== slot) {
    return false;
  }
  if (member.equipment[slot] === itemId) {
    return true;
  }
  return countItem(state, itemId) > equippedCount(state, itemId);
}

export function equip(
  state: GameState,
  content: RpgContentPack,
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
  if (!canEquip(state, content, memberId, slot, itemId)) {
    return false;
  }
  member.equipment[slot] = itemId;
  return true;
}
