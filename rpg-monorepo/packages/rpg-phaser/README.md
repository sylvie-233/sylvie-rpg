# @sylvie/rpg-phaser

可复用 Phaser 4 表现层。

## 模块

- `asset-manifest`：声明式加载图片、图集、Tiled 地图与动画
- `scene-router`：统一停止/启动场景
- `grid-world`：通用 Tilemap 网格世界（碰撞、移动、交互、传送、遇敌、相机，使用 `@sylvie/rpg-input` 绑定）
- `world-sprite`：通用实体贴图（图集帧/动画、scale/displayHeight 等比缩放、origin/offset 锚点、可选深度）
- `action-keys`：动作绑定 → Phaser Key，冲突/重绑定由输入模块负责
- `battle-stage`：战斗背景、站位、伤害飘字、受击/倒下/升级演出
- `shader-effects`：全屏 Shader 效果层（雨/雪/雾/雷雨/暗角，GPU 实时绘制）
- `object-properties`：Tiled 对象属性读取

## 设计原则

- 不 import 具体游戏的 bridge / 数据 / 贴图；
- 实体解析、贴图工厂、模式读取、存档动作全部通过配置与 hooks 注入；
- 只依赖 Phaser 与通用框架包，不 import 具体游戏。

详细接入方式见仓根 `docs/架构与复用.md`。
