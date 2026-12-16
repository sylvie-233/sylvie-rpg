# 月影物语 · Moonlit Tale

> 日系回合制 RPG 桌面游戏。Electron + React + Phaser 4 + TypeScript 构建，框架层与游戏内容分离，附带 8 个 Next.js Web 内容编辑器，可通过 `pnpm new:game` 一键生成可运行的新游戏项目。

![标题画面](docs/screenshots/title.png)

## 功能特性

- **完整 JRPG 循环**：标题 → 探索 → 对话 → 任务 → 战斗 → 养成 → 商店 → 存档 → 结局 → 二周目继承。
- **两章主线 + 支线**：月之泪、蚀月之章，以及启程指引、采集、寻猫、挖矿、讨伐、悬赏、月影试炼与星光试炼；15 张 Tiled 地图（含酒馆、图书馆、竞技场、游戏厅四座设施）与条件传送门。
- **回合制战斗**：速度排序、元素弱点、暴击/命中、状态效果、敌方 AI、自动战斗；BOSS 按 HP 阈值切换行动、弱点与阶段提示；强力技能支持冷却回合。
- **角色养成**：4 名角色、等级成长、出战/后备编队、前/后排站位、天赋树、羁绊与分支结局、装备强化、装备套装。
- **伙伴系统**：月灵·露娜、星见猫、蚀月残灵、星见狐按旗帜 / 任务解锁，一名伙伴同行并提供全队属性光环；配置了战斗数据的伙伴会作为自动行动单位参战；喂食偏好物品可提升好感并强化光环；同行伙伴可在场景使用按天冷却的主动技能。
- **物品与经济**：消耗品、装备、关键道具、鱼类渔获、掉落、商店库存/补货、共享库存、特殊货币、合成工房。
- **叙事与解谜**：条件对话、选项、任务目标、符文机关、羁绊专属对话与结局文本。
- **成就与图鉴**：19 项成就、17 种魔物；收集进度、筛选、隐藏成就与存档记录。
- **世界与天气**：昼夜、跨天、雨雪雾/雷雨轮换，GPU Shader 天气层影响遇敌率并随存档保存；昼夜环境光会给世界着色；天气同时提供战斗元素/命中修正；NPC 可配置白天/夜间出现时段。
- **本地化**：简体中文 / English 一键切换，UI 与内容文本（物品、任务、对话、成就等）统一词条管线；语言随设置与存档持久化，缺失词条回退中文。
- **音频**：7 个 BGM 与 20 个外部 SFX 文件按场景播放，缺失时回退程序化 WebAudio；音量分组与静音；解锁后预加载当前地图、战斗与 BOSS BGM。
- **存档**：3 个手动槽 + 自动槽，缩略图、校验和、版本迁移、Electron safeStorage 加密与 HTTP 云存档适配。
- **像素风 UI**：对话、HUD、菜单、商店、战斗全部 React 覆盖层；快捷栏、小地图、手柄导航、字号缩放、减少动效与高对比度。
- **内容开发闭环**：地图 / 对话 / 精灵表 / 任务 / 数据表 / 图鉴成就 / 剧情演出 / 小游戏 8 个 Web 编辑器共享多游戏项目解析（`SYLVIE_GAME`）与 `editor-io` 原子写/版本冲突保护，支持引用与图集校验、跨编辑器深链、地图可达性分析与连接图谱、对话递归 OR 条件/情景预览、精灵紧凑装箱与洋葱皮、视频/GIF 序列帧工坊（一键抽帧、批量色键/边缘连通抠图与半透明保留、区域平均重采样、像素画笔/魔术棒、帧对齐稳定、异常帧检测与去重、透明 PNG 序列/GIF/WebM/SVG 导出）、任务时间线/依赖分析与试玩沙盒、五表数据编辑（含商店/配方）与批量数值/CSV、成就条件来源与试算模拟器、剧情演出引用/触发试算、小游戏配置/概率/收购价预览，以及自动战斗预览。
- **剧情演出**：通用 `@sylvie/rpg-cutscene` 触发引擎、`@sylvie/rpg-react-cutscene` 视频/图片/字幕播放器与 `@sylvie/rpg-phaser-cutscene` 镜头导演；支持旗帜/机关、成就或进入地图触发，步骤效果与 `world.refresh` 可在动画后改变地图状态，支持跳过与存档记录。
- **可插拔小游戏**：`@sylvie/rpg-minigame` 提供插件契约、注册表与纯状态运行时，`@sylvie/rpg-minigame-fishing` 实现湖边钓鱼（抛竿、咬钩窗口、收线时机、按权重鱼种与难度、旗帜解锁），`@sylvie/rpg-minigame-dice` 实现星灯骰子猜大小（多回合押大/押小、金币奖励、提前离开保留奖励）；渔获作为 `fish` 物品进入背包，可在任意商店按不同售价出售；支持地图 `minigame` 对象、对话/演出/战斗效果 `startMiniGame` 触发，小游戏编辑器可配置参数与概率/收购价预览，新增玩法只需登记插件与 UI 渲染器。
- **世界探索与生活感**：NPC 支持 A* 巡逻/随机游荡、昼夜与营业时间、相邻驻足面向；野外明雷敌人具备视野/追击/先制偷袭/击败刷新/逃跑返回；世界地图菜单展示区域探索度并支持传送石快速旅行；任务目标标记 + HUD 小地图 + Phaser A* 引导路径；采集点/矿点/可破坏物/区域事件/天气限定交互/隐藏之处；风见村酒馆、图书馆、竞技场、游戏厅与悬赏任务、冒险手册、首次战斗教学和「启程指引」任务。
- **开箱即用的新游戏**：`pnpm new:game my-rpg "我的 RPG"` 生成 JSON 数据驱动的内容包、可运行的游戏/UI 层、起步素材和 `game.config.json`；`pnpm game validate/dev/build <game>` 与 `pnpm editor dev <editor> <game>` 贯穿校验、运行、打包与八个编辑器；`rules.branding` 支持数据驱动标题/主题色，`openCustomScreen` + `registerCustomScreen` 与 `registerMiniGameRenderer` 支持不改框架包扩展自定义界面。
- **可复用框架**：战斗、背包、任务、对话、存档、伙伴、世界、音频、本地化、小游戏、Phaser 与 React UI 均拆为独立 `rpg-*` 包，新 RPG 只需提供内容包与场景适配。

## 页面预览

| 风见村探索 | 剧情对话 |
| --- | --- |
| ![风见村](docs/screenshots/village.png) | ![对话](docs/screenshots/dialogue.png) |

| 回合制战斗 | 月见道具店 |
| --- | --- |
| ![战斗](docs/screenshots/battle.png) | ![商店](docs/screenshots/shop.png) |

| 旅途手记 | 成就与图鉴 |
| --- | --- |
| ![菜单](docs/screenshots/menu.png) | ![图鉴](docs/screenshots/bestiary.png) |

| 蚀月遗迹 | 蚀月守卫战斗 |
| --- | --- |
| ![蚀月遗迹](docs/screenshots/chapter2-ruins.png) | ![蚀月守卫](docs/screenshots/chapter2-boss.png) |

| 细雨天气 | 剑士天赋 |
| --- | --- |
| ![细雨天气](docs/screenshots/weather-rain.png) | ![剑士天赋](docs/screenshots/skill-tree.png) |

| 星落湖畔 | 未来人彩蛋 |
| --- | --- |
| ![星落湖畔](docs/screenshots/chapter2-lake.png) | ![未来人](docs/screenshots/future-visitor-map.png) |

| 地图编辑器 | 对话编辑器 | 精灵表编辑器 |
| --- | --- | --- |
| ![地图编辑器](docs/screenshots/map-editor.png) | ![对话编辑器](docs/screenshots/dialogue-editor.png) | ![精灵表编辑器](docs/screenshots/sprite-editor.png) |

## 技术栈

- **桌面端**：Electron Forge 8、Vite 8、React 19、Phaser 4、TypeScript strict。
- **编辑器**：Next.js 16 App Router、React 19、React Flow（对话节点图）。
- **框架包**：`@sylvie/types`、`rpg-session`、`rpg-combat`、`rpg-items`、`rpg-progression`、`rpg-narrative`、`rpg-world`、`rpg-status`、`rpg-puzzle`、`rpg-companion`、`rpg-save`、`rpg-audio`、`rpg-input`、`rpg-phaser-*`、`rpg-react-*`、`rpg-content-tools`。
- **内容与素材**：数据驱动 `RpgContentPack`，Tiled JSON 地图、TexturePacker 图集、Python 生成 PNG 素材。
- **工程**：pnpm workspace + Turborepo、Vitest、ESLint、JSON Schema、Docker Compose。

## 快速开始

要求 Node.js ≥ 20.11、pnpm ≥ 9。

```bash
cd rpg-monorepo
pnpm install
pnpm dev:desktop
```

打包：

```bash
cd rpg-monorepo
pnpm build:desktop   # 生成可执行目录
pnpm test:e2e        # Electron E2E：标题/新游戏/存档/读档/切换地图/对话/商店/战斗（按需纹理）/结局（需先打包）
pnpm make            # 生成 NSIS 中文安装包
```

### 新游戏快速开始

```bash
cd rpg-monorepo
pnpm new:game my-rpg "我的 RPG"     # 生成内容包 + game/ui 层 + 起步素材，并自动 pnpm install
pnpm game validate my-rpg           # 内容与资源校验
pnpm game dev my-rpg                # 启动桌面游戏（标题/村庄/对话/战斗/钓鱼/商店开箱即用）
pnpm editor dev map my-rpg          # 打开地图编辑器（可换 dialogue/sprite/quest/data/achievement/cutscene/minigame）
pnpm game build my-rpg              # 打包为独立桌面应用
```

完整全流程（建项、内容创作、素材、小游戏、自定义 UI、本地化、校验、打包）见 [docs/内容创作指南.md](docs/内容创作指南.md) 与 [docs/自定义UI.md](docs/自定义UI.md)。

### 内容编辑器

以下命令在 `rpg-monorepo/` 下执行：

| 应用 | 命令（也可 `pnpm editor dev <名称> [game]`） | 地址 |
| --- | --- | --- |
| 地图编辑器 | `pnpm dev:map-editor` | <http://localhost:5175> |
| 对话编辑器 | `pnpm dev:dialogue-editor` | <http://localhost:5176> |
| 精灵表编辑器 | `pnpm dev:sprite-editor` | <http://localhost:5177> |
| 任务编辑器 | `pnpm dev:quest-editor` | <http://localhost:5178> |
| 数据表编辑器 | `pnpm dev:data-editor` | <http://localhost:5179> |
| 图鉴/成就编辑器 | `pnpm dev:achievement-editor` | <http://localhost:5180> |
| 剧情演出编辑器 | `pnpm dev:cutscene-editor` | <http://localhost:5181> |
| 小游戏编辑器 | `pnpm dev:minigame-editor` | <http://localhost:5182> |

精灵表编辑器除切分/打包图集外，还提供「视频 / 序列帧工坊」：从 MP4/WebM/GIF 按时间范围与帧率一键抽帧，批量色键或边缘连通抠图并保留半透明特效，逐帧像素擦除/绘制/恢复与魔术棒修补，自动对齐质心/边界稳定、定位重复/跳变/闪回帧与一键去重，使用最近邻/双线性/区域平均导出任意分辨率的透明 PNG 序列 ZIP/图集、GIF、WebM 与透明动画 SVG，也可按目标尺寸送入制作器保存为游戏图集。

编辑器直接读写 `rpg-monorepo/contents/<game>/` 下的内容与资源；默认 `moonlit`，通过环境变量 `SYLVIE_GAME=<game>` 或 `pnpm editor ... <game>` 切换目标游戏。Docker 部署：

```bash
pwsh ./manage.ps1 up              # 构建并启动 8 个编辑器容器
pwsh ./manage.ps1 up -Game my-rpg # 编辑指定游戏
pwsh ./manage.ps1 status          # 容器状态与访问地址
pwsh ./manage.ps1 validate        # 内容校验
```

常用质量命令：

```bash
cd rpg-monorepo
pnpm typecheck
pnpm test
pnpm lint
pnpm validate:content
pnpm assets:check
pnpm assets:placeholders
```

## 目录结构

```text
sylvie-rpg/
├── rpg-monorepo/
│   ├── apps/                 desktop + 8 个 Next.js 编辑器
│   ├── packages/             可复用 rpg-* 框架、types、共享配置
│   ├── contents/moonlit/     示例游戏 content / game / ui 自定义层（任意新游戏放 contents/<game>/）
│   └── templates/            content-pack、game-starter 与地图 DSL 模板
├── docs/                     功能清单、架构、编辑器与内容指南、截图
├── scripts/                  素材 / 地图脚本、Docker Compose
├── manage.ps1                编辑器部署与运维入口
└── README.md
```

框架包不依赖本作内容；新 RPG 只需提供 `RpgContentPack`、贴图与场景适配即可复用。详见 [docs/架构与复用.md](docs/架构与复用.md)。

## 文档

- [功能清单](docs/功能清单.md)：完整玩法、系统与当前边界
- [架构与复用](docs/架构与复用.md)：分层、依赖方向与新 RPG 接入
- [内容创作指南](docs/内容创作指南.md)：新游戏脚手架、八个编辑器、素材、校验、运行与打包全流程
- [自定义 UI](docs/自定义UI.md)：品牌主题、openCustomScreen、小游戏渲染器与表现层定制
- [内容开发闭环](docs/内容开发闭环.md)：8 个编辑器协作、深链、多游戏项目与联调
- [通用 RPG 框架路线图](docs/通用RPG框架路线图.md)：阶段规划与完成度
- [地图编辑器](docs/地图编辑器.md) / [对话编辑器](docs/对话编辑器.md) / [精灵表编辑器](docs/精灵表编辑器.md)
- [任务编辑器](docs/任务编辑器.md) / [数据表编辑器](docs/数据表编辑器.md) / [成就编辑器](docs/成就编辑器.md) / [剧情演出编辑器](docs/剧情演出编辑器.md) / [小游戏编辑器](docs/小游戏系统.md)
- [小游戏系统](docs/小游戏系统.md)：可插拔插件契约、钓鱼玩法、渔获出售与扩充步骤
- [模块 API 速查](docs/模块API.md) / [音频系统](docs/音频系统.md) / [打包与发布](docs/打包与发布.md) / [贡献指南](CONTRIBUTING.md)
- CI：[.github/workflows/ci.yml](.github/workflows/ci.yml)
- [编辑器部署与运维](scripts/README.md)

## 赞助支持

如果这个项目对你有帮助，欢迎通过爱发电支持作者。可使用支付宝或微信扫码赞助：

<p align="center">
  <a href="https://ifdian.net/a/sylvie233">
    <img src="docs/afdian-Sylvie.jpg" alt="爱发电赞助二维码（支付宝 / 微信扫码）" width="240">
  </a>
</p>

爱发电主页：<https://ifdian.net/a/sylvie233>

## License

[MIT](LICENSE)
