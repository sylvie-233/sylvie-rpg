# @sylvie/rpg-random

可复用随机模块：确定性 RNG 与权重选择。

- `createRng(seed)`：可复现随机源
- `pickWeighted(rng, entries)`：按权重选择
- 不依赖 Phaser / DOM / 游戏内容

```ts
import { createRng, pickWeighted } from '@sylvie/rpg-random';

const rng = createRng(1234);
const entry = pickWeighted(rng, [{ value: 'a', weight: 3 }, { value: 'b', weight: 1 }]);
```
