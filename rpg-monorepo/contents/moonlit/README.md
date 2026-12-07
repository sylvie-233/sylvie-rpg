# 月影物语 · 自定义层

《月影物语》的专属内容与表现层，位于可复用框架 `packages/` 之外。

| 目录 | 包名 | 职责 |
| --- | --- | --- |
| `content/` | `@sylvie/content-moonlit` | 角色/技能/物品/敌人/遭遇/任务/对话/商店/地图/成就、初始状态、规则、结局 |
| `game/` | `@sylvie/game` | Phaser 场景、`RpgBridge`、世界对象解析、流程路由、存档存储、游戏素材 |
| `ui/` | `@sylvie/ui` | 标题、HUD、菜单、商店、战斗 HUD、结局布局、界面素材与样式 |

## 关键路径

- 地图 Tiled JSON：`game/assets/maps/<id>.json`
- 图块与角色素材：`game/assets/`
- 图标与立绘：`ui/assets/`
- 地图元数据：`content/src/data/maps.json`
- 对话节点图：`content/src/data/dialogues.json`
- 内容包入口：`content/src/content.ts`（`MOONLIT_CONTENT`）

## 常用命令

```bash
cd rpg-monorepo
pnpm dev:desktop
pnpm dev:map-editor
pnpm dev:dialogue-editor
pnpm validate:content
pnpm --filter @sylvie/content-moonlit test
```

素材生成仍从仓根执行：

```bash
python scripts/generate-assets.py
```
