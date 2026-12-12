# @sylvie/rpg-input

可复用输入模块，不依赖 Phaser / React。

## 能力

- `InputBindings`：动作 → 键码数组，支持重绑定、冲突检测、JSON 序列化；
- `normalizeKey` / `keyLabel`：键码归一化与 UI 显示名；
- `DEFAULT_RPG_BINDINGS`：方向/确认/取消/菜单默认绑定；
- `resolveGamepadActions`：标准 Gamepad 按钮与左摇杆解析；
- `pickFocusTarget`：按几何方向选择 UI 焦点目标（供 React 手柄导航使用）。

## 示例

```ts
import { InputBindings, resolveGamepadActions } from '@sylvie/rpg-input';

const bindings = new InputBindings();
bindings.setActionKeys('confirm', ['KeyF']);
console.log(bindings.findConflicts());

const actions = resolveGamepadActions(navigator.getGamepads()[0]);
```

`@sylvie/rpg-phaser` 的 `GridWorldController` 已通过该模块解析方向/确认/菜单键，可直接替换默认绑定。
