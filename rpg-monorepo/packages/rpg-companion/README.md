# @sylvie/rpg-companion

可复用伙伴/宠物模块：按旗帜、任务完成或持有物品解锁，同一时间最多一名伙伴同行，提供全队属性光环。

```ts
import {
  activeCompanionDef,
  buildCompanionViews,
  isCompanionUnlocked,
  normalizeCompanionState,
} from '@sylvie/rpg-companion';

const context = {
  hasFlag: (flag) => Boolean(flags[flag]),
  isQuestCompleted: (questId) => quests[questId]?.status === 'completed',
  countItem: (itemId) => countItem(itemId),
};

const active = activeCompanionDef(content.companions, state.companions, context);
const views = buildCompanionViews(content.companions, state.companions, context);
```

状态只保存 `activeId`；解锁状态每次由旗帜 / 任务 / 背包实时推导，因此不需要迁移旧存档。
