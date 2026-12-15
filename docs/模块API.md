# 模块 API 速查

本文件按包列出主要入口与注入契约，详细用法见各包 `README.md` 与 `docs/架构与复用.md`。

## 分层

```text
UI / 场景适配（contents/<game>/ui、contents/<game>/game）
        │  GameController / GameEvent / 资产解析器
        ▼
会话引擎（@sylvie/rpg-session）
        │  RpgContentPack / BattleHooks / SaveStorage
        ▼
细粒度领域包（rpg-items / rpg-combat / rpg-progression / ...）
```

框架包不 import 具体内容包；内容数据只放在 `contents/<game>/content/src/data`。

## 运行时包

| 包 | 主要 API | 说明 |
| --- | --- | --- |
| `@sylvie/types` | `RpgContentPack`、`GameState`、`UiState`、`GameController`、`BattleEvent` | 跨层契约 |
| `@sylvie/rpg-random` | `createRng`、`pickWeighted` | 确定性随机 |
| `@sylvie/rpg-save` | `SaveService`、`SaveCodec`、`createSaveMigrator`、`createHttpSaveStorage` | 槽位、校验和、迁移、云存档 |
| `@sylvie/rpg-items` | `inventory`、`loot`、`shop`、`crafting`、`enhancement`、`sets` | 背包与物品经济 |
| `@sylvie/rpg-companion` | `isCompanionUnlocked`、`buildCompanionViews`、`companionStatBonuses` | 伙伴解锁、好感、光环 |
| `@sylvie/rpg-narrative` | `QuestLog`、`DialogueRunner` | 任务状态机与对话运行器 |
| `@sylvie/rpg-progression` | `computeStats`、`grantExperience`、`party`、`skill-tree`、`affinity`、`achievements`、`bestiary` | 成长 |
| `@sylvie/rpg-world` | `clock`、`weather`、`schedule`、`lighting`、`events` | 时间、天气、NPC 日程、环境光 |
| `@sylvie/rpg-status` | `applyActiveStatus`、`statusEffectiveStats`、`tickActiveStatuses` | 状态效果 |
| `@sylvie/rpg-puzzle` | `toggleSwitch`、`puzzleView` | 机关解谜 |
| `@sylvie/rpg-combat` | `TurnBattle`、`chooseAutoBattleAction`、`BattleModifiers`、`PartyRow`、`SkillDef.cooldown` | 回合制战斗 |
| `@sylvie/rpg-cutscene` | `diffCutsceneSignals`、`matchCutsceneTrigger`、`collectTriggeredCutscenes`、`CutsceneRunner`、`stepAutoAdvanceMs` | 剧情演出触发与步骤运行 |
| `@sylvie/rpg-minigame` | `MiniGameRuntime`、`MiniGameRegistry`、`MiniGamePlugin` | 可插拔小游戏插件契约与纯状态运行时 |
| `@sylvie/rpg-minigame-fishing` | `FISHING_MINI_GAME_PLUGIN`、`normalizeFishingConfig`、`validateFishingConfig`、`selectFishingFish`、`fishingReelParams` | 钓鱼小游戏插件（抛竿/咬钩/收线） |
| `@sylvie/rpg-content-tools/editor-project`（Node） | `resolveEditorProject`、`listEditorProjects`、`loadEditorContent`、`projectDataFile`、`findMonorepoRoot` | 任意游戏项目解析与内容包动态加载 |
| `@sylvie/rpg-input` | `InputBindings`、`resolveGamepadActions`、`pickFocusTarget` | 键鼠 / 手柄 |
| `@sylvie/rpg-audio` | `AudioService`、`createAudioManager`、`collectBgmPreloadAssets` | 文件音频 + 程序化回退 |
| `@sylvie/rpg-i18n` | `createTranslator`、`createLocaleStore`、`localeFontFamily` | 文本 key、回退、复数与格式化 |
| `@sylvie/rpg-core` | 转发以上运行时模块 | 兼容聚合 |
| `@sylvie/rpg-session` | `RpgSession`（含 `pollCutsceneTriggers` / `advanceCutscene` / `skipCutscene` / `playCutscene`、`startMiniGame` / `finishMiniGame` / `getMiniGameView`、`openCustomScreen` / `closeCustomScreen` / `getCustomScreenView`）、`createSaveCodec`、`createGameSaveService`、`memberStats`、`buildBattleParty` | 会话引擎 |

## 表现层包

| 包 | 主要 API |
| --- | --- |
| `@sylvie/rpg-phaser-world` | `GridWorldController`、`GridWorldConfig`、`GridWorldHooks`、`createWorldEntitySprite` |
| `@sylvie/rpg-phaser-battle` | `BattleStage`、`createObjectPool` |
| `@sylvie/rpg-phaser-fx` | `ShaderEffectLayer`、`AmbientLightLayer` |
| `@sylvie/rpg-phaser-cutscene` | `PhaserCutsceneDirector`、`parseCutsceneColor`（镜头/等待/自定义命令） |
| `@sylvie/rpg-phaser` | `AssetManifest`、`SceneRouter`（兼容聚合） |
| `@sylvie/rpg-react` | `RpgAssetProvider`、`GameControllerProvider`、UI 原语、`useGameController` |
| 游戏 UI 层注册表（`contents/<game>/ui`） | `registerMiniGameRenderer`、`registerCustomScreen`、`CustomScreenLayer`、`MiniGameScreen` |
| `@sylvie/rpg-react-dialogue` | `DialogueBox` |
| `@sylvie/rpg-react-battle` | `BattleCommandPanel` |
| `@sylvie/rpg-react-save` | `SaveSlotsPanel` |
| `@sylvie/rpg-react-settings` | `SettingsPanel`、`KeyBindingPanel` |
| `@sylvie/rpg-react-hud` | `Minimap`、`QuickBar` |

## 核心注入契约

### 内容包

`RpgSession` 只接受 `RpgContentPack`；成就 `custom` 条件键可通过 `session.setCustomKey(key, value)` 写入并随存档/快照生效：

```ts
const session = new RpgSession(content);
session.newGame();
```

内容包包含角色、技能、物品、敌人、遭遇、任务、对话、商店、地图、成就、伙伴、套装、规则与初始状态。可选字段包括 `companions`、`itemSets`、`difficulties`、`recipes`、`enhancements`、`puzzles`、`statusEffects`、`skillTrees`、`cutscenes`、`miniGames`；`rules.branding` 控制标题/主题色，`locales` 控制语言词条。

### 战斗注入

```ts
const battle = new TurnBattle({
  encounter,
  party,          // BattlePartyMember[]，可含 guest
  seed,
  content,        // BattleContent：getSkill/getItem/getEnemy/getStatusEffect
  hooks,          // BattleHooks：背包、金币、经验、击杀、写回、通知
  modifiers,      // 天气等 BattleModifiers
});
```

### 存档注入

```ts
const service = createGameSaveService(content, storage, now, {
  migrations: [/* SaveMigration[] */],
});
await service.write(1, state);
const file = await service.read(1);
```

`SaveStorage` 可由 Electron IPC、localStorage 或 HTTP 实现。

### Phaser 世界注入

`GridWorldConfig` 注入 `parseObjects` / `createEntitySprite`；`GridWorldHooks` 注入模式、旗帜、昼夜阶段、位置、交互、传送、遇敌与地图进入回调。UI 不直接依赖 Phaser。

### React / UI

React 只依赖 `GameController` 与 `UiState`。新增交互时扩展 `@sylvie/types` 契约，在 `RpgBridge` 与场景两侧实现，不在 UI 中 import Phaser。

## 内容工具

| 包 / 应用 | 用途 |
| --- | --- |
| `@sylvie/rpg-content-tools` | 引用/数值/资源校验、JSON Schema、对话/任务 DSL、资源清单与占位图、图集共享校验、`editor-io` 原子写与版本并发 |
| `apps/map-editor` | 地图与对象编辑、矩形选区/剪贴板、资源/图集引用校验、版本化保存 |
| `apps/dialogue-editor` | 对话节点图、运行时对齐预览、羁绊/机关模拟、命名情景、`startMiniGame` 效果、版本化保存 |
| `apps/sprite-editor` | 精灵表切分 / 打包、动画元数据、已有图集资产库、覆盖保护 |
| `apps/quest-editor` | 任务 JSON、流程图谱、试玩沙盒、撤销重做、版本化保存 |
| `apps/data-editor` | 物品 / 技能 / 敌人 JSON、CSV 差异合并、批量数值、战斗预览 |
| `apps/achievement-editor` | 成就条件树、条件试算模拟器、图鉴预览、版本化保存 |
| `apps/cutscene-editor` | 剧情演出触发器/步骤/媒体、引用与旗帜来源、触发器试算、播放器预览 |
| `apps/minigame-editor` | 小游戏 JSON、钓鱼配置表单、概率与收购价预览、自定义 kind JSON 回退、版本化保存 |

## 新项目接入

1. 在 `rpg-monorepo/` 下执行 `pnpm new:game <name> "显示名"`：生成 JSON 内容包、可运行的 `game/` 与 `ui/`、起步素材和 `game.config.json`；
2. 用 `pnpm editor dev <editor> <name>` 编辑内容（或直接修改 `content/src/data/*.json` 与素材）；
3. 用 `pnpm game validate <name>`、`pnpm game test <name>` 校验；
4. 用 `pnpm game dev <name>` 运行、`pnpm game build <name>` 打包；
5. 需要品牌/主题时配置 `rules.branding`；需要额外界面时使用 `openCustomScreen` + `registerCustomScreen`；需要新玩法时实现 `MiniGamePlugin` 并 `registerMiniGameRenderer`；无需修改框架包或桌面端外壳。
