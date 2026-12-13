# __DISPLAY_NAME__ 内容包

由 `pnpm new:content` 生成。

## 下一步

1. 编辑 `src/content.ts`：角色、技能、物品、敌人、任务、对话、商店、地图、成就、初始状态、规则；
   - 模板已包含装备套装、伙伴、敌人阶段、难度与二周目缩放示例；
   - 保存结构版本为 2，后续修改请同步迁移；
2. 补充资源：角色/敌人/立绘/图标/地图 JSON；
3. 运行：

```bash
pnpm install
pnpm --filter @sylvie/content-__NAME__ typecheck
pnpm --filter @sylvie/content-__NAME__ validate
pnpm --filter @sylvie/content-__NAME__ test
```

## 接入会话引擎

```ts
import { RpgSession } from '@sylvie/rpg-session';
import { CONTENT } from '@sylvie/content-__NAME__';

const session = new RpgSession(CONTENT);
session.newGame();
```

然后按 `docs/架构与复用.md` 接入 Phaser 世界场景、资源清单与 React UI。

## 本地化

`content.ts` 的 `locales` 可声明多语言，`messages` 以中文原文为 key，缺失时回退中文；`rules.defaultLocaleId` 指定默认语言。React UI 通过 `@sylvie/rpg-react` 的 `RpgI18nProvider` / `useTranslate` 接入，详见 `docs/本地化.md`。
