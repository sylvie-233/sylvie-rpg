# @sylvie/rpg-phaser

Phaser 兼容聚合包。表现层已按职责拆成三个子包，本包保留资源清单与场景路由，并统一转发子包导出。

## 子包

| 包 | 能力 |
| --- | --- |
| [`@sylvie/rpg-phaser-world`](../rpg-phaser-world/README.md) | 网格世界、实体贴图、Tiled 对象属性、按键 |
| [`@sylvie/rpg-phaser-battle`](../rpg-phaser-battle/README.md) | 战斗舞台、伤害飘字、战斗演出 |
| [`@sylvie/rpg-phaser-fx`](../rpg-phaser-fx/README.md) | 全屏 Shader 天气与暗角 |

## 本包模块

- `asset-manifest`：声明式加载图片、图集、Tiled 地图与动画
- `scene-router`：统一停止/启动场景

```ts
// 新代码：按需依赖
import { GridWorldController } from '@sylvie/rpg-phaser-world';
import { BattleStage } from '@sylvie/rpg-phaser-battle';
import { ShaderEffectLayer } from '@sylvie/rpg-phaser-fx';

// 旧代码：仍可通过聚合包导入
import { GridWorldController as CompatGridWorld } from '@sylvie/rpg-phaser';
```

## 设计原则

- 不 import 具体游戏的 bridge / 数据 / 贴图；
- 实体解析、贴图工厂、模式读取、存档动作全部通过配置与 hooks 注入；
- 只依赖 Phaser 与通用框架包。

详细接入方式见仓根 `docs/架构与复用.md`。
