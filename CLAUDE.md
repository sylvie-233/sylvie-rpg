# CLAUDE.md

本文件为 Claude Code 在本仓库工作时的开发说明。

## 仓库结构

- Git 根目录是 `sylvie-rpg/`；**业务代码全部位于 `rpg-monorepo/`**，不要在仓根直接新建 apps/packages。
- 仓根：
  - `docs/`：功能清单、游戏截图、地图预览；
  - `scripts/`：Python 素材 / 地图 / 图标生成脚本、`docker-compose.yml` 编辑器部署；
  - `manage.ps1`：编辑器 Docker / 本地开发 / 校验 / 备份运维脚本；
  - `README.md`、`CLAUDE.md`。
- `rpg-monorepo/`（pnpm workspace + Turborepo）：
  - `apps/desktop`：Electron Forge 8 + Vite 8 + React 19 桌面端；按 `SYLVIE_GAME=<slug>` 通过 Vite 别名加载 `contents/<game>/game` 与 `ui`，标题与打包元数据来自 `contents/<game>/game.config.json`；
  - `apps/map-editor`：Next.js 16 Web 端地图编辑器（Tiled 风格，图块矩形选区/剪贴板、可达性分析与跨地图连接图谱、运行时贴图/图集/动画/帧引用校验、对象属性与锁定保护、乐观并发原子保存；直接读写内容包地图与元数据；支持 NPC 巡逻/游荡/营业时间、明雷敌人、采集点/可破坏物/传送石/隐藏之处/区域事件以及地图世界布局与快速旅行属性编辑）；
  - `apps/dialogue-editor`：Next.js 16 + React Flow Web 端对话编辑器（Yarn Spinner 风格节点图、递归 OR 条件组 anyOf、与运行时对齐的条件/效果预览、羁绊与机关模拟、可保存预览情景与任意节点起步、版本化保存，读写 `dialogues.json`）；
  - `apps/sprite-editor`：Next.js 16 Web 端精灵表与序列帧编辑器（网格/连通区域切分、固定网格与紧凑装箱、洋葱皮预览、统一帧画布/trim 对齐、动画成员/FPS/循环/往返编辑、`animationSettings` 运行时元数据、已有图集资产库与覆盖保护、切分送入制作器、TexturePacker JSON Hash，写入 `game/assets/atlases`；「视频 / 序列帧工坊」支持视频/GIF 抽帧重采样、SVG/图片序列导入、批量色键与边缘连通抠图、半透明保留、批量缩放（最近邻/双线性/区域平均）/调色/翻转旋转/裁透明边/手动裁剪区域、帧对齐稳定（质心/边界 + 扩展画布）、像素画笔（擦除/绘制/恢复）、魔术棒擦除、异常帧检测与一键去重、撤销重做（含输出尺寸与字节上限）、预览背景/快捷键、导出透明 PNG 序列 ZIP/图集、GIF、WebM 与透明动画 SVG，并保持切页状态与导出尺寸送入制作器）；
  - `apps/quest-editor`：Next.js 16 Web 端任务编辑器（阶段、条件、奖励、完整流程触发图谱与诊断、剧情演出触发来源、任务依赖/时间线分析、任务试玩沙盒、撤销重做、乐观并发保存，读写 `quests.json`）；
  - `apps/data-editor`：Next.js 16 Web 端数据表编辑器（物品 / 技能 / 敌人 / 商店 / 配方属性与效果、批量数值编辑、CSV 差异预览与合并/替换、请求级引用与使用索引、自动战斗预览与最终队伍状态，读写 `items.json` / `skills.json` / `enemies.json` / `shops.json` / `recipes.json`）；
  - `apps/achievement-editor`：Next.js 16 Web 端图鉴/成就编辑器（AND/OR 条件树、与运行时同语义的条件试算模拟器、条件来源/可达性分析与演出关联、撤销重做、JSON 导入导出、图鉴与敌人胜利旗帜成就关联、请求级引用刷新、乐观并发保存，读写 `achievements.json`）；
  - `apps/cutscene-editor`：Next.js 16 Web 端剧情演出编辑器（触发器/步骤时间线/媒体资源/JSON 效果编辑、引用与旗帜来源分析、触发器试算、`@sylvie/rpg-react-cutscene` 浏览器预览、版本化保存，读写 `cutscenes.json` 与 `ui/assets/cutscenes` 媒体）；
  - `apps/minigame-editor`：Next.js 16 Web 端小游戏编辑器（小游戏列表/CRUD、钓鱼配置表单、概率与 50% 收购价预览、自定义 kind JSON 回退、服务端校验与乐观并发保存，读写 `minigames.json`）；
  - `packages/types`：共享类型、UI 快照、`GameController` 契约；
  - `packages/rpg-random`：**可复用**随机模块（确定性 RNG、权重选择）；
  - `packages/rpg-save`：**可复用**存档模块（槽位、校验和、摘要、缩略图）；
  - `packages/rpg-items`：**可复用**物品经济（背包、掉落、商店价格/库存、合成、快捷栏、装备套装加成）；
  - `packages/rpg-companion`：**可复用**伙伴/宠物（解锁条件、同行选择、好感喂食、主动技能、全队属性光环、战斗数据与菜单视图）；
  - `packages/rpg-narrative`：**可复用**叙事（任务状态机、对话运行器）；
  - `packages/rpg-cutscene`：**可复用**剧情演出核心（触发信号差异/匹配/一次性规则、步骤运行器与计时摘要）；
  - `packages/rpg-minigame`：**可复用**可插拔小游戏核心（`MiniGamePlugin` 契约、`MiniGameRuntime` 状态运行时、`MiniGameRegistry` 注册与配置校验）；
  - `packages/rpg-minigame-fishing`：**可复用**钓鱼小游戏插件（抛竿/咬钩窗口/收线判定、难度、按权重与旗帜鱼种、尺寸、结果聚合）；
  - `packages/rpg-minigame-dice`：**可复用**骰子猜大小小游戏插件（多回合押大/押小、每回合奖励金币、提前离开保留奖励）；
  - `packages/rpg-progression`：**可复用**成长（属性、队伍、天赋树、羁绊、成就、图鉴）；
  - `packages/rpg-world`：**可复用**世界（游戏时钟、天气、事件总线、A* 网格寻路/视线、NPC 巡逻路线与营业时间解析）；
  - `packages/rpg-status`：**可复用**状态效果（DoT/HoT、属性倍率、行动/技能封锁、解除与场景结算）；
  - `packages/rpg-puzzle`：**可复用**机关解谜（符文/开关组合、完成旗帜与奖励）；
  - `packages/rpg-combat`：**可复用**战斗（回合制战斗、敌方阶段、伙伴 guest 自动单位、奖励结算、自动战斗策略）；
  - `packages/rpg-core`：**兼容聚合包**，转发以上运行时模块；新代码优先依赖细粒度包；
  - `packages/rpg-input`：**可复用**输入模块（动作绑定、冲突检测、序列化、手柄解析与方向焦点导航）；
  - `packages/rpg-audio`：**可复用**音频模块（文件 BGM/SFX、程序化合成回退、音量分组/WebAudio 解锁）；
  - `packages/rpg-i18n`：**可复用**本地化模块（文本 key、语言回退、插值/复数、Intl 格式化、字体映射、语言注册表与 `translateDeep` 快照翻译）；`rpg-react` 的 `RpgI18nProvider` / `useTranslate` 提供 UI 词条上下文；
  - `packages/rpg-session`：**可复用**会话引擎（以 `RpgContentPack` 驱动探索/对话/任务/战斗/商店/小游戏/存档/结局）；
  - `packages/rpg-phaser-world`：**可复用** Phaser 网格世界（移动/碰撞/实体贴图/对象属性/按键、动态 NPC 巡逻/游荡/营业时间、明雷敌人视野追击/先制偷袭、区域触发与任务引导路径）；
  - `packages/rpg-phaser-cutscene`：**可复用** Phaser 剧情演出导演（镜头平移/缩放/震动/闪光/淡入淡出/复位与自定义命令）；
  - `packages/rpg-phaser-battle`：**可复用** Phaser 战斗舞台；
  - `packages/rpg-phaser-fx`：**可复用** Phaser Shader 效果层与昼夜环境光；
  - `packages/rpg-phaser`：**兼容聚合包**（资源清单、场景路由，转发 world/battle/fx）；
  - `packages/rpg-react`：**可复用** React UI 基础包（资源注入、UI 原语、主题、`useGameController`、`HelpPanel` 帮助/手册面板）；
  - `packages/rpg-react-hud`：**可复用** React HUD 包（小地图标记、快捷栏、天气视觉层与 `WorldMap` 世界地图组件）；
  - `packages/rpg-react-dialogue` / `rpg-react-battle` / `rpg-react-save` / `rpg-react-settings` / `rpg-react-hud` / `rpg-react-cutscene`：按功能拆分的 React 组件包（对话/战斗/存档/设置/HUD/剧情演出播放器）；
  - `packages/rpg-content-tools`：**内容工具**（引用/数值/资源校验、小游戏配置校验器注入、共享图集校验 `atlas`、线性对话 DSL；`@sylvie/rpg-content-tools/editor-io` 提供仅 Node 的版本指纹、乐观并发与原子写入；`@sylvie/rpg-content-tools/editor-project` 提供多游戏项目解析、manifest 读取、tsx 动态内容包加载与 JSON 表叠加）；
  - `packages/tsconfig` / `packages/eslint-config`：共享配置；
  - `contents/`：**游戏自定义层**，与可复用的 `packages/` 分离；每个游戏一个子目录：
    - `contents/moonlit/content`：**本作内容包**（角色/技能/物品/敌人/遭遇/任务/对话/商店/地图/成就/初始状态/规则/结局）；
    - `contents/moonlit/game`：**本作 Phaser 组合层**（世界对象解析、场景桥接、流程路由、存档存储、游戏素材）；
    - `contents/moonlit/ui`：**本作 React 组合层**（标题、HUD、菜单、商店、战斗 HUD、结局布局、界面素材）；
  - `templates/content-pack`：新游戏 JSON 内容包模板（content-config.json + data/*.json + 校验/占位图脚本）；
  - `templates/game-starter`：新游戏起步地图与素材；
  - `templates/map`：地图 JSON/ASCII DSL 模板；
  - 仓根 `scripts/editor.mjs` / `scripts/game.mjs` / `scripts/scaffold-content.mjs`：统一编辑器与游戏 CLI；`pnpm new:game` 生成完整可运行游戏并自动 install。

## 常用命令

```bash
cd rpg-monorepo
pnpm install
pnpm dev:desktop                 # electron-forge start
pnpm dev:map-editor              # Next.js 地图编辑器 http://localhost:5175
pnpm dev:dialogue-editor         # Next.js 对话编辑器 http://localhost:5176
pnpm dev:sprite-editor           # Next.js 精灵表编辑器 http://localhost:5177
pnpm dev:quest-editor            # Next.js 任务编辑器 http://localhost:5178
pnpm dev:data-editor             # Next.js 数据表编辑器 http://localhost:5179
pnpm dev:achievement-editor      # Next.js 图鉴/成就编辑器 http://localhost:5180
pnpm dev:cutscene-editor         # Next.js 剧情演出编辑器 http://localhost:5181
pnpm dev:minigame-editor         # Next.js 小游戏编辑器 http://localhost:5182
pnpm new:game my-rpg "我的 RPG"  # 生成完整可运行新游戏（content + game + ui + 素材 + game.config.json）
pnpm editor dev map my-rpg       # 统一编辑器入口（dev/build/start/list，可换 dialogue/sprite/quest/data/achievement/cutscene/minigame）
pnpm game validate my-rpg        # 校验内容与资源
pnpm game test my-rpg            # 内容测试
pnpm game dev my-rpg             # 运行指定游戏
pnpm game build my-rpg           # 打包指定游戏
pnpm game make my-rpg            # 生成安装包
pnpm game list                   # 列出游戏项目
pnpm typecheck                   # 全仓 tsc --noEmit
pnpm test                        # 全仓 vitest
pnpm validate:content            # 校验内容包引用与资源
pnpm assets:check                # 汇总内容资源清单并报告缺失
pnpm assets:placeholders         # 为缺失的图片资源生成占位 PNG
pnpm generate:schema             # 由 types 生成内容包 JSON Schema
pnpm new:content <name> "显示名"  # 从模板创建新内容包
python ../scripts/generate-map.py <layout.json> --check   # 校验地图 DSL
python ../scripts/generate-map.py <layout.json> --force   # 生成 Tiled 地图与元数据
pnpm lint                        # 全仓 ESLint（--max-warnings 0）
pnpm build:desktop               # electron-forge package
pnpm build:map-editor            # 地图编辑器生产构建
pnpm build:dialogue-editor       # 对话编辑器生产构建
pnpm build:sprite-editor         # 精灵表编辑器生产构建
pnpm build:quest-editor          # 任务编辑器生产构建
pnpm build:data-editor           # 数据表编辑器生产构建
pnpm build:achievement-editor    # 图鉴/成就编辑器生产构建
pnpm build:cutscene-editor       # 剧情演出编辑器生产构建
pnpm build:minigame-editor       # 小游戏编辑器生产构建
pwsh ../manage.ps1 up            # Docker Compose 部署八个编辑器（-Game <slug> 切换游戏，-Target minigame）
pwsh ../manage.ps1 status        # 编辑器容器状态与访问地址
pnpm make                        # NSIS 安装包
```

仓根生成素材：

```bash
python scripts/generate-assets.py
python scripts/generate-icons.py
```

## 分层与数据流

**权威状态**：`@sylvie/rpg-session` 的 `RpgSession` 持有唯一游戏状态（队伍、背包、金币、旗帜、任务、地图坐标、战斗、对话、商店），并通过构造参数注入 `RpgContentPack`。

**框架边界**（详见 `docs/架构与复用.md`）：
- 所有 `rpg-*` 框架包（含 `rpg-random` / `rpg-save` / `rpg-items` / `rpg-narrative` / `rpg-progression` / `rpg-world` / `rpg-status` / `rpg-puzzle` / `rpg-combat` / `rpg-phaser-*`）不得 import `content-moonlit` / `game` / `ui`，也不得绑定本作数据或贴图；
- 框架依赖通过接口、hooks、回调、内容表、资产解析器注入；
- 内容数据只放在 `contents/moonlit/content/src/data`；
- `rpg-session` 只接受 `RpgContentPack`，不得直接 import 任何具体内容包；具体内容包的集成测试放在 `contents/moonlit/content/test`；
- `packages/` 不得新增游戏专用包，也不得依赖 `contents/*`；
- UI 禁止 import Phaser；
- 新增跨层交互时优先扩展 `@sylvie/types` 契约，而不是直接 import 实现。

**命令流**：
- React UI → `RpgBridge`（实现 `GameController`）→ `RpgSession`；
- Phaser 世界场景 → `RpgBridge` 的 world API（`interact` / `travel` / `updatePosition` / `tryRandomEncounter`）→ `RpgSession`。

**状态流**：
- `RpgSession.buildSnapshot()` 生成不可变 `UiState`；
- `RpgBridge` 缓存快照并通知 React（`useSyncExternalStore`）；
- 场景通过 `RpgBridge.getState()` / `getBattleView()` / `hasFlag()` 读取所需信息。

**流程事件**：
- `GameEvent`：`enter-world` / `battle-start` / `battle-end` / `title`；
- `BattleEvent`：攻击、治疗、状态、倒下、升级、逃跑等，供 `BattleScene` 播放动画；
- `FlowDirector` 监听 `GameEvent`，通过 `@sylvie/rpg-phaser` 的 `SceneRouter` 切换 title / world / battle。

**UI 禁止 import Phaser**。需要新增交互时，扩展 `@sylvie/types` 的类型与 `GameController`，在 `RpgBridge` 与场景两侧实现。

## 核心模块

### 内容创作工具（`packages/rpg-content-tools/src/`）

- `validateContentPack(content, options)`：引用完整性、数值范围、可选资源文件检查（含遭遇 `victoryEffects`、成就图标、剧情演出触发器/步骤/媒体资源、小游戏定义与 `miniGameConfigValidators` 注入的插件配置校验、`openCustomScreen` screenId）；
- 资源清单：`collectContentAssets(content, { game })` / `contentAssetPath(kind, name, game)` 支持任意游戏目录；模板 `scripts/placeholders.ts` 提供 `assets:check` / `assets:placeholders`；
- `atlas`：`validateAtlasDocument` / `readPngDimensions` / 名称清洗 / 动画参数归一化，供精灵表编辑器、API 与 `validate:content` 共用；
- `@sylvie/rpg-content-tools/editor-io`（仅 Node）：内容版本 SHA-256 指纹、乐观并发冲突检测、临时文件 + rename 原子写入；
- `@sylvie/rpg-content-tools/editor-project`（仅 Node）：`resolveEditorProject`（`SYLVIE_GAME` / `SYLVIE_REPO_ROOT`，读取 `game.config.json`）、`listEditorProjects`、`loadEditorContent`（tsx 动态加载内容入口并叠加 `data/*.json` 表）与 `projectDataFile`；所有编辑器通过它支持任意 `contents/<game>`；
- `schema/content-pack.schema.json` + `parseContentPack`：TypeScript 类型生成 JSON Schema，AJV 运行时校验；
- `defineDialogue(script)`：线性对话 DSL，自动生成节点与 next 链；
- 对话条件支持旗帜/物品/任务/击杀/金币/羁绊值；
- `buildContentReferences` / `validateDialogueReferences`：编辑器共享引用索引与跨引用校验（含羁绊、机关开关、传送出生点、小游戏 ID 与 `startMiniGame`、`openCustomScreen` screenId、空必填项）；
- `defineQuest(script)` / `questStage`：任务 DSL；
- `templates/content-pack` + `pnpm new:content`：新内容包脚手架；
- 详细工作流见 `docs/内容创作指南.md`。

### 内容包（`contents/moonlit/content/src/`）

- `characters.ts`：角色基础/成长属性、初始装备、等级技能；`companions.ts`：伙伴解锁条件与属性光环；`shops.json`/`recipes.json`：商店货单与合成配方（数据表编辑器直接读写）；
- `skills.json` + `skills.ts`：玩家/敌方技能（支持冷却回合），数据表编辑器直接读写 JSON；
- `items.json` + `items.ts`：消耗品、装备、关键道具、素材与鱼类（`kind: 'fish'`），数据表编辑器直接读写 JSON；`enhancements.ts`：装备升级方案；`itemSets.ts`：装备套装（成员、档位与属性加成）；
- `enemies.json` + `enemies.ts`：敌人属性、技能权重、弱点/抗性、掉落与 HP 阶段，数据表编辑器直接读写 JSON；
- `encounters.ts`：普通遭遇与 BOSS，含 `victoryEffects`；
- `quests.json` + `quests.ts`：主线与支线阶段、条件、奖励；任务编辑器直接读写 JSON；
- `achievements.json` + `achievements.ts`：成就标题、描述、隐藏标记与 AND/OR 解锁条件树；成就编辑器直接读写 JSON；
- `dialogues.json`：对话节点图唯一数据源（条件路由、选项、效果、编辑器 layout 坐标）；`dialogues.ts` 只负责导入并导出 `DIALOGUES`；
- `cutscenes.json` + `cutscenes.ts`：剧情演出定义（视频/图片/文本/等待/淡入淡出/闪光/宿主命令步骤与旗帜/成就/进图触发）；
- `minigames.json` + `minigames.ts`：小游戏定义（`lake_fishing` 星落湖垂钓的钓鱼插件配置、`lucky_dice` 星灯骰子猜大小）；
- `game.config.json`（`contents/moonlit/` 根）：项目标识、显示名、窗口标题、`productName`/`executableName`/`appId`，供编辑器、桌面端别名与打包读取；
- 新游戏模板（`templates/content-pack`）采用 JSON 数据驱动：`src/data/content-config.json` 保存规则/初始/语言/品牌/结局，`characters/encounters/companions/itemSets/items/skills/enemies/shops/recipes/quests/dialogues/achievements/cutscenes/minigames/maps` 全部为 JSON；`content.ts` 仅组装导出 `CONTENT`；
- `shops.ts`：商店货单；
- 新设施地图（`tavern` 月灯酒馆、`library` 星见图书馆、`arena` 试炼竞技场、`game_hall` 星灯游戏厅）及 `layouts/*.map.json` 源；风见村广场新增设施招待 NPC；主线/支线任务阶段带地图目标标记，初始 quests 含 `world_guide` 启程指引；
- `maps.ts` + `maps.json`：地图名、尺寸、安全区与遭遇表（由脚本生成）；
- `weathers.ts`：晴朗 / 细雨 / 薄雾 / 落雪 / 雷雨定义与轮换规则；
- `skillTrees.ts`：三名角色的天赋树、前置节点、属性加成与提前解锁技能；
- `content.ts`：`MOONLIT_CONTENT`（`RpgContentPack` 实例），包含初始队伍/物品/金币/地图/任务、规则、天气、结局文本。

### 小游戏（`packages/rpg-minigame*`）

- `@sylvie/rpg-minigame`：`MiniGamePlugin` 定义 `normalizeConfig` / `validateConfig` / `createState` / `reduce` / `tick` / `getView` / `getResult` / `collectItemIds`；`MiniGameRuntime` 驱动动作与时间推进并锁定终态结果；`MiniGameRegistry` 按 `kind` 注册、校验配置与创建运行时；
- `@sylvie/rpg-minigame-fishing`：`FISHING_MINI_GAME_PLUGIN` 实现 `ready → waiting → bite → reeling → caught/escaped` 状态机；`cast` / `hook` / `reel` / `leave` 动作；`difficulty` 1–5 影响命中次数、判定区宽度、指针速度与容错；按 `weight` 与 `requiresFlag` 从鱼表随机；结果聚合为物品奖励；
- 内容契约：`RpgContentPack.miniGames`（`MiniGameDef`：`id` / `name` / `kind` / `config` / `requiresFlag` / `cost`）；`GameEffect` 新增 `startMiniGame`；
- 会话：`RpgSession.startMiniGame` 检查旗帜/扣除消耗并进入 `UiMode='minigame'`；`finishMiniGame(result)` 发放物品/金币/旗帜并回到探索；`getMiniGameView()` 暴露配置、引用物品与旗帜；读档/回标题清理活动小游戏；
- UI：`contents/moonlit/ui/src/minigame-screen.tsx` 暴露 `registerMiniGameRenderer(kind, component)` / `listMiniGameRenderers()`，内置注册 `fishing`（`FishingMiniGame` 用 `MiniGameRuntime` 本地 rAF 推进，空格/回车主操作、Esc 收竿，结果交给 `controller.finishMiniGame`）；新游戏复制完整 UI 层可直接扩展；
- 小游戏编辑器（`apps/minigame-editor`，5182）通过 `editor-project` 读写 `minigames.json`、校验钓鱼配置与收购价/概率预览；地图/对话编辑器深链到 `?id=<miniGameId>`；
- 触发器：`startMiniGame` 可从探索/对话、演出步骤（演出结束后进入）与战斗胜利效果（战斗结算结束后进入）触发；
- 地图对象类型 `minigame`（`minigameId` / `name` / `sprite` / `solid` / `hideFlag`）解析为 `InteractionTarget { kind: 'minigame', ... }`；对话编辑器支持 `startMiniGame` 效果；
- 内容校验：`contents/moonlit/content/scripts/validate.ts` 注入钓鱼配置校验器，校验鱼表、权重、难度、尺寸、时间参数与物品引用，以及地图 `minigame` 对象的 `minigameId`；
- 渔获：5 种鱼类 `fish` 物品均为 `sellable: true` 且价格不同；现有商店出售逻辑自动列出背包中的鱼并按 `sellMultiplier`（默认 0.5）收购。

### 会话适配（`packages/rpg-session/src/adapters/`）

- `stats.ts`：内容包角色/装备 → `rpg-progression` 的通用属性成长（函数接收 `RpgContentPack`）；
- `inventory.ts`：内容包物品校验 + 通用背包；
- `battle.ts`：`BattlePartyMember` / `BattleContent` / `BattleHooks` 适配器，核心规则在 `rpg-combat` 的 `TurnBattle`；
- `saving.ts`：`createSaveCodec(content)` + 通用 `SaveService`；摘要、旧存档默认字段与内容包绑定。

### 音频（`packages/rpg-audio/src/`）

- `AudioService` / `AudioSettings`：后端契约与音量分组，`getDebugState()` 仅供调试/冒烟；
- `AudioAssetManifest`：外部 BGM/SFX 文件清单（URL + 相对增益）；
- `AudioBufferStore` / `BufferedMusicPlayer`：按 URL 缓存并解码音频文件，循环 BGM 与淡入淡出；`collectBgmPreloadAssets` 与 `preloadBgm` 支持预加载；
- `SFX_DEFS`：程序化音效（光标/确认/攻击/治疗/升级/金币/开门/胜利等）；
- `BGM_DEFS` + `SynthMusicPlayer`：程序化循环 BGM（title/field/battle/boss/gameover/ending），作为文件缺失时的回退；
- `WebAudioManager`：文件优先、程序化回退、音量节点、自动播放解锁、SFX 预加载；
- `SilentAudioManager` / `createAudioManager(settings?, assets?)`：无浏览器环境回退；
- `RpgBridge` 负责模式 BGM、`bgmForMap` 地图曲目、战斗事件 SFX 与设置同步；旧版音量设置会迁移到新默认值。

### 输入（`packages/rpg-input/src/`）

- `InputBindings`：动作 → 键码数组、重绑定、冲突检测、JSON 序列化；
- `DEFAULT_RPG_BINDINGS`：方向/确认/取消/菜单默认绑定；
- `resolveGamepadActions`：标准手柄按钮与左摇杆解析；
- `pickFocusTarget`：按几何方向选择 UI 焦点目标；`@sylvie/rpg-react` 的 `useGamepadNavigation` 负责 DOM 焦点移动与 A/B/Start 操作；
- `@sylvie/rpg-react-settings` 的 `KeyBindingPanel` 与 `RpgBridge` 负责键盘重映射 UI、冲突提示、持久化与 Phaser 运行时热更新；
- `@sylvie/rpg-phaser-world` 的 `action-keys` 将绑定转换为 Phaser Key，`GridWorldController` 默认使用它。

### 复用运行时（细粒度领域包）

- `@sylvie/rpg-random`：`rng` 确定性随机与权重选择；
- `@sylvie/rpg-save`：`save` 槽位、序列化、校验和与缩略图；
- `@sylvie/rpg-items`：`inventory` / `loot` / `shop` / `crafting` / `quick-slots` / `sets`；
- `@sylvie/rpg-narrative`：`quests` / `dialogue`；
- `@sylvie/rpg-cutscene`：剧情演出触发差异/匹配/一次性规则、`CutsceneRunner` 与步骤计时摘要；
- `@sylvie/rpg-minigame`：插件契约、注册表与纯状态运行时；`@sylvie/rpg-minigame-fishing`：钓鱼插件；
- `@sylvie/rpg-progression`：`stats` / `party` / `skill-tree` / `affinity` / `achievements` / `bestiary`；
- `@sylvie/rpg-world`：`clock` / `weather` / `events` / `schedule` / `lighting`；
- `@sylvie/rpg-status`：`status` 状态定义、持续结算、属性倍率与封锁；
- `@sylvie/rpg-puzzle`：`puzzle` 开关状态、组合完成与视图；
- `@sylvie/rpg-combat`：`battle` / `auto-battle`（含天气等 `BattleModifiers`）；
- `@sylvie/rpg-core`：仅作为兼容聚合包转发以上模块，新代码优先依赖具体领域包；
- 不依赖 Phaser / DOM / 本作数据，全部可单测。

### 会话引擎（`packages/rpg-session/src/`）

- `session.ts`：新游戏 / 读档 / 回标题、探索/对话/战斗/小游戏/自定义界面/任务状态流转、通知与结局；`startMiniGame` / `finishMiniGame` / `getMiniGameView`；`openCustomScreen` / `closeCustomScreen` / `getCustomScreenView`；`openCustomScreen` 与 `startMiniGame` 支持对话/演出/战斗效果触发；
- `snapshot.ts`：纯函数构建 `UiState`（队伍、任务、成就、图鉴、商店、对话等视图）；
- `shop-actions.ts`：商店库存刷新、购买/出售；
- `menu-actions.ts`：场景道具、快捷使用、装备、天赋、合成与强化；
- 地图交互、宝箱、告示牌、存档点、回复之泉；
- 对话运行时：使用 `DialogueRunner`（条件路由/选项/效果由内容包/会话注入）；
- 任务推进与奖励：使用 `rpg-narrative` 的任务状态机；
- 入队等级规则、初始状态、主任务、结局文本来自 `RpgContentPack`，支持按羁绊值选择结局变体；
- 战斗开始/指令/结束、失败进入 Game Over、胜利后回到探索。

## 存档

- 3 个手动槽（1–3）+ 自动槽（0）。
- 桌面端：`apps/desktop/src/main.ts` 的 `save:read/write/delete` IPC，写入 `app.getPath('userData')/saves/slot-N.json`；
- 浏览器回退：`contents/moonlit/game/src/save-storage.ts` 使用 `localStorage` 的 `sylvie.save.N`；
- 序列化/校验/摘要：`packages/rpg-session/src/adapters/saving.ts` 的 `createSaveCodec(content)` + `rpg-save` 的 `SaveService`；
- 存档校验和：`rpg-save` 的 `saveChecksum` 写入 `checksum`，读取时校验；旧存档无校验和仍可读取；
- 存档迁移：`rpg-save` 的 `createSaveMigrator` 校验单步迁移链；`createSaveCodec` / `createGameSaveService` / `parseSavePayload` 接受 `migrations`，读取旧版本时先迁移再补默认字段；本作 `saveVersion` 为 2，v1→v2 迁移补齐 `companions`；
- 存档缩略图：桌面端通过 `bridge.setThumbnailProvider` 注入 Phaser 截图，`SaveService.write(slot, state, { thumbnail })` 写入 `SaveSummary.thumbnail`；
- 存档加密：Electron 主进程使用 `safeStorage` 加密写入（`ENC1:` 前缀），读取时解密；旧明文存档兼容；
- 云存档：`@sylvie/rpg-save` 的 `createHttpSaveStorage` 提供 GET/PUT/DELETE REST 适配；
- 设置：`sylvie.settings`；按键绑定：`sylvie.bindings`；
- 自动存档：地图切换（`WorldScene` 的 `markMapEntered`）与 BOSS 战胜利后（`RpgBridge.battleFinish`）。
- 小游戏中间状态不写入存档；读档/回标题清理活动小游戏，奖励在 `finishMiniGame` 时写入持久状态。
- 存档结构版本号在内容包 `rules.saveVersion`；修改结构时需做兼容与旧档默认字段补全。

## 素材与地图

- `scripts/pixel_art.py`：离屏像素绘制 tileset、角色行走图、立绘、敌人、背景、UI 图标；
- `scripts/mapgen.py`：程序化布局 + 显式对象生成标准 Tiled JSON（ground/decor/collision/objects）；
- `scripts/generate-map.py`：读取 JSON 地图 DSL，生成 Tiled JSON 并更新 `maps.json`；
- `scripts/generate-assets.py`：统一输出到
  - `rpg-monorepo/contents/moonlit/game/assets/`（含 `tilesets/main.json` 图块名称/阻挡元数据）
  - `rpg-monorepo/contents/moonlit/ui/assets/`
  - `rpg-monorepo/contents/moonlit/content/src/data/maps.json`
  - `docs/screenshots/maps/`
  - 默认保留已存在地图文件（含地图编辑器修改），只生成缺失地图；`--force-maps` 才按 `mapgen.py` 重建内置地图；小地图与地图预览统一从最终 Tiled JSON 生成
- 通用世界控制：`@sylvie/rpg-phaser-world` 的 `GridWorldController`；
- 通用世界贴图：`@sylvie/rpg-phaser-world` 的 `world-sprite` 提供 `readWorldVisual` / `createWorldEntitySprite`，支持外部大图按 `scale`、`displayHeight` 等比缩放，以及 `originY`/`offsetY` 锚点；`GridWorldConfig.playerSizing` 可调整玩家精灵；
- 本作对象解析：`contents/moonlit/game/src/world-adapter.ts`（`parseGameWorldObjects` / `createGameEntitySprite`）；
- 地图对象类型：`spawn` / `transition` / `npc` / `chest` / `sign` / `savepoint` / `spring` / `minigame`（`minigameId` / `name` / `sprite?` / `solid` / `hideFlag?`）；
- NPC 属性：`dialogue` / `sprite` / `hideFlag` / `solid` / `name` / `schedule`（always/day/night）；图集 NPC 可加 `animation`、`scale` / `displayHeight`、`originY`、`offsetY`（如未来人 `displayHeight: 31, originY: 1, offsetY: 16`）；BOSS 使用 `enemy:<id>` 贴图；
- 传送属性：`targetMap` / `targetSpawn` / `requiresFlag` / `blockedText`；
- 小游戏对象示例：星落湖 `minigame_lake_fishing` 指向 `lake_fishing`，使用 `fishing_spot`（128×128 行走图布局首帧）精灵；
- 碰撞来自隐藏 `collision` 图层 + Tiled tile property `collides`；NPC 阻挡由通用控制器维护。

**设计分辨率**：960×540（16:9），TILE_SIZE = 32。小地图（室内）在场景中居中并固定相机；大地图相机跟随玩家。

**资源清单**：`contents/moonlit/game/src/assets.ts` 使用 Vite glob 自动扫描 characters/enemies/battle/backgrounds/maps/atlases，新增素材无需手改 import；地图 Tiled JSON 由 `WorldScene.preload` 按当前地图加载；战斗背景/敌人/战斗立绘由 `BattleScene.preload` 按战斗视图加载；`assets/atlases/<name>.png` + `<name>.json` 会注册为 Phaser atlas，JSON 的 `animations` 展开为 `<atlasKey>-<animationName>` 帧名动画，顶层 `animationSettings` 为每个动画提供可选 `frameRate`/`repeat`/`yoyo`（缺省 8 / -1 / false），`pnpm validate:content` 校验图集成对、PNG 尺寸、帧/动画引用与地图 NPC 的贴图/动画/帧。

**音频资源**：`contents/moonlit/game/assets/audio/{bgm,sfx}` 由 `game/src/audio-assets.ts` 的 Vite glob 注册；`AUDIO_ASSETS` 配置文件 URL 与相对增益，`MAP_BGM` 按地图选择 BGM，`createGameAudio()` 交给 `RpgBridge`。新增/替换音频文件无需改代码，保持同名即可。

**地图 DSL**：`templates/map/` 提供示例；本作地图 DSL 源文件放在 `contents/moonlit/content/layouts/`（如 `star_sanctum.map.json`）；`scripts/generate-map.py` 支持 JSON 布局、ASCII 图例、对象列表与元数据合并。

**地图编辑器**：`apps/map-editor` 通过 `editor-project` 读取 `contents/<game>/game/assets/maps` 与 `content/src/data/maps.json`，通过 Next.js Route Handler 保存 Tiled JSON 与地图元数据；支持 1–3 格笔刷、矩形选区（`M`）与剪贴板粘贴/盖章、对象复制、图层锁定/可见性保护；服务端扫描真实角色/敌人 PNG 与图集 JSON 构建贴图/动画/帧引用，按运行时语义校验 `enemy:<texture>` 与图集动画 key，NPC 检查器支持 `frame`/`displayWidth`/`originX`/`offsetX`/`depth`/巡逻/游荡/营业时间；支持对象类型 `gather` / `breakable` / `waystone` / `secret` / `area_trigger` / `field_enemy` 及天气/旗帜条件、物品/遭遇/演出引用校验；地图属性支持世界地图坐标/区域/隐藏节点与快速旅行配置；地图与 `maps.json` 使用 `editor-io` 原子写与乐观并发版本；使用说明见 `docs/地图编辑器.md`。

**对话编辑器**：`apps/dialogue-editor` 以 React Flow 编辑 `contents/<game>/content/src/data/dialogues.json`；支持羁绊条件往返、空文本节点效果、选项 `next` 兜底、任务阶段严格匹配、任务奖励/完成旗帜、`takeItem`/`takeGold`/`rest` 拒绝语义、`startMiniGame` / `openCustomScreen` 效果、羁绊/机关模拟与校验；支持命名预览情景（localStorage + JSON 导入导出）和从选中节点开始预览；使用 `editor-io` 原子写 + `baseVersion` 409 冲突保护，使用说明见 `docs/对话编辑器.md`。

**精灵表编辑器**：`apps/sprite-editor` 的 `src/lib/sprite-model.ts` 提供网格切分、alpha 连通区域自动查找、固定列数打包、动画分组与 TexturePacker JSON Hash 生成；支持选区帧重排/编号、统一 `sourceSize` trim、动画成员/FPS/repeat/yoyo 编辑并写入顶层 `animationSettings`；`GET/POST /api/atlas` 提供已有图集资产库、打开重打包、引用扫描、覆盖确认与原子保存；切分可“送入制作器”；共享 `validateAtlasDocument` / `readPngDimensions` 同时用于编辑器、API 与 `validate:content`；`@sylvie/rpg-phaser` 的 `AssetManifest.atlases` / `AnimationAsset`（含 `frameRate`/`repeat`/`yoyo`）与 `contents/moonlit/game/src/assets.ts` 负责运行时加载；世界场景用 `GridWorldConfig.playerIdleFrames` 指定 atlas 字符串帧名，使用说明见 `docs/精灵表编辑器.md`。「视频 / 序列帧工坊」（`src/components/SequenceStudio.tsx` + `src/lib/sequence-model.ts` / `sequence-edit.ts` / `media-extract.ts` / `gif-codec.ts` / `webm-export.ts` / `svg-export.ts`）以纯 RGBA 帧缓冲流水线提供视频时间范围 + FPS 一键抽帧、GIF 解码（`maxFrames`/`maxBytes` 预算）与按 FPS 重采样/恢复原始帧与循环、SVG/图片追加、色键抠图（容差/羽化/溢出抑制并保留半透明渐变，可选仅边缘连通背景且保留主体内部同色，前景仍去溢色）、透明清理（保留/增强/二值化）、任意分辨率缩放（contain/cover/stretch + 最近邻/预乘 alpha 双线性/区域平均）、公共/逐帧透明边裁剪、手动裁剪区域、Alpha 质心/边界中心对齐稳定（可扩展画布防裁切）、亮度/对比度/饱和度、翻转/旋转/偏移、像素画笔（擦除/绘制/恢复，软边与透明度）、魔术棒擦除（连通/全局）、逐帧名称时长草稿提交与排序增删、重复/跳变/闪回检测与定位（根代表、透明度加权、混合尺寸 contain 比较）、相邻/全局去重（指纹去重与合并时长、`removedMap` 保留下标）、撤销重做（快照输出尺寸、192MB 字节上限、最多 10 步）、预览背景/固定倍率 CSS 缩放/洋葱皮/像素 RGBA、键盘快捷键与切页保留状态；导出透明 PNG 序列 ZIP（附 `sequence.json`，可选精灵表 + atlas JSON）、GIF（1-bit 透明/铺底、量化与抖动）、WebM（浏览器 WebCodecs VP8/VP9 + 无依赖 EBML 封装，受编码器限制为不透明背景）、透明动画 SVG（内嵌 PNG + SMIL、首帧静态回退），并可按输出尺寸送入制作器；导入与导出含统一内存/帧数预算保护；说明见 `docs/精灵表编辑器.md`。

**编辑器闭环**：八个编辑器共享 `@sylvie/rpg-content-tools` 的引用/校验/图集/写入底座与 `editor-project` 多游戏项目解析（`SYLVIE_GAME`，页面显示当前项目名/路径；模板/新游戏无需修改编辑器代码），地图 NPC ↔ 对话可双向跳转（`?dialogue=` / `?map=&object=`），物品/敌人/任务/成就可深链到对应编辑器；地图、对话、任务、数据表、成就保存均接入版本冲突保护；数据表与成就编辑器按请求从磁盘刷新 JSON 引用与资源；`pnpm validate:content` 同时校验内容包、地图对象、图集 PNG/JSON/尺寸/动画、剧情演出、小游戏/钓鱼配置与地图 NPC 引用；详见 `docs/内容开发闭环.md`。

**剧情演出系统**：`@sylvie/rpg-cutscene` 负责旗帜/成就/进图触发差异与一次性规则；`RpgSession` 提供 `pollCutsceneTriggers` / `advanceCutscene` / `skipCutscene` / `playCutscene`，用 `UiMode='cutscene'` 锁定世界输入并在 `GameState.playedCutscenes` 记录已播放演出；`@sylvie/rpg-react-cutscene` 的 `CutscenePlayer` 渲染视频/图片/字幕/等待/淡入淡出/闪光/宿主命令；`WorldScene` 通过 `@sylvie/rpg-phaser-cutscene` 执行 `camera.*` 命令并额外提供 `world.refresh`（重载地图使旗帜控制的隐藏对象/地图变化生效）。内容位于 `contents/moonlit/content/src/data/cutscenes.json`，媒体位于 `contents/moonlit/ui/assets/cutscenes/`；详见 `docs/剧情演出.md`。

**数据驱动品牌与自定义 UI**：`RpgRules.branding`（`RpgBrandingConfig`）经快照 `UiState.branding` 下发标题画面/窗口标题/主题色，内容即可换品牌；`GameEffect.openCustomScreen` → `UiMode='custom'` + `UiState.customScreen` + `GameController.closeCustomScreen()`，游戏 UI 层通过 `registerCustomScreen(id, Component)` 注册界面组件（`CustomScreenLayer` 兜底显示未注册提示）；`registerMiniGameRenderer` 注册/覆盖小游戏渲染器。新增自定义界面无需修改 `packages/` 或 `apps/desktop`。详见 `docs/自定义UI.md`。

**可插拔小游戏系统**：`@sylvie/rpg-minigame` 提供插件契约、注册表与纯状态运行时；`@sylvie/rpg-minigame-fishing` 实现星落湖垂钓（抛竿、咬钩窗口、收线判定、难度、按权重与 `requiresFlag` 随机鱼种）。内容位于 `contents/moonlit/content/src/data/minigames.json`，鱼种作为 `kind: 'fish'` 物品进入 `items.json`，可在地图以 `minigame` 对象或对话 `startMiniGame` 效果触发；`RpgSession` 管理 `UiMode='minigame'`、进入条件/消耗与结果结算，`MiniGameScreen` 按 `kind` 登记渲染器并本地推进运行时；不同鱼类在商店按不同价格出售。详见 `docs/小游戏系统.md`。

**编辑器部署**：`scripts/docker-compose.yml` 用同一个镜像运行 `sylvie-map-editor`（5175）、`sylvie-dialogue-editor`（5176）、`sylvie-sprite-editor`（5177）、`sylvie-quest-editor`（5178）、`sylvie-data-editor`（5179）、`sylvie-achievement-editor`（5180）、`sylvie-cutscene-editor`（5181）与 `sylvie-minigame-editor`（5182），将 `rpg-monorepo/contents` 挂载到 `/app/contents` 以便写回内容，并通过 `SYLVIE_GAME` 选择游戏；根目录 `manage.ps1` 提供 up/down/build/logs/status/validate/backup/dev/open/shell 等操作（`-Game <slug>`、`-Target sprite/quest/data/achievement/cutscene/minigame`）；`next.config.ts` 设置 `serverExternalPackages: ['tsx']`。Dockerfile 在 `rpg-monorepo/docker/editors.Dockerfile`，说明见 `scripts/README.md`。

## Phaser 4 注意事项

- `Scene` 类型只声明 `update`，子类用 `override`；`create` / `preload` 不加 `override`；
- 填充式染色使用 `setTint(color).setTintMode(Phaser.TintModes.FILL)`，不要用已弃用的 `setTintFill`；
- 渲染为 WebGL；`pixelArt: true` + `roundPixels: true`；
- Tilemap layer 的返回类型包含 `TilemapGPULayer`，碰撞层在场景中显式断言为 `TilemapLayer`；
- 网格世界用补间移动（150ms/格），不是 Arcade Physics；碰撞通过 `collisionLayer.getTileAt()` 与 NPC 阻挡集合判断；
- 对话 / 菜单关闭后有 220ms 输入冷却，防止确认键穿透；
- 战斗演出由 `@sylvie/rpg-phaser-battle` 的 `BattleStage` 负责，场景只负责订阅事件与切换。

## React 覆盖层

- `RpgOverlay` 用 `RpgAssetProvider` 注入本作图标/立绘，按 `UiState.mode` 切换界面（含 `minigame` 的 `MiniGameScreen`、`custom` 的 `CustomScreenLayer`），并应用 `UiState.branding` 标题与主题色；天气视觉由 Phaser 场景内的 `ShaderEffectLayer` 渲染，HUD 显示天气状态；
- 新游戏 `ui/src` 与 `game/src` 由 `pnpm new:game` 从示例壳复制并自动改写内容包引用（`@sylvie/content-<game>` / `CONTENT`），新游戏可自由修改自身 UI/场景层而无需改 `packages/`；
- UI 原语来自 `@sylvie/rpg-react`；对话框、存档/设置面板、战斗指令面板、小地图分别来自 `rpg-react-dialogue` / `-save` / `-settings` / `-battle` / `-hud`；
- 文本速度影响 `DialogueBox` 打字机；战斗演出速度影响 `BattleStage` 事件间隔；
- 本作 UI 只保留标题、HUD、菜单布局、商店、战斗 HUD、结局等游戏特有布局；
- 样式分为 `@sylvie/rpg-react/styles.css`（通用主题）与 `contents/moonlit/ui/src/styles.css`（本作布局），渲染入口按此顺序引入。

## 调试钩子

页面加载后可访问：

- `window.__sylvieGame`：Phaser.Game；
- `window.__sylvieWorld`：当前 WorldScene；`playerTileX` / `playerTileY` / `facingDirection` / `isMoving` / `debugState` 为只读代理，实际状态在 `GridWorldController`；
- `F2`：游戏内调试面板（传送/开战、小游戏、物品、金币、等级、旗帜、回满、遇敌开关）；
- `window.__sylvieBridge.debugStartMiniGame(id)`；
- `window.__sylvieBridge`：RpgBridge；
  - `__sylvieBridge.debugStartBattle('plains_slimes')`；
  - `debugStartDialogue('villager')` / `debugOpenShop('village_shop')` / `debugTriggerEnding()`；
  - `debugStartMiniGame('lake_fishing')`；
  - `__sylvieBridge.debugEnterMap('forest', 'from_plains')`；
  - `__sylvieBridge.getState()` / `getGameState()`。

这些钩子用于自动化冒烟测试与 DevTools 调试，不参与正常游戏逻辑。

## 测试

- `@sylvie/rpg-core`：13 项跨包集成测试（属性/背包、任务/成就、对话、事件/战斗）；
- `@sylvie/rpg-save`：14 项存档槽位/校验和/缩略图/加密存储/HTTP 云存档/版本迁移测试；
- `@sylvie/rpg-items`：27 项背包/合成/配方解锁/商店/共享库存/强化/快捷栏/装备套装测试；
- `@sylvie/rpg-companion`：11 项伙伴解锁/视图/好感/主动技能测试；
- `@sylvie/rpg-progression`：10 项队伍/天赋树/羁绊测试；
- `@sylvie/rpg-world`：24 项游戏时钟/天气/NPC 日程/环境光/A* 寻路/营业时间与巡逻路线测试；
- `@sylvie/rpg-status`：3 项状态效果测试；
- `@sylvie/rpg-puzzle`：4 项机关开关/完成/视图测试；
- `@sylvie/rpg-combat`：17 项自动战斗/敌人阶段/伙伴参战/环境修正/前后排/技能冷却/先手偷袭测试；
- `@sylvie/rpg-random` / `@sylvie/rpg-narrative`：由 `rpg-core` 集成测试覆盖；
- `@sylvie/content-moonlit`：59 项 vitest（6 项内容引用完整性 + 48 项月影会话集成 + 2 项 JSON Schema 校验 + 3 项世界探索闭环测试，含第二章成就、商店限购/特殊货币、鱼类收购价、快捷道具、场景状态、套装、伙伴、星见之间、英文快照/多行对话、启程指引任务、世界地图/快速旅行与二周目继承）；
- `@sylvie/rpg-input`：10 项绑定/手柄/焦点导航测试；
- `@sylvie/rpg-audio`：9 项混音/SFX/BGM/文件缓存/预加载/后端回退测试；
- `@sylvie/rpg-i18n`：7 项回退/插值/复数/格式化/语言注册表/字体/深度翻译测试；
- `@sylvie/rpg-content-tools`：50 项校验/Schema/DSL/内容引用/资源清单/PNG 占位图/图集共享校验/剧情演出与小游戏定义/startMiniGame/openCustomScreen/递归 OR 条件校验/编辑文件原子写入与版本冲突/`editor-project`（任意项目解析、JSON 叠加、损坏容错）测试；
- `@sylvie/rpg-cutscene`：32 项触发差异/匹配/一次性规则、播放器步骤边界、运行器与计时摘要测试；
- `@sylvie/rpg-minigame`：6 项插件注册/配置校验/运行时动作与时间推进测试；
- `@sylvie/rpg-minigame-fishing`：14 项配置归一化/校验、加权与旗帜选鱼、难度参数、抛竿/咬钩/收线/逃脱/提前离开测试；
- `@sylvie/rpg-session`：27 项 vitest（通用会话、时间推进、天气推进、队伍互换、装备隔离与后备换装、天赋点与升级、状态机流转、旧档补全与净化、语言切换快照翻译、成就元数据透传与自定义键、剧情演出触发/跳过/存档记录/playCutscene 效果、小游戏进入/消耗/结算/读档清理/startMiniGame/演出触发、自定义界面 openCustomScreen 负载与关闭、对话条件 anyOf 递归求值、商店营业时间、世界对象冷却/采集/秘密/区域事件/明雷战斗、世界地图与快速旅行，不依赖本作内容）；
- `@sylvie/game`：8 项 vitest（桥接存档/继续、战斗指令、商店、音频设置、无障碍设置、按键绑定、无 localStorage 存档失败、调试动作）；
- `@sylvie/map-editor`：47 项 vitest（地图创建、碰撞同步、填充、图层补齐、对象/锁定、尺寸调整、序列化、方形笔刷、对象复制、图层重排、矩形选区/剪贴板/快速补格、资源/图集引用与保存安全、可达性 BFS、跨地图连接图谱与断链/孤儿检测、NPC 巡逻/营业时间与新对象类型/世界地图元数据校验）；
- `@sylvie/dialogue-editor`：36 项 vitest（节点改名/删除、端口连线、校验、自动布局、规范化、标签备注、节点搜索、统计、预览路径覆盖、羁绊/机关/任务语义、空文本效果与选项兜底、`playCutscene`/`startMiniGame`/`openCustomScreen` 引用与预览中断、递归 OR 条件组 anyOf、预览情景、任意节点起步、项目解析/新游戏 JSON 叠加）；
- `@sylvie/sprite-editor`：112 项 vitest（原有 27 项网格切分/连通区域/紧凑装箱/洋葱皮/打包 JSON/图集校验/引用扫描，另 85 项序列帧工坊：变换/区域平均/连通抠图/半透明/去重/重采样、像素画笔/魔术棒/对齐、GIF 编解码与预算、WebM EBML 封装、动画 SVG、媒体尺寸与文件类型辅助）；
- `@sylvie/quest-editor`：52 项 vitest（新建/容错规范化/引用校验/阶段操作/条件类型、流程索引与诊断、剧情演出触发来源、任务依赖/时间线/环检测、任务沙盒状态机/HUD/奖励、撤销重做历史、服务端版本与校验/项目解析、阶段地图标记规范化与范围校验）；
- `@sylvie/data-editor`：82 项 vitest（五表物品/技能/敌人/商店/配方模型与校验、商店营业时间、CSV 往返/差异/合并、批量数值编辑、自动战斗结束状态、确定性种子、请求级上下文与服务端版本）；
- `@sylvie/rpg-phaser-battle`：2 项对象池测试；
- `@sylvie/rpg-phaser-cutscene`：25 项镜头/命令/颜色解析与参数回退测试；
- `@sylvie/rpg-react-cutscene`：9 项播放器资源解析/音量/确认步骤/进度工具测试；
- `@sylvie/achievement-editor`：35 项 vitest（默认值、规范化、嵌套条件/可选语义/形状容错校验、摘要、敌人旗帜引用索引、列表筛选重排、条件模拟器、条件来源/可达性与演出关联、服务端动态读取与版本）；
- `@sylvie/cutscene-editor`：63 项 vitest（剧情演出模型/触发器/步骤/媒体校验、引用与旗帜来源索引、触发器试算、媒体 HTTP Range 与路径安全、版本化读取与保存）；
- `@sylvie/rpg-minigame-dice`：4 项 vitest（骰子配置归一化/校验、多回合猜大小、提前离开与终态保护）；
- `@sylvie/minigame-editor`：21 项 vitest（模型规范化/概率与收购价/验证、骰子配置校验、临时项目加载保存/冲突/缺失回退）；
- 全仓当前共 **833 项** vitest 测试；
- `apps/desktop/scripts/e2e-smoke.mjs`：真实打包产物的 Electron Playwright E2E（标题 → 新游戏 → 中英切换 → 存档 → 回标题 → 读档 → 切换地图 → 隐藏圣所 → 剧情演出（视频/图片/跳过/镜头命令与地图刷新）→ 对话 → 钓鱼小游戏（抛竿/咬钩/收线/结算）→ 商店出售鱼类 → 战斗（按需纹理）→ 结局），使用临时 userData；另外已验证脚手架新游戏可打包、以品牌标题启动并进入钓鱼小游戏；
- 打包后的 Electron 已通过 Playwright `_electron` 验证窗口、资源与 IPC 存档文件。

## 代码约定

- 全仓 ESM；TypeScript strict + `noUncheckedIndexedAccess` + `noImplicitOverride` + `verbatimModuleSyntax`；
- 类型导入用 `import type`；
- 注释、UI 文案、提交信息用中文；标识符用英文；
- 所有包均为源码直出（`exports` 指向 `src/index.ts`），由 Vite 直接编译；
- 修改共享类型后跑全仓 `pnpm typecheck`；
- 框架包保持“零本作依赖”；本作适配代码放在 `core` / `game` / `ui`；
- UI 层禁止直接 import Phaser / 场景；
- 新增可复用逻辑时按领域优先放进对应的细粒度包（如 `rpg-items` / `rpg-combat` / `rpg-phaser-world`），并补测试；`rpg-core` / `rpg-phaser` 只做兼容聚合。

## 已知范围

- 音频已接入 7 个 BGM 与 20 个 SFX 文件，按地图/模式切换并循环；未覆盖的事件仍回退程序化合成，暂无语音文件；
- 键盘按键重映射已接入设置与 Phaser 热更新；手柄方向键/A/B/Start 已接入 UI 焦点导航；设置支持界面文字缩放、减少动效、高对比度与简体中文/English 切换；内容词条以中文原文为 key，缺失回退中文；无官方云后端；
- 成就/图鉴已接入菜单与存档；成就元数据（点数/分类/图标）已透传 UI 快照；`custom` 条件键可通过 `RpgSession.setCustomKey` 由游戏逻辑写入并随存档补全；内容包与通用会话已拆分；
- 地图编辑器支持单 tileset、未压缩图块层与第一个对象层、1–3 格笔刷、对象复制、矩形选区/剪贴板粘贴盖章、spawn 多源 BFS 可达性分析（不可达对象/出生点/传送区域警告）与跨地图连接图谱（transition + 对话 warp、断链/孤儿/重复检测）；服务端按真实资源校验 NPC 贴图/图集动画/帧，保存前拒绝 error 级内容问题并带版本冲突保护；不支持无限地图、自动图块与多对象层编辑；
- 小游戏：`@sylvie/rpg-minigame` + `@sylvie/rpg-minigame-fishing` 可插拔框架与湖边钓鱼；支持抛竿/咬钩/收线时机、权重与旗帜鱼种、难度/尺寸、提前离开保留渔获、结果入背包与商店出售；当前仅内置钓鱼插件，后续小游戏按插件契约扩展（需在 UI `MINIGAME_RENDERERS` 登记渲染器）；
- 剧情演出：支持旗帜/成就/进入地图/手动/`playCutscene` 效果触发的一次性（可配置重播）演出，视频/图片/文本/等待/淡入淡出/闪光与 Phaser 镜头命令（`world.focus` / `world.refresh`）；步骤可携带 `effects`，`world.refresh` 可重新载入地图让隐藏对象/地图变化生效；支持跳过、存档记录与英文词条；可在 `apps/cutscene-editor`（5181）中可视化编辑触发器/步骤/effects JSON、用 `CutscenePlayer` 预览并版本化保存；暂无逐帧动画/语音字幕与本地化覆盖编辑；
- 精灵表编辑器支持单图集、固定网格与紧凑装箱（高度降序 shelf）、洋葱皮预览、动画成员/FPS/循环/往返与 `animationSettings` 运行时元数据、已有图集资产库/覆盖确认/切分送制作器；「视频 / 序列帧工坊」支持 MP4/WebM 抽帧（浏览器 `<video>` 可解码格式，不内置 ffmpeg）、GIF 解码（预算限制）与按 FPS 重采样、PNG/JPG/WebP/BMP/AVIF/SVG 帧追加、色键与边缘连通抠图、透明清理、任意分辨率重采样（含区域平均）、透明边/手动裁剪、帧对齐稳定、像素画笔（擦除/绘制/恢复）、魔术棒、调色/翻转/旋转/偏移、逐帧精修、重复/跳变/闪回检测与定位、相邻/全局去重、撤销重做与 PNG 序列/GIF/WebM/SVG 导出，切换顶部模式保留工坊状态；GIF 仅 1-bit 透明且不保留有限循环次数，WebM 受浏览器 WebCodecs VP8/VP9 编码限制为不透明铺底（PNG/SVG 保留完整 alpha），逐帧像素编辑不含图层/套索/克隆图章，对齐仅平移；暂不支持九宫格、手动 Trim 边界、MaxRects/旋转或多图集；
- 世界探索与生活感：NPC 支持巡逻/游荡/昼夜与营业时间但无动态人群避让与完整作息表；明雷敌人支持视野/追击/先制/偷袭/刷新但非战棋格子战斗；世界地图节点按 MapMeta 坐标排列、探索度按到访地图/激活传送石计算；采集/破坏物/区域事件/天气/显现旗帜/隐藏通路/快速旅行已接入地图编辑器与校验；城镇设施（酒馆/图书馆/竞技场/游戏厅/悬赏）与冒险手册/首次战斗提示/启程指引任务已接入；暂无种植/烹饪独立系统、可破坏地形与多层地图编辑；
- 世界时间/昼夜/天气已接入移动、旅店休息、存档、HUD、遇敌倍率、元素/命中战斗修正、NPC 日程与 GPU Shader 天气层；昼夜环境光已接入，动态逐光源与环境音钩子待接入；
- 队伍编组已接入出战/后备、队长、前/后排站位与菜单；后排降低物理输出与承受，敌方单体攻击优先前排；当前剧情有 4 名角色，星光试炼后星见者加入；出战位 3 人，后备 UI 开始实际使用；
- 状态效果已支持通用定义、DoT/HoT、属性倍率、行动/技能封锁、战斗 UI、场景时间结算与 HUD 图标；状态动画待扩展；
- 设置支持故事/标准/困难难度，敌人属性与奖励倍率叠加二周目缩放；合成工房与装备强化已接入配方、材料/金币、产物、配方解锁与菜单；装备套装按件数累计属性并显示在状态页；伙伴提供全队属性光环、好感喂食、主动技能与可选自动参战；暂无随机品质与独立召唤技能；
- 新游戏：`pnpm new:game <slug> "显示名"` 生成 JSON 内容包 + 完整 `game/`、`ui/` 层 + 起始村庄地图/素材 + `game.config.json`（品牌/打包信息），自动 `pnpm install --prefer-offline`；`pnpm editor dev/build/start <editor> [game]` 与 `pnpm game list/info/validate/test/typecheck/dev/build/make` 统一入口；桌面端与八个编辑器按 `SYLVIE_GAME` 支持多游戏；脚手架复制示例壳后自动替换内容包引用，新游戏 UI 与游戏逻辑可独立修改，无需改 `packages/` 或 `apps/desktop`；
- 自定义 UI：`rules.branding` 数据驱动标题/窗口标题/主题色；`openCustomScreen` + `registerCustomScreen` 自定义界面；`registerMiniGameRenderer` 小游戏渲染器注册；`docs/自定义UI.md`；自定义界面/小游戏 React 组件属于游戏 UI 层代码；
- 编辑器之间的新增/改名引用多数需要刷新页面同步（数据表/成就/演出按请求重读 JSON 引用，部分静态 TS 内容仍需重载进程）；物品/技能/敌人/任务/成就/商店/配方已迁移到 JSON，遭遇/角色等仍由 TypeScript 数据表维护；地图/对话/任务/数据表/成就/演出均接入 `editor-io` 原子写与乐观并发；任务提供依赖/时间线分析与沙盒，成就提供条件来源/可达性与模拟器，演出提供引用/来源分析与触发器试算，数据表提供批量数值编辑与 CSV 差异合并；
- 两章完整通关约 30–60 分钟，后续可扩展地图、随机品质装备、更多状态等。

## 重要文档

- `docs/架构与复用.md`：分层、依赖方向、新 RPG 项目接入步骤与代码示例；
- `docs/模块API.md`：各包主要 API 与注入契约速查；
- `docs/音频系统.md`：BGM/SFX 映射、音效生成、音量与预加载；
- `docs/本地化.md`：内容包语言表、设置与存档、快照翻译、React 词条与新增语言步骤；
- `docs/打包与发布.md`：Windows NSIS 与 macOS/Linux ZIP/DEB/RPM 预留；
- `CONTRIBUTING.md`：环境、检查、分层约定、新增模块与提交规范；
- `docs/通用RPG框架路线图.md`：分阶段扩展/优化/编辑器/质量计划；
- `docs/世界探索与生活感路线图.md`：NPC 行为、明雷敌人、世界地图/任务标记、世界交互、城镇设施与新手引导的阶段规划与实施记录；
- `docs/内容创作指南.md`：内容包、对话 DSL、校验 CLI 与脚手架使用说明；
- `docs/地图编辑器.md`：Web 地图编辑器的功能、快捷键、保存 API 与代码结构；
- `docs/对话编辑器.md`：Yarn Spinner 风格节点图、条件/效果、校验、模拟预览与数据格式；
- `docs/精灵表编辑器.md`：切分/自动查找/打包、视频/GIF 序列帧工坊（抽帧、抠图、像素精修、对齐稳定、多格式导出）、TexturePacker JSON 格式、动画与游戏运行时接入；
- `docs/任务编辑器.md`：任务 JSON、阶段/条件/奖励编辑、校验与 API；
- `docs/数据表编辑器.md`：物品/技能/敌人 JSON、字段说明、CSV 列格式、自动战斗预览、校验与 API；
- `docs/成就编辑器.md`：成就 JSON、AND/OR 条件树、图鉴预览、校验与 API；
- `docs/剧情演出编辑器.md`：剧情演出 JSON、触发器/步骤/效果编辑、媒体预览、保存 API 与深链；
- `docs/内容开发闭环.md`：内容引用、双向跳转、地图/对话/对象校验与游戏联调流程；
- `docs/剧情演出.md`：剧情演出内容格式、触发与存档、React 播放器、Phaser 镜头命令与复用接入；
- `docs/小游戏系统.md`：可插拔小游戏插件契约、钓鱼配置、渔获出售、小游戏编辑器与新增小游戏步骤；
- `docs/自定义UI.md`：品牌主题、`openCustomScreen`、小游戏渲染器与表现层定制；
- `docs/内容创作指南.md`：从新建游戏、八个编辑器、素材、校验、运行到打包的全流程指南；
- `scripts/README.md`：八个编辑器的 Docker Compose 部署、多游戏 `SYLVIE_GAME`、内容挂载与运维说明；
- 各框架包与内容包内 `README.md`：模块列表与最小用法。
