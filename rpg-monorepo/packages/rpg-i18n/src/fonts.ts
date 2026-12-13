/** 语言 → 字体栈映射；未配置时回退到 fallback */
export function localeFontFamily(
  locale: string,
  fonts: Record<string, string>,
  fallback = 'system-ui, sans-serif',
): string {
  return fonts[locale] ?? fonts[locale.split('-')[0] ?? ''] ?? fallback;
}
