# @sylvie/rpg-session

可复用 RPG 会话引擎。输入一份 `RpgContentPack`，即可获得：

- 新游戏 / 读档 / 回标题 / 世界时间、昼夜与天气；
- 地图交互（NPC、宝箱、告示牌、存档点、回复之泉）；
- 对话、任务、商店、旅馆、入队；
- 回合制战斗（战斗规则来自 `@sylvie/rpg-core`）；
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
