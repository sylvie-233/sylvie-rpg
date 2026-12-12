# @sylvie/rpg-react

可复用 RPG React UI 组件与默认主题。

## 模块

- `RpgAssetProvider`：注入图标/立绘解析器
- `ui-kit`：按钮、面板、文字条、弹窗、Toast、属性表
- `DialogueBox`：打字机、立绘、选项、键盘
- `SaveSlotsPanel`：读/存/删确认，读取前提示替换当前进度，支持场景缩略图
- `SettingsPanel`：文字/战斗速度，可注入音频/输入设置
- `KeyBindingPanel`：按键重映射、冲突提示与恢复默认
- `BattleCommandPanel`：攻击/技能/道具/防御/逃跑、目标选择、行动角色与目标 MP 显示
- `WeatherOverlay`：CSS 版雨/雪/雾/雷雨视觉层（Phaser 项目可优先使用 `rpg-phaser` 的 `ShaderEffectLayer`）
- `Minimap`：地图缩略图、玩家/任务/NPC 标记
- `QuickBar`：场景快捷道具格，显示图标、数量与数字快捷键
- `useGameController`：订阅 `GameController` 快照

## 样式

```ts
import '@sylvie/rpg-react/styles.css';
import './my-game-layout.css';
```

默认主题只包含可复用组件样式；标题页、地图 HUD、菜单布局等由具体游戏提供。

详细接入方式见仓根 `docs/架构与复用.md`。
