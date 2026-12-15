# __DISPLAY_NAME__ 内容包

由 `pnpm new:game __NAME__ "__DISPLAY_NAME__"` 生成。内容数据全部位于 `src/data/*.json`，可直接使用 Web 编辑器维护：

- 地图：`pnpm dev:map-editor`（`SYLVIE_GAME=__NAME__`）
- 对话：`pnpm dev:dialogue-editor`
- 精灵表：`pnpm dev:sprite-editor`
- 任务：`pnpm dev:quest-editor`
- 数据表：`pnpm dev:data-editor`
- 图鉴/成就：`pnpm dev:achievement-editor`
- 剧情演出：`pnpm dev:cutscene-editor`
- 小游戏：`pnpm dev:minigame-editor`

在仓库根目录执行（推荐用统一入口）：

```bash
cd rpg-monorepo
pnpm editor dev map __NAME__
pnpm editor dev data __NAME__
pnpm game dev __NAME__          # 运行游戏
pnpm game validate __NAME__     # 内容 + 资源校验
pnpm game build __NAME__        # 打包桌面端
```

## 下一步

1. 修改 `src/data/content-config.json`（名称、规则、初始状态、品牌/主题色与结局）；
2. 用编辑器或直接编辑 `src/data/*.json` 添加角色、物品、技能、敌人、任务、对话、地图与小游戏；
3. 替换 `game/assets/` 与 `ui/assets/` 中的占位素材；
4. 运行校验与测试：

```bash
pnpm install
pnpm --filter @sylvie/content-__NAME__ typecheck
pnpm --filter @sylvie/content-__NAME__ validate
pnpm --filter @sylvie/content-__NAME__ test
```

## 目录约定

- `content/src/data/*.json`：内容表（编辑器读写）
- `content/src/data/content-config.json`：规则、初始状态、语言、品牌与结局
- `game/src`、`ui/src`：游戏表现层与 React 覆盖层（可自由定制主题/组件，无需改 `packages/`）
- `game/assets`、`ui/assets`：贴图、音频、地图、图标、立绘等素材

详见 `docs/内容创作指南.md` 与 `docs/小游戏系统.md`。
