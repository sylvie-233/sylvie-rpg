# @sylvie/rpg-core

兼容聚合包。运行时能力已按领域拆成细粒度包，`rpg-core` 只是统一转发入口，方便旧代码继续使用。

## 推荐依赖

| 领域 | 包 |
| --- | --- |
| 随机 | [`@sylvie/rpg-random`](../rpg-random/README.md) |
| 存档 | [`@sylvie/rpg-save`](../rpg-save/README.md) |
| 物品/经济 | [`@sylvie/rpg-items`](../rpg-items/README.md) |
| 任务/对话 | [`@sylvie/rpg-narrative`](../rpg-narrative/README.md) |
| 成长/成就 | [`@sylvie/rpg-progression`](../rpg-progression/README.md) |
| 时钟/天气/事件 | [`@sylvie/rpg-world`](../rpg-world/README.md) |
| 状态效果 | [`@sylvie/rpg-status`](../rpg-status/README.md) |
| 机关解谜 | [`@sylvie/rpg-puzzle`](../rpg-puzzle/README.md) |
| 战斗/自动战斗 | [`@sylvie/rpg-combat`](../rpg-combat/README.md) |

```ts
// 新代码：按需依赖
import { TurnBattle } from '@sylvie/rpg-combat';
import { createRng } from '@sylvie/rpg-random';

// 旧代码：仍可通过聚合包导入
import { TurnBattle as CompatTurnBattle } from '@sylvie/rpg-core';
```

## 设计原则

- 所有领域包不依赖 DOM、Phaser、React 或任何本作数据；
- 通过泛型、内容表、hooks、回调注入依赖；
- 所有纯逻辑都可在 Node / Vitest 中单测。
