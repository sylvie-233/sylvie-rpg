# contents

本目录存放**具体游戏的自定义内容与适配层**，与 `packages/` 下的可复用 RPG 框架分离。

```text
contents/
  moonlit/
    content/   # @sylvie/content-moonlit：剧情、数值、对话、任务、地图元数据
    game/      # @sylvie/game：本作 Phaser 场景、桥接、世界对象解析、素材
    ui/        # @sylvie/ui：本作 React 布局、标题、HUD、商店、战斗界面、素材
```

## 为什么分开

- `packages/` 是长期稳定的框架代码，新 RPG 项目直接复用，通常不修改；
- `contents/` 是每个游戏独立迭代的内容与表现代码，修改频繁；
- 框架包**禁止依赖** `contents/*`，跨层通过 `@sylvie/types` 契约、回调、hooks 注入；
- 具体内容包的集成测试也放在 `contents/` 内，避免框架包反向依赖示例内容。

## 新增一个游戏

1. 复制 `contents/moonlit` 为 `contents/<your-game>`；
2. 修改各包的 `name`、`description` 与内容数据；
3. 在 `apps/` 下创建对应应用，依赖该游戏的 `game` / `ui` 包；
4. 参考 `templates/content-pack` 与 `docs/架构与复用.md`。

新游戏不需要复制 `packages/` 下的框架包。
