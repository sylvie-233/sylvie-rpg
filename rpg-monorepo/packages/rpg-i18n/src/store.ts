import { createTranslator } from './translator';
import type { LocaleCatalog, LocaleCatalogs, Translator } from './translator';

export interface LocaleStoreOptions {
  locale: string;
  fallbackLocale?: string;
  catalogs: LocaleCatalogs;
  onMissing?: (key: string, locale: string) => void;
}

export interface LocaleStore {
  readonly locale: string;
  readonly available: string[];
  setLocale(locale: string): void;
  register(locale: string, catalog: LocaleCatalog): void;
  translator(): Translator;
  subscribe(listener: (locale: string) => void): () => void;
}

/**
 * 语言注册表：保存当前语言、可用语言与订阅者。
 * 纯数据层，不依赖 DOM / React，可直接用于游戏、编辑器或服务端。
 */
export function createLocaleStore(options: LocaleStoreOptions): LocaleStore {
  let catalogs: LocaleCatalogs = { ...options.catalogs };
  let locale = options.locale;
  const listeners = new Set<(locale: string) => void>();

  const store: LocaleStore = {
    get locale() {
      return locale;
    },
    get available() {
      return Object.keys(catalogs);
    },
    setLocale(next) {
      if (next === locale || !catalogs[next]) {
        return;
      }
      locale = next;
      for (const listener of listeners) {
        listener(locale);
      }
    },
    register(nextLocale, catalog) {
      catalogs = { ...catalogs, [nextLocale]: catalog };
      for (const listener of listeners) {
        listener(locale);
      }
    },
    translator() {
      return createTranslator({
        locale,
        messages: catalogs,
        ...(options.fallbackLocale ? { fallbackLocale: options.fallbackLocale } : {}),
        ...(options.onMissing ? { onMissing: options.onMissing } : {}),
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
}

export interface LocaleStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readStoredLocale(
  storage: LocaleStorageLike | undefined,
  key: string,
  fallback: string,
  available: string[],
): string {
  if (!storage) {
    return fallback;
  }
  try {
    const value = storage.getItem(key);
    return value && available.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function writeStoredLocale(
  storage: LocaleStorageLike | undefined,
  key: string,
  locale: string,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(key, locale);
  } catch {
    // 存储不可用时忽略
  }
}
