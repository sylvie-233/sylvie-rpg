# CLAUDE.md

本文件为 Claude Code 在本仓库工作时的开发说明。

## 仓库结构

- Git 根目录是 `sylvie-rpg/`；**业务代码全部位于 `rpg-monorepo/`**，不要在仓根直接新建 apps/packages。
- 仓根：
  - `docs/`：功能清单、游戏截图、地图预览；
  - `scripts/`：Python 素材 / 地图 / 图标生成脚本；
  - `README.md`、`CLAUDE.md`。
- `rpg-monorepo/`（pnpm workspace + Turborepo）：
  - `apps/desktop`：Electron Forge 8 + Vite 8 + React 19 桌面端；
  - `packages/types`：共享类型、UI 快照、`GameController` 契约；
  - `packages/rpg-core`：**可复用**、与渲染无关的 RPG 运行时（成长/背包/任务/对话/战斗/存档/事件/掉落/成就/图鉴）；
  - `packages/rpg-phaser`：**可复用** Phaser 层（资源清单、场景路由、网格世界控制器、战斗舞台、Tiled 属性工具）；
  - `packages/rpg-react`：**可复用** React UI（资源注入、UI 原语、对话框、存档/设置面板、战斗指令面板）；
- 本作已接入 `rpg-core` 的成就/图鉴模块：成就页、图鉴页、存档字段、战斗遭遇/击败记录；
  - `packages/core`：**本作内容 + 会话适配**（数据表、RPG 适配器、`RpgEngine`、Game save codec）；
  - `packages/game`：**本作 Phaser 组合层**（世界对象解析、场景桥接、流程路由、存档存储）；
  - `packages/ui`：**本作 React 组合层**（标题、HUD、菜单、商店、战斗 HUD、结局布局）；
  - `packages/tsconfig` / `packages/eslint-config`：共享配置。

## 常用命令

```bash
cd rpg-monorepo
pnpm install
pnpm dev:desktop                 # electron-forge start
pnpm typecheck                   # 全仓 tsc --noEmit
pnpm test                        # core + game 的 vitest
pnpm lint                        # 全仓 ESLint（--max-warnings 0）
pnpm build:desktop               # electron-forge package
pnpm make                        # NSIS 安装包
```

仓根生成素材：

```bash
python scripts/generate-assets.py
python scripts/generate-icons.py
```

## 分层与数据流

**权威状态**：`@sylvie/core` 的 `RpgEngine` 持有唯一游戏状态（队伍、背包、金币、旗帜、任务、地图坐标、战斗、对话、商店）。

**框架边界**（详见 `docs/架构与复用.md`）：
- `rpg-core` / `rpg-phaser` / `rpg-react` 不得 import `core` / `game` / `ui`，也不得绑定本作数据或贴图；
- 框架依赖通过接口、hooks、回调、内容表、资产解析器注入；
- 内容数据只放在 `packages/core/src/data`；
- UI 禁止 import Phaser；
- 新增跨层交互时优先扩展 `@sylvie/types` 契约，而不是直接 import 实现。

**命令流**：
- React UI → `RpgBridge`（实现 `GameController`）→ `RpgEngine`；
- Phaser 世界场景 → `RpgBridge` 的 world API（`interact` / `travel` / `updatePosition` / `tryRandomEncounter`）→ `RpgEngine`。

**状态流**：
- `RpgEngine.buildSnapshot()` 生成不可变 `UiState`；
- `RpgBridge` 缓存快照并通知 React（`useSyncExternalStore`）；
- 场景通过 `RpgBridge.getState()` / `getBattleView()` / `hasFlag()` 读取所需信息。

**流程事件**：
- `GameEvent`：`enter-world` / `battle-start` / `battle-end` / `title`；
- `BattleEvent`：攻击、治疗、状态、倒下、升级、逃跑等，供 `BattleScene` 播放动画；
- `FlowDirector` 监听 `GameEvent`，通过 `@sylvie/rpg-phaser` 的 `SceneRouter` 切换 title / world / battle。

**UI 禁止 import Phaser**。需要新增交互时，扩展 `@sylvie/types` 的类型与 `GameController`，在 `RpgBridge` 与场景两侧实现。

## 核心模块

### 数据（`packages/core/src/data/`）

- `characters.ts`：角色基础/成长属性、初始装备、等级技能；
- `skills.ts`：玩家/敌方技能；
- `items.ts`：消耗品、装备、关键道具、素材；
- `enemies.ts`：敌人属性、技能权重、弱点/抗性、掉落；
- `encounters.ts`：普通遭遇与 BOSS，含 `victoryEffects`；
- `quests.ts`：主线与支线阶段、奖励；
- `dialogues.ts`：条件路由节点、选项、剧情效果；
- `shops.ts`：商店货单；
- `maps.ts` + `maps.json`：地图名、尺寸、安全区与遭遇表（由脚本生成）。

### 系统（`packages/core/src/systems/`）

- `stats.ts`：本作角色/装备数据 → `rpg-core` 的通用属性成长；
- `inventory.ts`：本作背包/装备数量 → `rpg-core` 的通用背包；
- `battle.ts`：`BattlePartyMember` / `BattleContent` / `BattleHooks` 适配器，核心规则在 `rpg-core` 的 `TurnBattle`；
- `saving.ts`：`gameSaveCodec` + 通用 `SaveService`，包含本作摘要与旧存档兼容。

### 复用运行时（`packages/rpg-core/src/`）

- `stats` / `inventory` / `quests` / `dialogue` / `battle` / `save` / `events` / `loot` / `rng` / `achievements` / `bestiary`；
- 不依赖 Phaser / DOM / 本作数据，全部可单测；
- 对外只暴露接口与纯函数/类。

### 引擎（`rpg-engine.ts`）

- 新游戏 / 读档 / 回标题；
- 地图交互、宝箱、告示牌、存档点、回复之泉；
- 对话运行时：使用 `DialogueRunner`（条件路由/选项/效果由本作注入）；
- 任务推进与奖励：使用 `rpg-core` 的任务状态机；
- 入队、商店、旅馆；
- 战斗开始/指令/结束、失败进入 Game Over、胜利后回到探索；
- UI 快照构建、通知、结局。

## 存档

- 3 个手动槽（1–3）+ 自动槽（0）。
- 桌面端：`apps/desktop/src/main.ts` 的 `save:read/write/delete` IPC，写入 `app.getPath('userData')/saves/slot-N.json`；
- 浏览器回退：`packages/game/src/save-storage.ts` 使用 `localStorage` 的 `sylvie.save.N`；
- 序列化/校验/摘要：`packages/core/src/systems/saving.ts` 的 `gameSaveCodec` + `rpg-core` 的 `SaveService`；
- 设置：`sylvie.settings`；
- 自动存档：地图切换（`WorldScene` 的 `markMapEntered`）与 BOSS 战胜利后（`RpgBridge.battleFinish`）。
- 存档结构版本号在 `packages/core/src/constants.ts` 的 `SAVE_VERSION`，修改结构时需做兼容。

## 素材与地图

- `scripts/pixel_art.py`：离屏像素绘制 tileset、角色行走图、立绘、敌人、背景、UI 图标；
- `scripts/mapgen.py`：程序化布局 + 显式对象生成标准 Tiled JSON（ground/decor/collision/objects）；
- `scripts/generate-assets.py`：统一输出到
  - `rpg-monorepo/packages/game/assets/`
  - `rpg-monorepo/packages/ui/assets/`
  - `rpg-monorepo/packages/core/src/data/maps.json`
  - `docs/screenshots/maps/`
- 通用世界控制：`@sylvie/rpg-phaser` 的 `GridWorldController`；
- 本作对象解析：`packages/game/src/world-adapter.ts`（`parseGameWorldObjects` / `createGameEntitySprite`）；
- 地图对象类型：`spawn` / `transition` / `npc` / `chest` / `sign` / `savepoint` / `spring`；
- NPC 属性：`dialogue` / `sprite` / `hideFlag` / `solid` / `name`；BOSS 使用 `enemy:<id>` 贴图；
- 传送属性：`targetMap` / `targetSpawn` / `requiresFlag` / `blockedText`；
- 碰撞来自隐藏 `collision` 图层 + Tiled tile property `collides`；NPC 阻挡由通用控制器维护。

**设计分辨率**：960×540（16:9），TILE_SIZE = 32。小地图（室内）在场景中居中并固定相机；大地图相机跟随玩家。

## Phaser 4 注意事项

- `Scene` 类型只声明 `update`，子类用 `override`；`create` / `preload` 不加 `override`；
- 填充式染色使用 `setTint(color).setTintMode(Phaser.TintModes.FILL)`，不要用已弃用的 `setTintFill`；
- 渲染为 WebGL；`pixelArt: true` + `roundPixels: true`；
- Tilemap layer 的返回类型包含 `TilemapGPULayer`，碰撞层在场景中显式断言为 `TilemapLayer`；
- 网格世界用补间移动（150ms/格），不是 Arcade Physics；碰撞通过 `collisionLayer.getTileAt()` 与 NPC 阻挡集合判断；
- 对话 / 菜单关闭后有 220ms 输入冷却，防止确认键穿透；
- 战斗演出由 `@sylvie/rpg-phaser` 的 `BattleStage` 负责，场景只负责订阅事件与切换。

## React 覆盖层

- `RpgOverlay` 用 `RpgAssetProvider` 注入本作图标/立绘，再按 `UiState.mode` 切换界面；
- UI 原语、对话框、存档/设置面板、战斗指令面板来自 `@sylvie/rpg-react`；
- 文本速度影响 `DialogueBox` 打字机；战斗演出速度影响 `BattleStage` 事件间隔；
- 本作 UI 只保留标题、HUD、菜单布局、商店、战斗 HUD、结局等游戏特有布局；
- 样式分为 `@sylvie/rpg-react/styles.css`（通用主题）与 `packages/ui/src/styles.css`（本作布局），渲染入口按此顺序引入。

## 调试钩子

页面加载后可访问：

- `window.__sylvieGame`：Phaser.Game；
- `window.__sylvieWorld`：当前 WorldScene；`playerTileX` / `playerTileY` / `facingDirection` / `isMoving` / `debugState` 为只读代理，实际状态在 `GridWorldController`；
- `window.__sylvieBridge`：RpgBridge；
  - `__sylvieBridge.debugStartBattle('plains_slimes')`；
  - `__sylvieBridge.debugEnterMap('forest', 'from_plains')`；
  - `__sylvieBridge.getState()` / `getGameState()`。

这些钩子用于自动化冒烟测试与 DevTools 调试，不参与正常游戏逻辑。

## 测试

- `@sylvie/rpg-core`：9 项 vitest（属性、经验、背包、任务、对话、事件、成就/图鉴、通用战斗）；
- `@sylvie/core`：15 项 vitest（本作养成、装备、对话/任务、商店、旅馆、战斗胜负、BOSS 效果、成就/图鉴、存档）；
- `@sylvie/game`：3 项 vitest（桥接存档/继续、战斗指令、商店）；
- 渲染层建议用真实构建产物做 Playwright 冒烟：标题 → 新游戏 → 移动/传送 → 对话 → 商店 → 战斗 → 存档 → 继续；
- 打包后的 Electron 已通过 Playwright `_electron` 验证窗口、资源与 IPC 存档文件。

## 代码约定

- 全仓 ESM；TypeScript strict + `noUncheckedIndexedAccess` + `noImplicitOverride` + `verbatimModuleSyntax`；
- 类型导入用 `import type`；
- 注释、UI 文案、提交信息用中文；标识符用英文；
- 所有包均为源码直出（`exports` 指向 `src/index.ts`），由 Vite 直接编译；
- 修改共享类型后跑全仓 `pnpm typecheck`；
- 框架包保持“零本作依赖”；本作适配代码放在 `core` / `game` / `ui`；
- UI 层禁止直接 import Phaser / 场景；
- 新增可复用逻辑时优先放进 `rpg-core` / `rpg-phaser` / `rpg-react` 并补测试，本作只写适配。

## 已知范围

- 音频暂未接入，`SilentAudioService` 为占位；
- 无手柄、多语言、云存档；
- 成就/图鉴已接入菜单与存档；
- 单章节完整通关约 20–40 分钟，后续可扩展地图、状态效果、装备强化等。

## 重要文档

- `docs/架构与复用.md`：分层、依赖方向、新 RPG 项目接入步骤与代码示例；
- 各框架包内 `README.md`：模块列表与最小用法。
