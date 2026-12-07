import { describe, expect, it } from 'vitest';

import {
  DEFAULT_RPG_BINDINGS,
  InputBindings,
  keyLabel,
  normalizeKey,
  resolveGamepadActions,
} from '../src';

describe('动作绑定', () => {
  it('键码归一化与默认绑定解析', () => {
    expect(normalizeKey('w')).toBe('KeyW');
    expect(normalizeKey(' ')).toBe('Space');
    const bindings = new InputBindings();
    expect(bindings.resolve('ArrowUp')).toEqual(['up']);
    expect(bindings.resolve('KeyW')).toEqual(['up']);
    expect(bindings.resolve('KeyE')).toEqual(['confirm']);
    expect(bindings.hasAction('menu')).toBe(true);
  });

  it('重新绑定、冲突检测与序列化', () => {
    const bindings = new InputBindings();
    bindings.setActionKeys('confirm', ['KeyF']);
    expect(bindings.getKeys('confirm')).toEqual(['KeyF']);
    const conflicts = bindings.setActionKeys('cancel', ['KeyF', 'KeyX']);
    expect(conflicts).toContainEqual({ key: 'KeyF', actions: ['confirm', 'cancel'] });

    const json = bindings.toJSON();
    const restored = InputBindings.fromJSON(json);
    expect(restored.getKeys('confirm')).toEqual(['KeyF']);
    expect(restored.findConflicts()).toHaveLength(1);

    restored.reset(DEFAULT_RPG_BINDINGS);
    expect(restored.findConflicts()).toEqual([]);
  });

  it('按键显示名', () => {
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Space')).toBe('空格');
  });
});

describe('手柄映射', () => {
  it('读取按钮与左摇杆', () => {
    const pad = {
      buttons: Array.from({ length: 16 }, (_, index) => ({ pressed: index === 12 })),
      axes: [0.9, -0.8],
    };
    const actions = resolveGamepadActions(pad);
    expect(actions.has('up')).toBe(true);
    expect(actions.has('right')).toBe(true);
    expect(actions.has('confirm')).toBe(false);
  });

  it('A/B/Start 按钮', () => {
    const buttons = Array.from({ length: 10 }, () => ({ pressed: false }));
    buttons[0] = { pressed: true };
    buttons[1] = { pressed: true };
    buttons[9] = { pressed: true };
    const actions = resolveGamepadActions({ buttons, axes: [0, 0] });
    expect(actions.has('confirm')).toBe(true);
    expect(actions.has('cancel')).toBe(true);
    expect(actions.has('menu')).toBe(true);
  });
});
