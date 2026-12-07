export type BindingMap = Record<string, string[]>;

export interface BindingConflict {
  key: string;
  actions: string[];
}

export interface BindingsJSON {
  version: 1;
  actions: BindingMap;
}

/** 默认 RPG 动作；键值使用 KeyboardEvent.code 风格 */
export const DEFAULT_RPG_BINDINGS: BindingMap = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  confirm: ['Space', 'Enter', 'KeyE'],
  cancel: ['KeyX', 'Backspace'],
  menu: ['Escape', 'KeyM'],
};

export const KEY_LABELS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Space: '空格',
  Enter: '回车',
  Escape: 'Esc',
  Tab: 'Tab',
  Backspace: '退格',
  ShiftLeft: '左 Shift',
  ShiftRight: '右 Shift',
  ControlLeft: '左 Ctrl',
  ControlRight: '右 Ctrl',
  AltLeft: '左 Alt',
  AltRight: '右 Alt',
};

export function normalizeKey(input: string): string {
  if (input === ' ') {
    return 'Space';
  }
  const value = input.trim();
  if (!value) {
    return '';
  }
  if (value.length === 1 && /^[a-z]$/i.test(value)) {
    return `Key${value.toUpperCase()}`;
  }
  if (/^\d$/.test(value)) {
    return `Digit${value}`;
  }
  return value;
}

export function keyLabel(key: string): string {
  if (KEY_LABELS[key]) {
    return KEY_LABELS[key];
  }
  if (key.startsWith('Key') && key.length === 4) {
    return key.slice(3);
  }
  if (key.startsWith('Digit') && key.length === 6) {
    return key.slice(5);
  }
  return key;
}

function cloneBindings(bindings: BindingMap): BindingMap {
  return Object.fromEntries(
    Object.entries(bindings).map(([action, keys]) => [action, [...keys]]),
  );
}

/**
 * 通用动作绑定。
 * 与具体渲染框架无关，可被 Phaser / DOM / 编辑器/设置界面共用。
 */
export class InputBindings {
  private actions: BindingMap;

  constructor(bindings: BindingMap = DEFAULT_RPG_BINDINGS) {
    this.actions = cloneBindings(bindings);
  }

  getActions(): BindingMap {
    return cloneBindings(this.actions);
  }

  actionNames(): string[] {
    return Object.keys(this.actions);
  }

  getKeys(action: string): string[] {
    return [...(this.actions[action] ?? [])];
  }

  hasAction(action: string): boolean {
    return Boolean(this.actions[action]);
  }

  /** 返回该键当前绑定的所有动作（可能为空） */
  resolve(key: string): string[] {
    const normalized = normalizeKey(key);
    return Object.entries(this.actions)
      .filter(([, keys]) => keys.includes(normalized))
      .map(([action]) => action);
  }

  setActionKeys(action: string, keys: string[]): BindingConflict[] {
    const normalized = [...new Set(keys.map(normalizeKey).filter(Boolean))];
    this.actions[action] = normalized;
    return this.findConflicts();
  }

  addKey(action: string, key: string): BindingConflict[] {
    return this.setActionKeys(action, [...this.getKeys(action), key]);
  }

  removeKey(action: string, key: string): BindingConflict[] {
    const normalized = normalizeKey(key);
    return this.setActionKeys(
      action,
      this.getKeys(action).filter((entry) => entry !== normalized),
    );
  }

  reset(bindings: BindingMap = DEFAULT_RPG_BINDINGS): void {
    this.actions = cloneBindings(bindings);
  }

  findConflicts(): BindingConflict[] {
    const owners = new Map<string, string[]>();
    for (const [action, keys] of Object.entries(this.actions)) {
      for (const key of keys) {
        owners.set(key, [...(owners.get(key) ?? []), action]);
      }
    }
    return [...owners.entries()]
      .filter(([, actions]) => actions.length > 1)
      .map(([key, actions]) => ({ key, actions }));
  }

  toJSON(): BindingsJSON {
    return { version: 1, actions: cloneBindings(this.actions) };
  }

  static fromJSON(
    input: unknown,
    fallback: BindingMap = DEFAULT_RPG_BINDINGS,
  ): InputBindings {
    if (!input || typeof input !== 'object') {
      return new InputBindings(fallback);
    }
    const data = input as Partial<BindingsJSON>;
    if (!data.actions || typeof data.actions !== 'object') {
      return new InputBindings(fallback);
    }
    const merged: BindingMap = cloneBindings(fallback);
    for (const [action, keys] of Object.entries(data.actions)) {
      if (Array.isArray(keys) && keys.every((key) => typeof key === 'string')) {
        merged[action] = keys;
      }
    }
    return new InputBindings(merged);
  }

  static allKeyCodes(bindings: InputBindings): string[] {
    return [...new Set(Object.values(bindings.getActions()).flat())];
  }
}
