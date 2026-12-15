# @sylvie/rpg-minigame

可复用、可拔插的小游戏核心：插件契约、注册表与纯状态运行时。不依赖具体游戏内容、Phaser、React 或 DOM。

- `MiniGamePlugin`：插件契约，定义 `kind`、配置归一化/校验、状态初始化、`reduce` / `tick`、视图与结果；
- `MiniGameRuntime`：驱动单个小游戏实例，处理动作与时间推进、结果锁定；
- `MiniGameRegistry`：按 `kind` 注册插件、校验 `MiniGameDef.config` 与创建运行时；
- 内容包通过 `RpgContentPack.miniGames` 声明小游戏定义，由宿主注入的插件运行。

```ts
import { MiniGameRegistry } from '@sylvie/rpg-minigame';
import { FISHING_MINI_GAME_PLUGIN } from '@sylvie/rpg-minigame-fishing';

const registry = new MiniGameRegistry().register(FISHING_MINI_GAME_PLUGIN);
const runtime = registry.createRuntime(content.miniGames.lake_fishing, {
  rng: () => 0.5,
  flags: state.flags,
});
runtime?.dispatch({ type: 'cast' });
runtime?.tick(16);
```
