# @sylvie/content-moonlit

《月影物语》的完整内容包。它只包含数据与内容包契约实例，不包含会话/战斗/存档逻辑。

## 内容

- `src/content.ts`：`MOONLIT_CONTENT`（`RpgContentPack`）——角色、技能、物品、敌人、遭遇、任务、对话、商店、地图、成就、初始状态、规则、结局；
- `src/data/`：具体数据表、`maps.json` 地图元数据与 `dialogues.json` 对话节点图；
- `src/data/dialogues.ts`：导入 `dialogues.json` 并导出 `DIALOGUES`；
- `test/content.test.ts`：内容引用完整性校验；
- `test/session-integration.test.ts`：用本内容包驱动 `@sylvie/rpg-session` 的集成测试。

本包位于 `contents/moonlit/content`，与 `packages/` 下的可复用框架分离。

## 新项目怎么做

复制 `contents/moonlit/` 整个目录为新游戏目录，替换 `content/src/data` 与 `game` / `ui` 资源，然后在 `content.ts` 中组装新的 `RpgContentPack`。
`@sylvie/rpg-session` 不需要任何代码修改。

```ts
import { RpgSession } from '@sylvie/rpg-session';
import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';

const session = new RpgSession(MOONLIT_CONTENT);
session.newGame();
```
