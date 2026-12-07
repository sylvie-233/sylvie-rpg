import Phaser from 'phaser';

import type { InputBindings } from '@sylvie/rpg-input';

export type ActionKeyMap = Map<string, Phaser.Input.Keyboard.Key[]>;

const NAMED_KEYS: Record<string, string> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  Space: 'SPACE',
  Enter: 'ENTER',
  Escape: 'ESC',
  Tab: 'TAB',
  Backspace: 'BACKSPACE',
  ShiftLeft: 'SHIFT',
  ShiftRight: 'SHIFT',
  ControlLeft: 'CTRL',
  ControlRight: 'CTRL',
  AltLeft: 'ALT',
  AltRight: 'ALT',
  CapsLock: 'CAPS_LOCK',
};

/** KeyboardEvent.code 风格 → Phaser KeyCode */
export function phaserKeyCode(key: string): number | null {
  const named = NAMED_KEYS[key];
  if (named) {
    return (Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>)[named] ?? null;
  }
  if (/^Key[A-Z]$/.test(key)) {
    return (
      Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>
    )[key.slice(3)] ?? null;
  }
  if (/^Digit[0-9]$/.test(key)) {
    const names = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
    const name = names[Number(key.slice(5))];
    return name
      ? (Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>)[name] ?? null
      : null;
  }
  if (/^F([1-9]|1[0-2])$/.test(key)) {
    return (
      Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>
    )[key] ?? null;
  }
  return null;
}

/** 为 InputBindings 中的全部键创建 Phaser Key，并按动作分组 */
export function createActionKeyMap(
  scene: Phaser.Scene,
  bindings: InputBindings,
): ActionKeyMap {
  const keyboard = scene.input.keyboard;
  const result: ActionKeyMap = new Map();
  if (!keyboard) {
    return result;
  }
  const codes = new Set<number>();
  for (const action of bindings.actionNames()) {
    const keys: Phaser.Input.Keyboard.Key[] = [];
    for (const key of bindings.getKeys(action)) {
      const code = phaserKeyCode(key);
      if (code === null) {
        continue;
      }
      codes.add(code);
      keys.push(keyboard.addKey(code, true, false));
    }
    result.set(action, keys);
  }
  if (codes.size > 0) {
    keyboard.addCapture([...codes]);
  }
  return result;
}

export function isActionDown(map: ActionKeyMap, action: string): boolean {
  return (map.get(action) ?? []).some((key) => key.isDown);
}

/** 消费式 JustDown；会读取全部绑定键，避免重复触发 */
export function isActionJustDown(map: ActionKeyMap, action: string): boolean {
  let pressed = false;
  for (const key of map.get(action) ?? []) {
    if (Phaser.Input.Keyboard.JustDown(key)) {
      pressed = true;
    }
  }
  return pressed;
}

export function consumeAction(map: ActionKeyMap, action: string): void {
  for (const key of map.get(action) ?? []) {
    Phaser.Input.Keyboard.JustDown(key);
  }
}
