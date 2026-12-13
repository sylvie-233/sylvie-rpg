# @sylvie/rpg-i18n

可复用文本本地化模块：语言回退、插值、复数、数字/日期/列表格式化、语言注册表与字体映射。不依赖 DOM / React / 本作内容。

```ts
import { createLocaleStore, localeFontFamily } from '@sylvie/rpg-i18n';

const store = createLocaleStore({
  locale: 'zh-CN',
  fallbackLocale: 'zh-CN',
  catalogs: {
    'zh-CN': { 'menu.start': '开始游戏', greeting: '你好，{name}' },
    en: { 'menu.start': 'Start Game', greeting: 'Hello, {name}' },
  },
});

store.setLocale('en');
const t = store.translator();
t('greeting', { name: 'Sylvie' }); // Hello, Sylvie
t.formatNumber(1234);              // 1,234
localeFontFamily('en-US', { en: 'Inter' });
```

- `t(key, params?, fallback?)`：当前语言 → 回退语言 → fallback/key
- `PluralForms`：`zero/one/two/few/many/other`，按 `params.count` 与 `Intl.PluralRules` 选择
- `formatNumber` / `formatDate` / `formatList`：基于 `Intl`
- `createLocaleStore`：当前语言、可用语言、注册词典与订阅
- `readStoredLocale` / `writeStoredLocale`：`localStorage` 等存储适配
- `localeFontFamily`：按完整 locale 或语言前缀选择字体栈
