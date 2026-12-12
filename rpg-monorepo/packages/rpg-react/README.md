# @sylvie/rpg-react

可复用 RPG React UI 基础包与默认主题。具体功能组件已拆成子包：

| 包 | 组件 |
| --- | --- |
| [`@sylvie/rpg-react-dialogue`](../rpg-react-dialogue/README.md) | `DialogueBox` |
| [`@sylvie/rpg-react-battle`](../rpg-react-battle/README.md) | `BattleCommandPanel` |
| [`@sylvie/rpg-react-save`](../rpg-react-save/README.md) | `SaveSlotsPanel` |
| [`@sylvie/rpg-react-settings`](../rpg-react-settings/README.md) | `SettingsPanel`、`KeyBindingPanel` |
| [`@sylvie/rpg-react-hud`](../rpg-react-hud/README.md) | `Minimap`、`QuickBar`、`WeatherOverlay` |

> `@sylvie/rpg-react` 提供图标/立绘 React Context，必须保持单例。使用 Vite 时建议在 `resolve.alias` 中把 `@sylvie/rpg-react` 固定到同一入口路径，避免各子包分别打包出第二份 Context，导致图标/立绘解析器失效。

## 本包模块

- `RpgAssetProvider`：注入图标/立绘解析器
- `ui-kit`：按钮、面板、文字条、弹窗、Toast、属性表、图标/立绘
- `useGameController`：订阅 `GameController` 快照
- `useGamepadNavigation`：手柄方向键/A/B/Start 的 DOM 焦点导航
- `styles.css`：所有 UI 子包共用的默认主题

```tsx
import { RpgAssetProvider, Button, Icon } from '@sylvie/rpg-react';
import { SaveSlotsPanel } from '@sylvie/rpg-react-save';
import { QuickBar } from '@sylvie/rpg-react-hud';
```

## 样式

基础主题与功能样式分别由各包导出：

```ts
import '@sylvie/rpg-react/styles.css';
import '@sylvie/rpg-react-dialogue/styles.css';
import '@sylvie/rpg-react-save/styles.css';
import '@sylvie/rpg-react-settings/styles.css';
import '@sylvie/rpg-react-battle/styles.css';
import '@sylvie/rpg-react-hud/styles.css';
import './my-game-layout.css';
```

基础主题只包含变量、按钮/面板、弹窗、Toast 等通用样式；各功能包自带组件样式；标题页、HUD、菜单布局等由具体游戏提供。

详细接入方式见仓根 `docs/架构与复用.md`。
