export interface GamepadLike {
  buttons: readonly { pressed: boolean }[];
  axes: readonly number[];
}

export interface GamepadAxisBinding {
  axis: number;
  /** 1 表示轴值大于阈值触发，-1 表示小于负阈值触发 */
  direction: 1 | -1;
}

export interface GamepadActionBinding {
  action: string;
  buttons?: number[];
  axes?: GamepadAxisBinding[];
}

/** 标准 Gamepad 布局：方向键 12-15，A/B，Start */
export const DEFAULT_GAMEPAD_BINDINGS: GamepadActionBinding[] = [
  { action: 'up', buttons: [12], axes: [{ axis: 1, direction: -1 }] },
  { action: 'down', buttons: [13], axes: [{ axis: 1, direction: 1 }] },
  { action: 'left', buttons: [14], axes: [{ axis: 0, direction: -1 }] },
  { action: 'right', buttons: [15], axes: [{ axis: 0, direction: 1 }] },
  { action: 'confirm', buttons: [0] },
  { action: 'cancel', buttons: [1] },
  { action: 'menu', buttons: [9] },
];

/** 把一帧手柄状态解析为当前按下的动作集合 */
export function resolveGamepadActions(
  gamepad: GamepadLike | null | undefined,
  bindings: GamepadActionBinding[] = DEFAULT_GAMEPAD_BINDINGS,
  deadzone = 0.5,
): Set<string> {
  const actions = new Set<string>();
  if (!gamepad) {
    return actions;
  }
  for (const binding of bindings) {
    const buttonPressed = (binding.buttons ?? []).some(
      (index) => Boolean(gamepad.buttons[index]?.pressed),
    );
    const axisPressed = (binding.axes ?? []).some((axisBinding) => {
      const value = gamepad.axes[axisBinding.axis] ?? 0;
      return axisBinding.direction === 1 ? value >= deadzone : value <= -deadzone;
    });
    if (buttonPressed || axisPressed) {
      actions.add(binding.action);
    }
  }
  return actions;
}
