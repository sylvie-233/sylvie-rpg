# 月影物语 · Moonlit Tale

一款日系回合制 RPG 桌面游戏，使用 **Electron + React + Phaser 4 + TypeScript** 构建。
角色、地图 Tilemap、敌人、立绘、图标与背景全部由脚本生成 PNG，运行时不做代码手绘。

> 详细功能见 [docs/功能清单.md](docs/功能清单.md)。

## 快速开始

```bash
cd rpg-monorepo
pnpm install
pnpm dev:desktop
```

打包与安装包：

```bash
cd rpg-monorepo
pnpm build:desktop   # 生成 apps/desktop/out/
pnpm make            # 生成 NSIS 安装包
```

## 操作

| 操作 | 按键 |
| --- | --- |
| 移动 | 方向键 / WASD |
| 交互 / 确认 | 空格 / 回车 / 鼠标点击 |
| 菜单 / 返回 | Esc |
| 对话翻页 | 空格 / 回车 / 点击对话框 |
| 存档 | 菜单 → 存档，或场景存档点 |

## 仓库结构

```
rpg-monorepo/
  apps/desktop      Electron Forge 桌面端（主进程 / preload / React 外壳）
  packages/types    共享类型与 GameController 契约
  packages/core     RPG 内核：数据、养成、对话、任务、战斗、存档（无 Phaser）
  packages/game     Phaser 表现层：Tilemap 探索、战斗场景、状态桥
  packages/ui       React 覆盖层：标题、HUD、菜单、对话、战斗、商店
scripts             素材 / 地图 / 图标生成脚本
docs                功能清单、地图预览与开发文档
```

## 素材与地图

```bash
python scripts/generate-assets.py   # 生成全部游戏素材与地图
python scripts/generate-icons.py    # 生成桌面应用图标
```

生成产物已入库，可直接运行；修改脚本后重新生成即可替换。

## 技术说明

- `@sylvie/core` 不依赖 DOM / Phaser，所有战斗与养成逻辑可单测。
- Phaser 负责探索、Tilemap 与战斗演出；React 负责全部菜单与信息展示。
- 二者通过 `RpgBridge` 通信：UI 只依赖 `@sylvie/types` 的 `GameController` 契约。
- 桌面存档写入 Electron `userData/saves/`，非 Electron 环境自动回退到 localStorage。
- 游戏设计分辨率 960×540（16:9），像素素材按最近邻缩放。

## 许可

MIT
