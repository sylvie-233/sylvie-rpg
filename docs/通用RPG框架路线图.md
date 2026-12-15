# 通用 2D RPG 框架路线图

目标：把本项目做成可复用的 2D RPG 标杆工程。新项目尽量只写 **内容包 + 少量场景/主题适配**，不重写战斗、背包、任务、对话、存档、世界移动等系统。

## 当前基线（已完成）

- [x] 细粒度运行时：`rpg-random` / `rpg-save` / `rpg-items` / `rpg-narrative` / `rpg-progression` / `rpg-world` / `rpg-status` / `rpg-combat`，`rpg-core` 作为兼容聚合
- [x] 细粒度表现层：`rpg-phaser-world/battle/fx` 与 `rpg-react-dialogue/battle/save/settings/hud`，聚合包仅做兼容转发
- [x] `@sylvie/rpg-core`：兼容聚合入口，保留旧导入路径
- [x] `@sylvie/rpg-phaser`：资源清单、场景路由、网格世界控制器、战斗舞台、Tiled 属性工具、通用实体贴图缩放/锚点、全屏 Shader 效果层
- [x] `@sylvie/rpg-react`：资源注入、UI 原语、主题与控制器 hook
- [x] React 子包：`rpg-react-dialogue` / `rpg-react-battle` / `rpg-react-save` / `rpg-react-settings` / `rpg-react-hud`
- [x] 本作内容/配接层与框架层分离
- [x] 成就、魔物图鉴实际接入
- [x] 802 项单元测试、Playwright 冒烟、Electron 打包与 IPC 存档验证

---

## Phase 1：内容包 + 通用会话引擎（P0，已完成）

**目标**：内容数据与会话逻辑分离。新游戏只需提供 `RpgContentPack`。

- [x] 定义 `RpgContentPack` 契约：角色、技能、物品、敌人、遭遇、任务、对话、商店、地图、成就、初始状态、规则
- [x] 把本作数据迁移到 `@sylvie/content-moonlit`
- [x] 新建 `@sylvie/rpg-session`：`RpgSession` 接收内容包，处理探索/对话/任务/战斗/商店/存档/结局
- [x] 战斗、属性、背包、存档适配器改为内容包注入
- [x] 初始队伍、金币、物品、起始任务、起始地图从内容包读取
- [x] 入队等级规则、主 quest、结局文本、显示分辨率进入内容包规则
- [x] 本作 `game` 只依赖 `rpg-session` + `content-moonlit`
- [x] 内容包引用完整性测试（角色/物品/技能/敌人/地图/对话/任务/商店）
- [x] 文档更新为“新游戏 = 新内容包 + 场景/主题适配”

实现结果：`content-moonlit` 24 项测试（含会话集成），`rpg-session` 10 项纯通用会话测试；具体内容与集成测试已迁移到 `contents/moonlit/`，框架包不再依赖示例内容。

**验收**：删除/替换 `content-moonlit` 后，`rpg-session` / `rpg-phaser` / `rpg-react` 代码零改动即可编译。

---

## Phase 2：内容创作管线（P0，已完成）

**目标**：让内容作者不写业务代码，只维护数据与资源。

- [x] 为内容包定义 JSON Schema 校验（由 TypeScript 类型生成，AJV 运行时校验任意 JSON）
- [x] `pnpm validate:content` CLI：引用完整性、数值范围、缺失贴图/图标/地图对象
- [x] 对话脚本 DSL：线性脚本自动生成节点与 next 链，支持条件/选项/效果
- [x] 任务 DSL：字符串阶段自动转换，支持声明式目标/奖励
- [x] 地图生成 DSL：JSON 布局 + ASCII 图例 + 对象列表，生成 Tiled JSON 并更新地图元数据
- [x] 资源清单自动收集：Vite glob 扫描素材与 `atlases` 图集目录，新增文件自动进入加载清单
- [x] 内容模板：新建内容包脚手架（角色/物品/技能/敌人/任务/对话/地图空模板）
- [x] `create-rpg-content` 或 `pnpm new:content` 命令
- [x] 基础内容自动刷新：Vite HMR / 页面刷新（不保留会话状态）

**已完成**：引用/数值/资源校验、JSON Schema + AJV、线性对话 DSL、任务 DSL、地图 DSL、`templates/content-pack` 与 `pnpm new:content`、Vite glob 资源清单、Vite HMR 自动刷新。

**验收**：新增一个 NPC 对话、一个任务、一个敌人、一张地图，不需要改任何 TypeScript 逻辑代码。

---

## Phase 3：通用玩法模块扩展（P1）

**目标**：覆盖主流 2D RPG 常见模块，并保持可选、可插拔。

- [x] 音频模块 `@sylvie/rpg-audio`：文件 BGM/音效优先、程序化回退、音量分组、淡入淡出、静音、WebAudio 解锁
- [x] 外部 BGM/SFX 文件接入与音量设置迁移
- [x] 音频预加载策略：解锁与地图切换时预取地图/战斗/BOSS BGM，缓冲按 URL 缓存
- [x] 更多外部战斗/UI 音效：生成 18 个 WAV，文件缺失时回退程序化合成
- [ ] 语音文件与语音字幕
- [x] 输入模块 `@sylvie/rpg-input`：动作绑定/冲突检测/序列化/手柄解析 + Phaser 网格世界接入
- [x] 键盘按键重映射 UI（`KeyBindingPanel`、冲突提示、持久化、Phaser 运行时热更新）
- [x] 完整手柄 UI 导航：方向键焦点移动、A 确认、B 取消、Start 开关菜单
- [x] 本地化核心 `@sylvie/rpg-i18n`：文本 key、回退语言、插值/复数、Intl 格式化与字体映射
- [x] 本地化接入：`RpgI18nProvider`、语言设置与存档、内容快照深度翻译、简体中文/English 词条
- [x] 剧情演出模块：`@sylvie/rpg-cutscene` 触发差异/一次性规则/步骤运行器、`@sylvie/rpg-react-cutscene` 视频/图片/字幕/镜头效果播放器、`@sylvie/rpg-phaser-cutscene` 镜头与自定义命令导演；`RpgSession` 触发排队、跳过与 `playedCutscenes` 存档记录
- [x] 可插拔小游戏：`@sylvie/rpg-minigame` 插件契约/注册表/运行时、`@sylvie/rpg-minigame-fishing` 湖边钓鱼（抛竿/咬钩/收线/加权鱼种/难度/旗帜解锁）；`minigames.json` 内容定义、地图 `minigame` 对象、对话/演出/战斗效果 `startMiniGame`、渔获 `fish` 物品并在商店按不同价格出售；小游戏编辑器（5182）；详见 `docs/小游戏系统.md`
- [x] 开箱即用的新游戏流程：`pnpm new:game` 生成 JSON 内容包 + 可运行 `game/`/`ui/` + 起步素材 + `game.config.json`；桌面端按 `SYLVIE_GAME` 加载对应游戏与品牌标题；`pnpm game validate/dev/build` 与 `pnpm editor dev` 统一入口
- [x] 多游戏项目解析：`@sylvie/rpg-content-tools/editor-project` 动态加载任意 `contents/<game>` 内容包并叠加 JSON 表，原有七个编辑器全部项目无关，并新增小游戏编辑器；`SYLVIE_GAME` 切换
- [x] 自定义 UI 扩展：`rules.branding` 数据驱动标题/主题色；`openCustomScreen` + `registerCustomScreen` 自定义界面；`registerMiniGameRenderer` 小游戏渲染器注册；`docs/自定义UI.md`
- [x] 时间/昼夜模块：`@sylvie/rpg-world` 的 `clock` 游戏时钟、跨天推进、昼夜阶段与 NPC 日程；已接入会话移动/旅店休息、存档、HUD 与地图 NPC 出现时段
- [x] 队伍管理模块：`@sylvie/rpg-progression` 的 `party` 出战/后备编组、替补互换、队长提升；`@sylvie/rpg-combat` 支持前/后排物理攻防修正与敌方前排优先；已接入会话、存档与菜单
- [x] 天赋树模块：`@sylvie/rpg-progression` 的 `skill-tree` 天赋点、前置条件、属性加成、提前解锁技能与重置；已接入会话、菜单与存档
- [x] 合成/锻造模块：`@sylvie/rpg-items` 的 `crafting` 配方、材料/金币校验、最多制作次数、产物、旗帜/等级解锁；已接入内容包、会话与菜单
- [x] 装备强化：`@sylvie/rpg-items` 的 `enhancement` 消耗源装备/材料/金币升级为结果装备；已接入菜单
- [x] 装备套装：`@sylvie/rpg-items` 的 `sets` 按件数累计属性档位，注入属性计算与状态页；内容包 `itemSets` 可配置
- [x] 商店扩展：`@sylvie/rpg-items` 的 `shop` 价格倍率、商品库存、每日补货；缺省兼容旧 `itemIds` 货单
- [x] 商店特殊货币：`currencyItemId` 支持银币等物品货币，界面显示货币余额与单位
- [x] 跨商店库存同步：`stockGroup` 让同组商店共享库存，价格倍率仍可独立
- [x] 敌人战术阶段：`@sylvie/rpg-combat` 的 `phases` 按 HP 阈值切换行动表、弱点/抗性与阶段提示；已接入 BOSS 与数据表编辑器
- [x] 状态效果扩展：`@sylvie/rpg-status` 的通用状态定义、持续伤害/回复、属性倍率、行动/技能封锁、解除；已接入战斗、技能、道具、UI、场景时间结算与内容包
- [x] 天气模块：`@sylvie/rpg-world` 的 `weather` 晴朗/细雨/薄雾/落雪/雷雨轮换、遇敌倍率、元素/命中战斗修正、存档与 HUD；`ShaderEffectLayer` GPU 雨雪雾/雷雨视觉层；`AmbientLightLayer` 昼夜环境光
- [x] 小地图模块：`@sylvie/rpg-react-hud` Minimap 地图缩略图、玩家/任务/NPC 标记；已接入 HUD
- [x] 快捷栏：探索 HUD 自动收集可用道具、数字键/点击使用、自动选择复活/回复目标
- [x] 存档扩展：场景截图缩略图、存档校验和、旧存档兼容
- [x] 云存档接口：`createHttpSaveStorage` REST 后端适配
- [x] 存档加密：桌面端 Electron safeStorage 系统密钥加密，旧明文存档兼容

**验收**：每个模块独立包或独立目录，能单独开启/关闭，并有最小示例与测试。

---

## Phase 4：编辑器与工具链（P1）

**目标**：让非程序内容作者也能生产内容。，编辑器应用在apps下形成单独应用模块（可使用next.js技术栈）

- [x] 地图编辑器（Next.js Web）：Tiled 预设模板、图块/图层/对象编辑、碰撞同步、1–3 格笔刷、对象复制、矩形选区/剪贴板粘贴盖章、可达性 BFS 分析与跨地图连接图谱、运行时贴图/图集/动画/帧引用校验、完整对象字段与锁定/可见性保护、原子写 + 乐观并发保存；详见 `docs/地图编辑器.md`
- [x] 对话编辑器（Next.js + React Flow）：Yarn Spinner 风格节点图、端口连线、选项/条件（AND + 递归 OR 条件组 anyOf）/效果、节点标签/备注、跨对话搜索与统计、自动布局、与运行时对齐的模拟预览（羁绊/机关/任务/选项兜底/空文本效果）、可保存预览情景与任意节点起步、版本化保存；详见 `docs/对话编辑器.md`
- [x] 精灵表编辑器（Next.js Web）：网格/alpha 连通区域切分、逐帧 PNG ZIP、固定网格与紧凑装箱、洋葱皮预览、统一帧画布/trim 对齐、动画组成员/FPS/循环/往返与 `animationSettings` 运行时元数据、已有图集资产库/覆盖确认/切分送制作器、共享图集校验与 `validate:content` 接入；「视频 / 序列帧工坊」支持视频/GIF 一键抽帧与按帧率重采样、批量色键与边缘连通抠图、半透明保留、任意分辨率缩放（含区域平均）/调色/几何变换/透明边与手动裁剪、Alpha 质心/边界对齐稳定、像素画笔（擦除/绘制/恢复）与魔术棒、逐帧精修、异常帧检测与一键去重、撤销重做（含输出尺寸与字节上限）、预览背景/快捷键，以及透明 PNG 序列 ZIP/图集、GIF、WebM、透明动画 SVG 导出与按输出尺寸送入制作器；详见 `docs/精灵表编辑器.md`
- [x] 任务编辑器：阶段、目标条件、奖励配置、搜索筛选、完整流程触发图谱与诊断（含剧情演出效果）、任务依赖/时间线与环检测、任务试玩沙盒、撤销重做、游戏内预览与引用跳转、版本化保存，直接读写 quests.json
- [x] 物品/技能/敌人/商店/配方数据表编辑器：JSON 单一数据源、跨表引用/阶段/解毒同步校验、请求级引用与使用索引、批量数值编辑、CSV 差异预览与合并/替换、撤销重做、原子写与并发保护；详见 `docs/数据表编辑器.md`
- [x] 图鉴/成就配置器：成就 JSON、AND/OR 嵌套条件树、点数/分类/图标、排序与筛选、与运行时同语义的条件试算模拟器、条件来源/可达性分析与演出去向、撤销重做、JSON 导入导出、引用校验、敌人胜利旗帜成就关联与魔物图鉴预览；详见 `docs/成就编辑器.md`
- [x] 小游戏编辑器（Next.js Web，5182）：小游戏定义 CRUD、钓鱼配置表单（鱼种/权重/难度/尺寸/解锁旗帜）、概率与 50% 收购价预览、自定义 kind JSON 回退、服务端校验与乐观并发保存；详见 `docs/小游戏系统.md`
- [x] 编辑器多项目与统一操作：八个编辑器按 `SYLVIE_GAME` 解析 `contents/<game>`，页面动态显示项目名/路径；`pnpm editor dev/build/start <editor> [game]`；`pnpm game list/info/validate/test/typecheck/dev/build/make`
- [x] 编辑器内内容预览：地图编辑器可视化地图、对话编辑器情景模拟、任务编辑器状态机沙盒、成就条件试算、数据表编辑器自动战斗预览（不启动完整游戏）
- [x] 编辑器共享底座：`@sylvie/rpg-content-tools/editor-io` 原子写/版本指纹/409 冲突保护；共享图集校验与 PNG 尺寸检查；请求级动态 JSON 引用刷新
- [x] 调试面板：F2 开关，传送/开战、给物品、金币、等级、旗帜、回满、遇敌开关
- [x] 资源缺失检查与占位图：内容资源清单、`assets:check`、`assets:placeholders` 生成带网格占位 PNG；详见 `docs/内容创作指南.md`

**进度**：八个编辑器均通过 `editor-project` 支持任意 `contents/<game>` 项目，共享内容引用、`editor-io` 安全写入与统一校验，形成地图/对话/图集/任务/数据表/成就/剧情演出/小游戏内容闭环；`pnpm new:game` 生成可运行新游戏，`pnpm game`/`pnpm editor` 贯穿全生命周期。`pnpm validate:content` 同时校验内容包、地图对象、图集成对/尺寸/动画、剧情演出、小游戏配置与 NPC 资源引用。完整流程见 `docs/内容创作指南.md`，自定义 UI 见 `docs/自定义UI.md`；详见 `docs/内容开发闭环.md`、`docs/剧情演出.md` 及各编辑器文档。

**验收**：策划可在不打开 IDE 的情况下完成一轮内容迭代。

---

## Phase 5：标杆工程质量（P1）

- [x] 内容包校验测试 + Schema 测试：当前内容包通过生成 Schema，缺失必需字段被拒绝
- [x] 会话状态机测试：对话/商店/存档/读档/结局/回标题完整流转
- [x] Playwright E2E：标题 → 新游戏 → 存档 → 回标题 → 读档 → 切换地图 → 对话 → 商店 → 战斗 → 结局（临时 userData）
- [x] 存档迁移框架：`@sylvie/rpg-save` 单步迁移链、SaveService/parse 接入、v1→v2 伙伴字段迁移与测试
- [x] 对象池：战斗飘字 Text 复用（`createObjectPool`）
- [x] 地图按需加载：WorldScene 在 preload 中只加载当前地图 Tiled JSON
- [x] 资源按需加载：地图 Tiled JSON、战斗背景/敌人/战斗立绘在进入场景时加载
- [x] GitHub Actions CI：仅 `v*` 标签或手动触发；校验 / 八编辑器构建 / Windows 桌面端打包、制品上传与 GitHub Release 发布
- [x] 可访问性：键盘/手柄焦点导航、界面文字缩放、减少动效、高对比度
- [x] 多分辨率/窗口缩放回归：960×540 / 1280×720 / 1920×1080，HUD 宽度与提示位置自适应
- [x] 打包：Windows NSIS 已验证；macOS/Linux ZIP/DEB/RPM 已配置预留
- [x] 内容包模板与 `pnpm new:content` 脚手架（含套装/伙伴/阶段/难度示例）
- [ ] 完整游戏模板：桌面/场景/UI 空白工程
- [x] 架构文档、模块 API 文档与贡献指南

---

## Phase 6：可选高阶模块（P2）

- [x] 羁绊值：剧情效果、等级门槛、状态页展示、二周目继承
- [x] 羁绊分支对话：对话条件支持 affinity，触发专属剧情与奖励
- [x] 羁绊分支结局：`RpgEndingConfig.variants` 按羁绊值覆盖结局标题与段落
- [x] 伙伴/宠物：`@sylvie/rpg-companion` 解锁条件、同行选择、好感喂食、主动技能、属性光环与自动参战 guest 单位
- [x] 机关解谜：`@sylvie/rpg-puzzle` 符文/开关组合、完成旗帜与奖励；已接入遗迹 NPC 与存档
- [x] 成就/图鉴全收集 UI：进度条、全部/已解锁/未解锁筛选、空分类提示
- [x] 多周目：结局画面继承等级/装备/背包/金币/成就/图鉴，重置剧情与时间
- [x] 技能冷却：`@sylvie/rpg-combat` 冷却回合、玩家/敌方/自动战斗过滤；UI 显示剩余回合
- [x] 自动战斗：`@sylvie/rpg-combat` 自动策略（复活/治疗/弱点技能/普攻），战斗面板可切换；战斗速度沿用设置项
- [ ] 多人/联机预留接口（非目标）

---

## 优先级与建议顺序

| 优先级 | 内容 | 原因 |
| --- | --- | --- |
| P0 | Phase 1 内容包 + 通用会话 | 决定项目是否真正可复用 |
| P0 | Phase 2 内容校验/DSL/脚手架 | 决定内容作者能否独立工作 |
| P1 | Phase 3 音频/输入/队伍/状态扩展 | 主流 RPG 必备，但可独立接入 |
| P1 | Phase 4 编辑器/调试面板 | 提升内容生产效率 |
| P1 | Phase 5 测试/打包/文档 | 标杆项目可信度 |
| P2 | Phase 6 高阶模块 | 按项目需要选择 |

## 完成定义（Definition of Done）

每个模块至少满足：

1. 有清晰输入/输出契约，不 import 具体游戏内容；
2. 有最小示例或接入文档；
3. 有单元测试或内容校验；
4. 可独立启用/关闭，不破坏其它模块；
5. 本作实际接入（至少一个使用场景）。
