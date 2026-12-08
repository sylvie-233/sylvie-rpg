# @sylvie/rpg-core

与渲染框架无关的可复用 RPG 运行时。

## 模块

- `stats`：属性成长、经验曲线、连续升级
- `inventory`：背包堆叠、增删、视图
- `quests`：任务状态、阶段推进、条件进度
- `dialogue`：条件路由、选项、离场效果
- `battle`：回合制战斗（速度排序、元素、暴击、状态效果、AI、奖励）
- `status`：通用状态定义、持续伤害/回复、属性倍率、行动/技能封锁
- `clock`：游戏时间、跨天推进、昼夜阶段与格式化
- `weather`：天气定义、轮换/权重、持续时间、遇敌倍率与存档归一化
- `skill-tree`：天赋点、前置条件、属性加成、技能解锁与重置
- `save`：槽位、序列化、校验、摘要
- `events`：同步事件总线
- `loot`：概率掉落与权重选择
- `party`：出战/后备编组、互换、队长提升
- `crafting`：配方校验、材料/金币扣除、产物与最大制作次数
- `achievements`：条件成就与解锁
- `bestiary`：敌人发现/击败记录
- `rng`：确定性随机源

## 设计原则

- 不依赖 DOM、Phaser、React 或任何本作数据；
- 通过泛型、内容表、hooks、回调注入依赖；
- 所有纯逻辑都可在 Node / Vitest 中单测。

## 最小示例

```ts
import { TurnBattle } from '@sylvie/rpg-core';

const battle = new TurnBattle({
  encounter,
  party,
  seed: 1234,
  content,
  hooks,
});
battle.choose({ type: 'attack', targetIndex: 0 });
```

详细接入方式见仓根 `docs/架构与复用.md`。
