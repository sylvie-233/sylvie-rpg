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

## 游戏特色

- **完整 JRPG 循环**：标题 → 探索 → 对话 → 任务 → 战斗 → 养成 → 商店 → 存档 → 结局。
- **8 张手工布局的 Tilemap 地图**：风见村、4 张室内、清风平原、月影森林、幽晶洞窟。
- **3 名可操作角色**：剑士艾伦、魔导士塞琳、骑士加雷斯，随剧情入队。
- **回合制战斗**：速度排序、元素弱点、暴击/命中、防御/中毒、敌方 AI、BOSS 战。
- **4 个支线 + 1 条主线**：采集、寻猫、挖矿、讨伐与完整通关剧情。
- **装备与道具**：武器/防具/饰品、消耗品、关键道具、商店买卖、宝箱掉落。
- **3 个手动存档 + 自动存档**：桌面端写入 Electron `userData`，浏览器回退 localStorage。
- **像素风 UI**：标题、HUD、对话、菜单、商店、战斗、结局全部 React 覆盖层。
- **素材即图片**：tileset、角色行走图、立绘、敌人、背景、图标均由 Python 脚本生成。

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

质量检查：

```bash
cd rpg-monorepo
pnpm typecheck
pnpm test
pnpm lint
```

## 操作

| 操作 | 按键 |
| --- | --- |
| 移动 | 方向键 / WASD |
| 交互 / 确认 | 空格 / 回车 / 鼠标点击 |
| 菜单 / 返回 | Esc |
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
  apps/desktop      Electron Forge 桌面端（主进程 / preload / React 外壳）
  packages/types    共享类型与 GameController 契约
  packages/core     RPG 内核：数据、养成、对话、任务、战斗、存档（无 Phaser）
  packages/game     Phaser 表现层：Tilemap 探索、战斗场景、状态桥、场景流程
  packages/ui       React 覆盖层：标题、HUD、菜单、对话、战斗、商店、结局
scripts             素材 / 地图 / 图标生成脚本
docs                功能清单、游戏截图、地图预览
```

## 素材与地图

```bash
python scripts/generate-assets.py   # 生成 tileset、角色、敌人、背景、图标、8 张地图
python scripts/generate-icons.py    # 生成桌面应用图标
```

生成产物已入库，可直接运行；修改脚本后重新生成即可替换。
地图预览位于 `docs/screenshots/maps/`。

## 技术架构

- `@sylvie/core` 不依赖 DOM / Phaser，战斗、养成、任务、对话与存档逻辑均可单测。
- Phaser 负责地图、移动、碰撞、NPC 摆放与战斗演出；React 负责全部信息面板与操作。
- 二者通过 `RpgBridge` 通信：UI 只依赖 `@sylvie/types` 的 `GameController` 契约。
- `FlowDirector` 消费桥接层的流程事件，统一切换 title / world / battle 场景。
- 数据驱动内容：角色、技能、物品、敌人、遭遇、商店、任务与对话均集中在 `packages/core/src/data/`。
- 桌面端通过安全 preload + IPC 读写存档；渲染进程无 Node 权限。

更详细的开发说明见 [CLAUDE.md](CLAUDE.md)。

## 本期范围

- 音频（BGM / 音效）暂未接入，保留 `AudioService` 占位接口与设置入口。
- 交互以键鼠为主，尚未支持手柄。
- 当前为完整可通关的单章节版本，后续可继续扩展地图、剧情与系统。

## 许可

MIT
