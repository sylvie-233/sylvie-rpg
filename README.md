# 月影物语 · Moonlit Tale

一款日系回合制 RPG 桌面游戏，使用 **Electron + React + Phaser 4 + TypeScript** 构建。
角色、地图 Tilemap、敌人、立绘、图标与背景全部由脚本生成 PNG，运行时不做代码手绘。

> 详细功能见 [docs/功能清单.md](docs/功能清单.md)。

## 游戏截图

| 标题画面 | 风见村探索 |
| --- | --- |
| ![标题画面](docs/screenshots/title.png) | ![风见村](docs/screenshots/village.png) |

| 剧情对话 | 旅途手记 |
| --- | --- |
| ![对话](docs/screenshots/dialogue.png) | ![菜单](docs/screenshots/menu.png) |

| 回合制战斗 | 战斗胜利 |
| --- | --- |
| ![战斗](docs/screenshots/battle.png) | ![胜利](docs/screenshots/victory.png) |

| 月见道具店 | 月影森林 |
| --- | --- |
| ![商店](docs/screenshots/shop.png) | ![森林](docs/screenshots/forest.png) |

| 幽晶洞窟 | 全灭 |
| --- | --- |
| ![洞窟](docs/screenshots/cave.png) | ![全灭](docs/screenshots/gameover.png) |

| 成就 | 魔物图鉴 |
| --- | --- |
| ![成就](docs/screenshots/achievements.png) | ![图鉴](docs/screenshots/bestiary.png) |

| 设置与音频 | 地图编辑器 |
| --- | --- |
| ![设置](docs/screenshots/settings.png) | ![地图编辑器](docs/screenshots/map-editor.png) |

| 对话编辑器 | 精灵表编辑器 |
| --- | --- |
| ![对话编辑器](docs/screenshots/dialogue-editor.png) | ![精灵表编辑器](docs/screenshots/sprite-editor.png) |

| 未来人彩蛋 | 未来人对话 |
| --- | --- |
| ![未来人彩蛋](docs/screenshots/future-visitor-map.png) | ![未来人对话](docs/screenshots/future-visitor-dialogue.png) |

| 细雨天气 | 剑士天赋 |
| --- | --- |
| ![细雨天气](docs/screenshots/weather-rain.png) | ![剑士天赋](docs/screenshots/skill-tree.png) |

| 风见村小地图 | 星落湖畔 |
| --- | --- |
| ![小地图](docs/screenshots/minimap.png) | ![星落湖畔](docs/screenshots/chapter2-lake.png) |

| 蚀月遗迹 | 蚀月守卫战斗 |
| --- | --- |
| ![蚀月遗迹](docs/screenshots/chapter2-ruins.png) | ![蚀月守卫](docs/screenshots/chapter2-boss.png) |

## 游戏特色

- **完整 JRPG 循环**：标题 → 探索 → 对话 → 任务 → 战斗 → 养成 → 商店 → 存档 → 结局 → 继承二周目。
- **10 张 Tilemap 地图**：风见村、4 张室内、清风平原、月影森林、幽晶洞窟，以及编辑器新增的星落湖畔、蚀月遗迹。
- **3 名可操作角色**：剑士艾伦、魔导士塞琳、骑士加雷斯，随剧情入队；支持出战/后备编组与队长切换。
- **回合制战斗**：速度排序、元素弱点、暴击/命中、通用状态效果（中毒/麻痹/沉默/再生/攻防增减）、敌方 AI、BOSS 战（按 HP 阈值切换行动与弱点阶段）；状态在战斗后保留并随场景时间继续结算；支持自动战斗策略与手动指令切换。
- **蚀月之章**：第一章结束后开启新主线，经星落湖畔进入蚀月遗迹，挑战蚀月守卫并获得星辉剑与蚀月铠，解锁「星见之约」「蚀月终结」「双月同辉」等成就。
- **机关解谜**：蚀月遗迹的日/月/星符文开关，全部点亮后开启机关并获得奖励。
- **羁绊系统**：与队友的羁绊值随剧情提升，状态页显示等级、进度与下一阶段；达到门槛可触发专属对话与奖励，并解锁专属结局文本；二周目继承。
- **角色天赋树**：每级获得天赋点，按前置条件解锁攻击/防御/魔力/生命节点，可提前习得技能，支持一键重置返还点数。
- **2 条主线 + 4 个支线**：月之泪、蚀月之章，以及采集、寻猫、挖矿、讨伐支线。
- **伙伴系统**：月灵·露娜、星见猫、蚀月残灵按旗帜 / 任务解锁，同一时间一名伙伴同行，为全队提供属性光环，并显示在探索 HUD 与菜单。
- **装备与道具**：武器/防具/饰品、消耗品、关键道具、商店买卖、每日补货限购、店铺共享库存、特殊货币、装备强化、装备套装与宝箱掉落。
- **合成工房**：配方材料/金币消耗、可制作次数、成品产出，菜单内制作回复药、解毒草、魔力药与火焰瓶，配方按剧情旗帜与队长等级解锁。
- **成就与魔物图鉴**：15 项成就、15 种魔物的遭遇/击败记录；支持全收集进度条与全部/已解锁/未解锁筛选。
- **世界时间、昼夜与天气**：移动、旅店休息推进游戏时间，支持跨天；晴朗/细雨/薄雾/落雪/雷雨轮换，HUD 显示天气，GPU Shader 渲染雨雪雾/雷雨并影响遇敌率，天气随存档保存。
- **音频**：9 个外部音频文件，标题/湖畔/结局使用「悠闲轻快」，城镇、平原、森林、地牢、遗迹与战斗按场景切换循环 BGM；怪物叫声与暴击音效同样来自音频文件，缺失时回退程序化 WebAudio，支持音量分组与静音。
- **3 个手动存档 + 自动存档**：桌面端写入 Electron `userData`，浏览器回退 localStorage；存档带场景缩略图与校验和；桌面端使用系统安全存储加密落盘，旧明文存档自动兼容；提供可插拔云存档 HTTP 存储接口。
- **无障碍与自适应**：界面文字大小（小/标准/大）、减少动效、高对比度主题；文字随窗口高度自适应，960×540–1920×1080 布局回归。
- **像素风 UI**：标题、HUD、对话、菜单、商店、战斗、结局全部 React 覆盖层；探索 HUD 提供 4 格快捷道具栏，数字键/点击使用并自动选择回复目标；菜单左栏可独立滚动，读档/回标题/退出等操作有二次确认，战斗显示实时 MP 与行动提示；支持手柄方向键/A/B/Start 操作 UI。
- **小地图**：HUD 显示当前地图缩略图与玩家实时位置；可复用 `Minimap` 组件支持任务/NPC 等标记。
- **素材即图片**：tileset、角色行走图、立绘、敌人、背景、图标均由 Python 脚本生成。
- **F2 调试面板**：跳地图/开战、给物品、改金币/等级/旗帜、全队回满、关闭随机遇敌，便于内容联调。
- **可复用 RPG 框架**：战斗、背包、任务、对话、存档、网格世界、战斗舞台和 UI 组件已抽成独立包，可直接用于下一个 RPG。
- **Tiled 风格地图编辑器**：Next.js Web 端，图块调色板、多图层、画笔/矩形/填充、对象放置与属性检查、碰撞自动同步、撤销重做，并直接保存到内容包。
- **Yarn Spinner 风格对话编辑器**：Next.js + React Flow 节点图、端口连线、选项/条件/效果编辑、自动布局、实时校验与模拟运行预览，直接读写 `dialogues.json`。
- **精灵表编辑器**：Next.js Web 端，按网格或 alpha 连通区域自动切分精灵表、手动改名/顺序编号、重排帧、勾选部分帧导出、干净图集输出、逐帧 ZIP、多帧打包、统一帧画布与左上角/Aseprite 对齐、棋盘格透明预览与整数缩放、TexturePacker JSON Hash，并直接保存到 `game/assets/atlases` 供 Phaser 自动加载。
- **任务编辑器**：Next.js Web 端，直接读写 `quests.json`，编辑任务阶段、旗帜/物品/击杀条件与金币/经验/物品奖励，保存前做引用校验。
- **数据表编辑器**：Next.js Web 端，直接读写 `items.json` / `skills.json` / `enemies.json`，编辑物品效果与装备属性、技能目标/倍率/附加状态、敌人属性/行动/掉落，支持 CSV 导入导出、跨表引用校验与自动战斗预览。
- **图鉴/成就编辑器**：Next.js Web 端，直接读写 `achievements.json`，支持 AND/OR 嵌套条件树、旗帜/任务/物品/击杀/自定义键、引用校验，并提供魔物图鉴预览与相关成就提示。
- **二周目继承**：结局画面可继承等级、装备、背包、金币、成就与图鉴重开剧情，旗帜/任务/地图/时间重置。
- **未来人彩蛋**：风见村西南池塘边出现一位戴墨镜、持射线枪的未来访客；首次对话可获得 2 瓶未来能量饮、2 瓶魔力药与 500 金币，之后只会留下意味深长的提醒。
- **外部大图适配**：地图实体可通过 `WorldVisual` 配置图集动画、`scale` / `displayHeight` 等比缩放、`originY` / `offsetY` 脚底锚点；地图编辑器可直接编辑这些属性，玩家侧也支持 `playerSizing`。
- **资源检查与占位图**：`pnpm assets:check` 汇总内容包引用的 94 项图片 / 地图资源并报告缺失，`pnpm assets:placeholders` 为缺失的图标、立绘、角色 / 敌人贴图与背景生成带网格的占位 PNG。
- **内容开发闭环**：六个编辑器共享内容包与资源目录，NPC 对话/宝箱物品/传送点/旗帜/遭遇自动补全与跨引用校验，地图 ↔ 对话双向跳转，`pnpm validate:content` 统一检查内容包、地图对象与资源。

## 快速开始

```bash
cd rpg-monorepo
pnpm install
pnpm dev:desktop
```

打包：

```bash
cd rpg-monorepo
pnpm build:desktop   # 生成 apps/desktop/out/月影物语-win32-x64/
pnpm make            # 生成 NSIS 中文安装包
```

地图编辑器（Next.js Web 端）：

```bash
cd rpg-monorepo
pnpm dev:map-editor  # http://localhost:5175
pnpm build:map-editor
```

编辑器会直接读取/保存 `contents/moonlit/game/assets/maps` 与 `contents/moonlit/content/src/data/maps.json`，详细说明见 [docs/地图编辑器.md](docs/地图编辑器.md)。

对话编辑器（Next.js Web 端）：

```bash
cd rpg-monorepo
pnpm dev:dialogue-editor  # http://localhost:5176
pnpm build:dialogue-editor
```

对话编辑器以节点图方式编辑 `contents/moonlit/content/src/data/dialogues.json`，支持条件分支、选项、效果、校验和运行预览，详细说明见 [docs/对话编辑器.md](docs/对话编辑器.md)。

精灵表编辑器（Next.js Web 端）：

```bash
cd rpg-monorepo
pnpm dev:sprite-editor  # http://localhost:5177
pnpm build:sprite-editor
```

精灵表编辑器支持网格/自动连通区域切分、逐帧 PNG ZIP、多帧打包、动画预览，并将 TexturePacker JSON Hash 图集直接写入 `contents/moonlit/game/assets/atlases/`；游戏资源清单会自动识别并注册同名 PNG + JSON，详细说明见 [docs/精灵表编辑器.md](docs/精灵表编辑器.md)。

任务编辑器（Next.js Web 端）：

```bash
cd rpg-monorepo
pnpm dev:quest-editor   # http://localhost:5178
pnpm build:quest-editor
```

任务编辑器直接读写 `contents/moonlit/content/src/data/quests.json`，支持阶段、目标条件与奖励编辑，详细说明见 [docs/任务编辑器.md](docs/任务编辑器.md)。

数据表编辑器（Next.js Web 端）：

```bash
cd rpg-monorepo
pnpm dev:data-editor    # http://localhost:5179
pnpm build:data-editor
```

数据表编辑器直接读写 `items.json` / `skills.json` / `enemies.json`，支持物品 / 技能 / 敌人编辑、CSV 导入导出、引用校验与自动战斗预览，详细说明见 [docs/数据表编辑器.md](docs/数据表编辑器.md)。

图鉴/成就编辑器（Next.js Web 端）：

```bash
cd rpg-monorepo
pnpm dev:achievement-editor    # http://localhost:5180
pnpm build:achievement-editor
```

图鉴/成就编辑器直接读写 `achievements.json`，支持嵌套条件树、引用校验与图鉴预览，详细说明见 [docs/成就编辑器.md](docs/成就编辑器.md)。

六个编辑器共享内容包与资源目录，地图 ↔ 对话支持双向跳转，完整内容迭代流程见 [docs/内容开发闭环.md](docs/内容开发闭环.md)。

### Docker 部署六个编辑器

```bash
# 使用 Compose 直接启动
docker compose -f scripts/docker-compose.yml up -d --build

# 或使用根目录运维脚本（PowerShell 7+）
pwsh ./manage.ps1 up
pwsh ./manage.ps1 status
pwsh ./manage.ps1 validate
pwsh ./manage.ps1 backup
```

容器会把宿主 `rpg-monorepo/contents` 挂载到 `/app/contents`，编辑器保存的地图、对话与精灵图集直接写回仓库内容目录。端口、公网地址与内容目录见 [scripts/README.md](scripts/README.md) 和 [scripts/.env.example](scripts/.env.example)。

质量检查：

```bash
cd rpg-monorepo
pnpm typecheck
pnpm test
pnpm lint
pnpm validate:content      # 校验内容包引用与资源
pnpm generate:schema       # 生成内容包 JSON Schema
pnpm new:content my-rpg "我的 RPG"   # 从模板创建新内容包
```

## 操作

| 操作 | 按键 |
| --- | --- |
| 移动 | 方向键 / WASD |
| 交互 / 确认 | 空格 / 回车 / E / 鼠标点击 |
| 菜单 / 返回 | Esc / M |
| 对话翻页 | 空格 / 回车 / 点击对话框 |
| 对话选项 | 鼠标点击，或数字键 1–9 |
| 存档 | 菜单 → 存档，或场景中的存档点 |

## 存档位置

- 桌面端：`%APPDATA%/月影物语/saves/slot-N.json`（N = 0 自动存档，1–3 手动存档）。
- 浏览器 / 非 Electron 环境：`localStorage` 的 `sylvie.save.N`。
- 设置：`localStorage` 的 `sylvie.settings`。

## 仓库结构

```
rpg-monorepo/
  apps/
    desktop                    Electron Forge 桌面端（主进程 / preload / React 外壳）
    map-editor                 Next.js Web 地图编辑器
    dialogue-editor            Next.js + React Flow 对话编辑器
    sprite-editor              Next.js Web 精灵表切分 / 打包 / 动画预览
    quest-editor               Next.js Web 任务阶段 / 条件 / 奖励编辑
    data-editor                Next.js Web 物品 / 技能 / 敌人数据表与 CSV
    achievement-editor         Next.js Web 成就条件树与图鉴预览
  packages/                    可复用 RPG 框架（不含本作剧情与贴图）
    types                      共享类型、RpgContentPack 与 GameController 契约
    rpg-random                 确定性 RNG、权重选择
    rpg-save                   存档槽位、校验、摘要、缩略图、校验和
    rpg-items                  背包、掉落、商店、合成、快捷栏、装备套装
    rpg-companion              伙伴解锁、同行选择与全队属性光环
    rpg-narrative              任务状态机、对话运行器
    rpg-progression            属性成长、队伍、天赋树、羁绊、成就、图鉴
    rpg-world                  游戏时钟、天气、事件总线
    rpg-status                 状态效果：DoT/HoT、属性倍率、封锁与解除
    rpg-puzzle                 机关解谜：开关、组合完成与奖励
    rpg-combat                 回合制战斗与自动战斗策略
    rpg-core                   兼容聚合包，转发以上运行时模块
    rpg-input                  动作绑定/冲突检测/序列化/手柄解析与 UI 焦点导航
    rpg-audio                  BGM/SFX/音量分组/文件音频与程序化回退
    rpg-session                以 RpgContentPack 驱动探索/对话/任务/战斗/商店/存档/结局
    rpg-phaser-world           网格世界、实体贴图、Tiled 对象属性、按键
    rpg-phaser-battle          战斗舞台与战斗演出
    rpg-phaser-fx              全屏 Shader 天气/暗角效果层
    rpg-phaser                 兼容聚合包，保留资源清单与场景路由
    rpg-react                  UI 基础包：资源注入、UI 原语、主题与控制器 hook
    rpg-react-dialogue         对话 UI：打字机、立绘、选项
    rpg-react-battle           战斗指令 UI
    rpg-react-save             存档槽位 UI
    rpg-react-settings         设置与按键重映射 UI
    rpg-react-hud              小地图、快捷栏、天气视觉层
    rpg-content-tools          引用校验、对话/任务 DSL、资源检查
    tsconfig / eslint-config   共享配置
  contents/                    游戏自定义层
    moonlit/
      content                  @sylvie/content-moonlit：剧情、对话 JSON、数值、任务、地图元数据
      game                     @sylvie/game：Phaser 场景、桥接、世界适配、游戏素材
      ui                       @sylvie/ui：标题、HUD、菜单、商店、战斗界面、界面素材
  templates/
    content-pack               新内容包脚手架模板
    map                        地图 JSON/ASCII DSL 模板
scripts                        素材 / 地图 / 图标生成脚本
docs                           功能清单、截图、架构与复用指南
```

## 可复用 RPG 框架

本作不是一次性代码，而是拆成“框架层”和“游戏层”：

| 层 | 包 | 说明 |
| --- | --- | --- |
| 基础 | `@sylvie/rpg-random` | 确定性随机源、权重选择 |
| 基础 | `@sylvie/rpg-save` | 存档槽位、序列化、校验和、摘要与缩略图 |
| 玩法 | `@sylvie/rpg-items` | 背包、掉落、商店价格/库存、合成、快捷栏 |
| 玩法 | `@sylvie/rpg-narrative` | 任务状态机、对话运行器 |
| 玩法 | `@sylvie/rpg-progression` | 属性、队伍、天赋树、羁绊、成就、图鉴 |
| 玩法 | `@sylvie/rpg-world` | 游戏时钟、天气、事件总线 |
| 玩法 | `@sylvie/rpg-status` | 状态效果：DoT/HoT、属性倍率、封锁与解除 |
| 玩法 | `@sylvie/rpg-puzzle` | 机关解谜：符文开关、组合完成与奖励 |
| 玩法 | `@sylvie/rpg-combat` | 回合制战斗、自动战斗策略与奖励结算 |
| 伙伴 | `@sylvie/rpg-companion` | 解锁条件、同行选择与全队属性光环 |
| 聚合 | `@sylvie/rpg-core` | 兼容入口，按需换用上面的细粒度包 |
| 输入 | `@sylvie/rpg-input` | 动作按键绑定、冲突检测、JSON 序列化、手柄映射与焦点导航 |
| 音频 | `@sylvie/rpg-audio` | 文件 BGM/SFX 优先、程序化合成回退、音量分组/静音/淡入淡出 |
| 会话 | `@sylvie/rpg-session` | 以内容包驱动探索/对话/任务/战斗/商店/存档/结局 |
| Phaser | `@sylvie/rpg-phaser-world` | 网格世界、实体贴图、Tiled 对象属性、按键 |
| Phaser | `@sylvie/rpg-phaser-battle` | 战斗舞台、伤害飘字与战斗演出 |
| Phaser | `@sylvie/rpg-phaser-fx` | 全屏 Shader 雨雪雾/雷雨/暗角 |
| Phaser | `@sylvie/rpg-phaser` | 兼容入口，资源清单与场景路由 |
| React 基础 | `@sylvie/rpg-react` | 资源注入、UI 原语、主题、`useGameController` |
| React 组件 | `@sylvie/rpg-react-dialogue` | 打字机对话、立绘、选项 |
| React 组件 | `@sylvie/rpg-react-battle` | 战斗指令面板与目标选择 |
| React 组件 | `@sylvie/rpg-react-save` | 存档槽位、缩略图与确认 |
| React 组件 | `@sylvie/rpg-react-settings` | 设置、音量与按键重映射 |
| React 组件 | `@sylvie/rpg-react-hud` | 小地图、快捷栏、天气视觉层 |
| 内容工具 | `@sylvie/rpg-content-tools` | 引用完整性校验、JSON Schema、对话/任务 DSL、资源检查 |
| 本作内容 | `@sylvie/content-moonlit` | 角色/技能/物品/敌人/任务/对话/商店/地图/成就 + 初始状态/规则 |
| 本作表现 | `@sylvie/game` / `@sylvie/ui` | 具体贴图、对象解析、剧情界面布局 |

本作的三个自定义包位于 `contents/moonlit/`，与 `packages/` 框架层分离。框架包不 import 本作内容；新 RPG 只需要提供一份 `RpgContentPack`、贴图与场景适配即可复用。详见 [docs/架构与复用.md](docs/架构与复用.md) 与 [docs/通用RPG框架路线图.md](docs/通用RPG框架路线图.md)。

## 素材与地图

```bash
python scripts/generate-assets.py   # 生成素材与地图；默认保留已存在地图（含编辑器修改）
python scripts/generate-assets.py --force-maps   # 按 mapgen.py 重建全部内置地图
python scripts/generate-icons.py    # 生成桌面应用图标
python scripts/generate-map.py <layout.json> --check   # 校验地图 DSL
python scripts/generate-map.py <layout.json> --force   # 生成 Tiled 地图与元数据
```

生成产物已入库，可直接运行；修改脚本后重新生成即可替换。
地图预览位于 `docs/screenshots/maps/`。

内容包校验与内容创作流程见 [docs/内容创作指南.md](docs/内容创作指南.md)。

## 技术架构

- 运行时领域包与 `@sylvie/rpg-session` 不依赖 DOM / Phaser，战斗、养成、任务、对话与存档逻辑均可单测。
- Phaser 负责地图、移动、碰撞、NPC 摆放与战斗演出；React 负责全部信息面板与操作。
- 新会话由 `RpgSession(MOONLIT_CONTENT)` 驱动，世界场景与 UI 通过 `RpgBridge` 通信：UI 只依赖 `@sylvie/types` 的 `GameController` 契约。
- `FlowDirector` 消费桥接层的流程事件，统一切换 title / world / battle 场景。
- 数据驱动内容：角色、技能、物品、敌人、遭遇、商店、任务与对话均集中在 `contents/moonlit/content/src/data/`，由 `MOONLIT_CONTENT` 组装为 `RpgContentPack`。
- 桌面端通过安全 preload + IPC 读写存档；渲染进程无 Node 权限。

更详细的开发说明见 [CLAUDE.md](CLAUDE.md)，模块边界与复用方式见 [docs/架构与复用.md](docs/架构与复用.md)。

## 本期范围

- BGM 已接入外部音频文件，部分交互/战斗音效仍为程序化 WebAudio；暂无语音文件。
- 按键重映射已接入设置面板并持久化；手柄方向键/A/B/Start 可进行 UI 焦点导航。
- 当前为两章完整可通关版本，后续可继续扩展地图、剧情与系统。

## 许可

MIT
