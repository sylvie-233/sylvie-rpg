# @sylvie/rpg-session

可复用 RPG 会话引擎。输入一份 `RpgContentPack`，即可获得：

- 新游戏 / 读档 / 回标题 / 二周目继承 / 世界时间、昼夜与天气；
- 地图交互（NPC、宝箱、告示牌、存档点、回复之泉）；
- 对话、任务、商店、旅馆、入队；
- 回合制战斗（战斗规则来自 `@sylvie/rpg-combat`）；
- 成就、魔物图鉴、角色天赋树；
- 存档编解码与自动存档所需状态；
- UI 快照与剧情结局。

## 最小接入

```ts
import { RpgSession, createGameSaveService } from '@sylvie/rpg-session';
import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';

const session = new RpgSession(MOONLIT_CONTENT, { now: Date.now });
const save = createGameSaveService(MOONLIT_CONTENT, storage);
session.newGame();
```

新项目只需要提供自己的 `RpgContentPack`，不需要修改本包。

## 内部模块

- `session.ts`：状态机编排、探索/对话/战斗/任务流程
- `snapshot.ts`：纯函数构建 `UiState` 与各类 UI 视图
- `shop-actions.ts`：库存刷新、购买/出售
- `menu-actions.ts`：场景道具、快捷栏、装备、天赋与合成
- `new-game-plus.ts`：二周目状态继承与剧情重置
- `adapters/*`：属性、背包、战斗与存档的内容包适配
