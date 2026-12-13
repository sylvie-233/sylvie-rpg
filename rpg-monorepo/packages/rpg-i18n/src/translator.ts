export type TranslationValue = string | PluralForms;

export interface PluralForms {
  zero?: string;
  one?: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
}

export type LocaleCatalog = Record<string, TranslationValue>;
export type LocaleCatalogs = Record<string, LocaleCatalog>;
export type TranslateParams = Record<string, string | number>;

export interface TranslatorOptions {
  locale: string;
  fallbackLocale?: string;
  messages: LocaleCatalogs;
  onMissing?: (key: string, locale: string) => void;
}

export interface Translator {
  readonly locale: string;
  readonly fallbackLocale?: string;
  /** 查询文本；支持 {name} 插值与 count 复数 */
  t(key: string, params?: TranslateParams, fallback?: string): string;
  has(key: string): boolean;
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
  formatDate(value: Date | number, options?: Intl.DateTimeFormatOptions): string;
  formatList(items: string[]): string;
}

function interpolate(template: string, params: TranslateParams | undefined): string {
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params[name];
    return value === undefined ? `{${name}}` : String(value);
  });
}

function selectPlural(value: PluralForms, locale: string, count: number | undefined): string {
  if (count === undefined) {
    return value.other;
  }
  let category = 'other';
  try {
    category = new Intl.PluralRules(locale).select(count);
  } catch {
    category = count === 1 ? 'one' : 'other';
  }
  return (
    value[category as keyof PluralForms] ??
    (count === 1 ? value.one : undefined) ??
    value.other
  );
}

function resolve(
  messages: LocaleCatalogs,
  locale: string,
  key: string,
  params: TranslateParams | undefined,
): string | null {
  const value = messages[locale]?.[key];
  if (value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    return interpolate(value, params);
  }
  return interpolate(
    selectPlural(value, locale, params?.count as number | undefined),
    params,
  );
}

export function createTranslator(options: TranslatorOptions): Translator {
  const { locale, fallbackLocale, messages, onMissing } = options;

  const translator: Translator = {
    locale,
    ...(fallbackLocale ? { fallbackLocale } : {}),
    t(key, params, fallback) {
      const primary = resolve(messages, locale, key, params);
      if (primary !== null) {
        return primary;
      }
      if (fallbackLocale && fallbackLocale !== locale) {
        const secondary = resolve(messages, fallbackLocale, key, params);
        if (secondary !== null) {
          return secondary;
        }
      }
      onMissing?.(key, locale);
      return interpolate(fallback ?? key, params);
    },
    has(key) {
      return (
        messages[locale]?.[key] !== undefined ||
        (fallbackLocale ? messages[fallbackLocale]?.[key] !== undefined : false)
      );
    },
    formatNumber(value, numberOptions) {
      try {
        return new Intl.NumberFormat(locale, numberOptions).format(value);
      } catch {
        return String(value);
      }
    },
    formatDate(value, dateOptions) {
      try {
        return new Intl.DateTimeFormat(locale, dateOptions).format(
          value instanceof Date ? value : new Date(value),
        );
      } catch {
        return String(value);
      }
    },
    formatList(items) {
      try {
        return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(items);
      } catch {
        return items.join(', ');
      }
    },
  };
  return translator;
}

/** 是否包含可翻译的 CJK 文本；用于只翻译展示文本而跳过 id/flag */
export function containsCjk(text: string): boolean {
  return /[\u3400-\u9fff\uf900-\ufaff]/.test(text);
}

/**
 * 深度翻译展示数据：只处理字符串、数组与普通对象。
 * 默认只翻译包含 CJK 的字符串，避免把 id、旗帜与资源名当作词条。
 */
export function translateDeep<T>(
  value: T,
  translator: Translator,
  shouldTranslate: (text: string) => boolean = containsCjk,
): T {
  if (typeof value === 'string') {
    return (
      shouldTranslate(value) ? translator.t(value, undefined, value) : value
    ) as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => translateDeep(entry, translator, shouldTranslate)) as T;
  }
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = translateDeep(entry, translator, shouldTranslate);
    }
    return result as T;
  }
  return value;
}
