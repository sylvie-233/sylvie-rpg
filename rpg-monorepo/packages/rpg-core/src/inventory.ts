import type { InventoryStack } from '@sylvie/types';

export function countItem(stacks: InventoryStack[], itemId: string): number {
  return stacks.find((stack) => stack.itemId === itemId)?.count ?? 0;
}

export function hasItem(stacks: InventoryStack[], itemId: string, count = 1): boolean {
  return countItem(stacks, itemId) >= count;
}

export function addItem(stacks: InventoryStack[], itemId: string, count: number): boolean {
  if (count <= 0) {
    return false;
  }
  const stack = stacks.find((entry) => entry.itemId === itemId);
  if (stack) {
    stack.count += count;
  } else {
    stacks.push({ itemId, count });
  }
  return true;
}

export function removeItem(stacks: InventoryStack[], itemId: string, count: number): boolean {
  if (count <= 0) {
    return true;
  }
  const stack = stacks.find((entry) => entry.itemId === itemId);
  if (!stack || stack.count < count) {
    return false;
  }
  stack.count -= count;
  if (stack.count <= 0) {
    const index = stacks.indexOf(stack);
    if (index >= 0) {
      stacks.splice(index, 1);
    }
  }
  return true;
}

export function totalItemCount(stacks: InventoryStack[]): number {
  return stacks.reduce((sum, entry) => sum + entry.count, 0);
}

export function freeCount(total: number, equipped: number): number {
  return Math.max(0, total - equipped);
}

export interface InventoryViewEntry<TItem> {
  item: TItem;
  count: number;
  equippedCount: number;
}

export function buildInventoryView<TItem>(
  stacks: InventoryStack[],
  getItem: (itemId: string) => TItem | undefined,
  countEquipped: (itemId: string) => number,
  sort?: (a: InventoryViewEntry<TItem>, b: InventoryViewEntry<TItem>) => number,
): InventoryViewEntry<TItem>[] {
  const entries: InventoryViewEntry<TItem>[] = [];
  for (const stack of stacks) {
    const item = getItem(stack.itemId);
    if (item === undefined || item === null) {
      continue;
    }
    entries.push({
      item,
      count: stack.count,
      equippedCount: countEquipped(stack.itemId),
    });
  }
  return sort ? entries.sort(sort) : entries;
}
