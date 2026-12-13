import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';

import { createTranslator } from '@sylvie/rpg-i18n';
import type { LocaleCatalogs, Translator } from '@sylvie/rpg-i18n';

const IDENTITY_TRANSLATOR = createTranslator({
  locale: 'und',
  messages: {},
});

const I18nContext = createContext<Translator>(IDENTITY_TRANSLATOR);

export interface RpgI18nProviderProps {
  locale: string;
  messages: LocaleCatalogs;
  fallbackLocale?: string;
  onMissing?: (key: string, locale: string) => void;
  children: ReactNode;
}

/**
 * 通用本地化 Provider：框架组件通过 useTranslate 读取词条。
 * 未注入 Provider 时使用原文作为 key，因此组件在无 i18n 环境下仍可直接使用。
 */
export function RpgI18nProvider({
  locale,
  messages,
  fallbackLocale,
  onMissing,
  children,
}: RpgI18nProviderProps) {
  const translator = useMemo(
    () =>
      createTranslator({
        locale,
        messages,
        ...(fallbackLocale ? { fallbackLocale } : {}),
        ...(onMissing ? { onMissing } : {}),
      }),
    [fallbackLocale, locale, messages, onMissing],
  );
  return <I18nContext.Provider value={translator}>{children}</I18nContext.Provider>;
}

export function useTranslator(): Translator {
  return useContext(I18nContext);
}

/** 组件内翻译函数；支持插值与复数参数 */
export function useTranslate(): Translator['t'] {
  const translator = useTranslator();
  return translator.t;
}
