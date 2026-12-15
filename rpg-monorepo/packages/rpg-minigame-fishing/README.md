# @sylvie/rpg-minigame-fishing

可复用的钓鱼小游戏插件，实现 `@sylvie/rpg-minigame` 的 `MiniGamePlugin` 契约：

- 阶段：`ready` → `waiting`（等待咬钩）→ `bite`（咬钩窗口）→ `reeling`（收线时机）→ `caught` / `escaped`；
- 动作：`cast` / `hook` / `reel` / `leave`，时间推进使用 `tick(deltaMs)`；
- 鱼种按 `weight` 加权随机，可用 `requiresFlag` 解锁稀有鱼；
- `difficulty` 1-5 影响收线所需命中次数、判定区宽度、指针速度与容错次数；
- 结果按鱼种聚合为物品奖励（`MiniGameResult.rewards`），由宿主会话发放。

```ts
import { MiniGameRuntime } from '@sylvie/rpg-minigame';
import { FISHING_MINI_GAME_PLUGIN } from '@sylvie/rpg-minigame-fishing';

const runtime = new MiniGameRuntime(
  FISHING_MINI_GAME_PLUGIN,
  content.miniGames.lake_fishing,
  { rng: Math.random, flags: state.flags },
);
runtime.dispatch({ type: 'cast' });
```

配置示例：

```json
{
  "maxCasts": 3,
  "waitMinMs": 700,
  "waitMaxMs": 1800,
  "biteWindowMs": 1200,
  "reelDurationMs": 10000,
  "fish": [
    { "itemId": "lake_minnow", "weight": 48, "difficulty": 1, "minSize": 8, "maxSize": 18 },
    { "itemId": "river_trout", "weight": 30, "difficulty": 2, "minSize": 22, "maxSize": 48 }
  ]
}
```
