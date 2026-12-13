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
      return fallback ?? key;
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
