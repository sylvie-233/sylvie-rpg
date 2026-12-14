# @sylvie/rpg-content-tools

RPG 内容创作辅助工具，不依赖具体游戏内容。

## 能力

- `validateContentPack(content, options)`：引用完整性、数值范围、可选资源文件检查；
- `buildContentReferences(content)`：为编辑器生成物品/任务/商店/遭遇/地图/对话/角色/敌人/旗帜/立绘/说话人引用索引；
- `validateDialogueReferences(dialogues, sets)`：校验对话中的跨内容引用；
- `defineDialogue(script)`：线性对话 DSL，自动生成节点与 next 链；
- `defineQuest(script)` / `questStage`：任务 DSL，字符串阶段自动转换；
- `schema/content-pack.schema.json`：由 TypeScript 类型生成的 JSON Schema；
- `@sylvie/rpg-content-tools/schema`：AJV 形状校验 + 引用校验（支持任意 JSON 内容包）；
- `@sylvie/rpg-content-tools/editor-io`（仅 Node 服务端）：内容文件版本指纹、乐观并发校验与临时文件 + rename 原子写入；
- `validateAtlasDocument` / `readPngDimensions`：TexturePacker JSON Hash 图集、PNG 尺寸与动画参数校验，供精灵表编辑器与 `validate:content` 共用；
- 可被 CLI、编辑器、测试与 CI 复用。

## 内容包校验

```ts
import { validateContentPack } from '@sylvie/rpg-content-tools';

const issues = validateContentPack(MY_CONTENT, {
  assets: {
    iconExists: (name) => fs.existsSync(`assets/icons/${name}.png`),
    mapExists: (id) => fs.existsSync(`assets/maps/${id}.json`),
  },
});
```

## JSON Schema

```bash
pnpm --filter @sylvie/rpg-content-tools generate:schema
```

生成 `schema/content-pack.schema.json`，可用于编辑器提示与 JSON 内容校验。

```ts
import { parseContentPack } from '@sylvie/rpg-content-tools/schema';
const { content, issues } = parseContentPack(json);
```

## 线性对话 DSL

```ts
import { defineDialogue } from '@sylvie/rpg-content-tools';

const guard = defineDialogue({
  id: 'guard',
  speaker: '卫兵',
  portrait: 'guard',
  lines: [
    { text: '欢迎来到王都。' },
    { text: '最近城外不太平。' },
  ],
});
```

## 任务 DSL

```ts
import { defineQuest, questStage } from '@sylvie/rpg-content-tools';

const quest = defineQuest({
  id: 'q',
  title: '任务',
  summary: '',
  kind: 'side',
  stages: [
    '与 NPC 对话',
    questStage('收集药草', { type: 'item', itemId: 'herb', count: 3, label: '药草' }),
  ],
});
```
