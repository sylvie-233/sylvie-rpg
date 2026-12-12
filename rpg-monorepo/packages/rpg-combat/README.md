# @sylvie/rpg-combat

可复用回合制战斗模块。

- `battle`：速度排序、攻击/技能/道具/防御/逃跑、元素弱点、暴击、掉落、经验与金币
- `status`：DoT/HoT、属性倍率、行动/技能封锁、解除
- `auto-battle`：自动战斗策略（复活/治疗/弱点技能/普攻），输入 `BattleView` 返回 `BattleAction`
- 通过 `BattleContent` 与 `BattleHooks` 注入内容与结算

依赖 `@sylvie/rpg-random` 与 `@sylvie/rpg-items`。
