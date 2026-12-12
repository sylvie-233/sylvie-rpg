# @sylvie/rpg-status

可复用状态效果模块，与战斗和场景共用同一套状态定义。

- 创建/刷新/移除状态
- 回合或场景步进结算 DoT/HoT、持续时间
- 属性倍率、受伤倍率、行动/技能封锁
- 状态视图 `BattleStatusView`

```ts
import { tickActiveStatuses, statusViews } from '@sylvie/rpg-status';
```
