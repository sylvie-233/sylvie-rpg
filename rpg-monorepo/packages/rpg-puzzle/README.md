# @sylvie/rpg-puzzle

可复用机关解谜模块。

- 符文/开关状态与切换
- 全部开关点亮时完成谜题并设置旗帜
- 谜题奖励（金币/物品）由会话层结算
- 状态可序列化，随存档保存

```ts
import { createPuzzleState, togglePuzzleSwitch } from '@sylvie/rpg-puzzle';
```
