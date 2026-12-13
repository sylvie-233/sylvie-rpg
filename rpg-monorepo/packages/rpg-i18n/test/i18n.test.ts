import { describe, expect, it } from 'vitest';

import { localeFontFamily } from '../src/fonts';
import { createLocaleStore, readStoredLocale, writeStoredLocale } from '../src/store';
import type { LocaleStorageLike } from '../src/store';
import { containsCjk, createTranslator, translateDeep } from '../src/translator';

const CATALOGS = {
  'zh-CN': {
    'menu.start': '开始游戏',
    'greeting': '你好，{name}',
    'items.count': { one: '{count} 件物品', other: '{count} 件物品' },
    'only.zh': '仅中文',
  },
  en: {
    'menu.start': 'Start Game',
    'greeting': 'Hello, {name}',
    'items.count': { one: '{count} item', other: '{count} items' },
  },
};

describe('翻译器', () => {
  it('查找、插值与回退语言', () => {
    const translator = createTranslator({
      locale: 'en',
      fallbackLocale: 'zh-CN',
      messages: CATALOGS,
    });
    expect(translator.t('menu.start')).toBe('Start Game');
    expect(translator.t('greeting', { name: 'Sylvie' })).toBe('Hello, Sylvie');
    expect(translator.t('only.zh')).toBe('仅中文');
    expect(translator.has('only.zh')).toBe(true);
  });

  it('复数选择与缺省值', () => {
    const translator = createTranslator({ locale: 'en', messages: CATALOGS });
    expect(translator.t('items.count', { count: 1 })).toBe('1 item');
    expect(translator.t('items.count', { count: 3 })).toBe('3 items');
    expect(translator.t('missing', undefined, '兜底')).toBe('兜底');
    expect(translator.t('第 {round} 回合', { round: 3 })).toBe('第 3 回合');
  });

  it('深度翻译只处理 CJK 展示文本', () => {
    const translator = createTranslator({
      locale: 'en',
      messages: {
        en: {
          '获得药草': 'Obtained Herb',
          'menu': 'Menu',
        },
      },
    });
    expect(containsCjk('获得药草')).toBe(true);
    expect(containsCjk('item.herb')).toBe(false);
    const source = {
      id: 'herb',
      name: '获得药草',
      tags: ['menu', '获得药草'],
      nested: { flag: 'met_elder', text: '获得药草' },
    };
    expect(translateDeep(source, translator)).toEqual({
      id: 'herb',
      name: 'Obtained Herb',
      tags: ['menu', 'Obtained Herb'],
      nested: { flag: 'met_elder', text: 'Obtained Herb' },
    });
  });

  it('缺失键回调与格式化', () => {
    const missing: string[] = [];
    const translator = createTranslator({
      locale: 'zh-CN',
      messages: CATALOGS,
      onMissing: (key) => missing.push(key),
    });
    expect(translator.t('missing.key')).toBe('missing.key');
    expect(missing).toEqual(['missing.key']);
    expect(translator.formatNumber(1234567)).toContain('1,234,567');
    expect(translator.formatList(['甲', '乙'])).toContain('甲');
  });
});

describe('语言注册表', () => {
  it('切换语言、注册词典并通知订阅者', () => {
    const store = createLocaleStore({
      locale: 'zh-CN',
      fallbackLocale: 'zh-CN',
      catalogs: CATALOGS,
    });
    const seen: string[] = [];
    const unsubscribe = store.subscribe((locale) => seen.push(locale));
    expect(store.available).toEqual(['zh-CN', 'en']);
    store.setLocale('en');
    expect(store.translator().t('menu.start')).toBe('Start Game');
    store.register('ja', { 'menu.start': 'ゲーム開始' });
    store.setLocale('ja');
    expect(store.translator().t('menu.start')).toBe('ゲーム開始');
    unsubscribe();
    store.setLocale('zh-CN');
    expect(seen).toEqual(['en', 'en', 'ja']);
  });

  it('读取/写入持久化语言并校验可用性', () => {
    const values = new Map<string, string>();
    const storage: LocaleStorageLike = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    };
    expect(readStoredLocale(storage, 'locale', 'zh-CN', ['zh-CN', 'en'])).toBe('zh-CN');
    writeStoredLocale(storage, 'locale', 'en');
    expect(readStoredLocale(storage, 'locale', 'zh-CN', ['zh-CN', 'en'])).toBe('en');
    expect(readStoredLocale(storage, 'locale', 'zh-CN', ['zh-CN'])).toBe('zh-CN');
    expect(readStoredLocale(undefined, 'locale', 'zh-CN', [])).toBe('zh-CN');
  });
});

describe('字体映射', () => {
  it('按完整 locale、语言前缀与 fallback 查找', () => {
    const fonts = { en: 'Inter, sans-serif', ja: 'Noto Sans JP' };
    expect(localeFontFamily('en-US', fonts)).toBe('Inter, sans-serif');
    expect(localeFontFamily('ja-JP', fonts)).toBe('Noto Sans JP');
    expect(localeFontFamily('zh-CN', fonts, 'serif')).toBe('serif');
  });
});
