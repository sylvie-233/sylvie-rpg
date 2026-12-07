# @sylvie/rpg-content-tools

RPG 内容创作辅助工具，不依赖具体游戏内容。

## 能力

- `validateContentPack(content, options)`：引用完整性、数值范围、可选资源文件检查；
- `defineDialogue(script)`：线性对话 DSL，自动生成节点与 next 链；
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
