import type { RpgLocaleDef } from '@sylvie/types';

import { EN_CONTENT_MESSAGES } from './en';

/** 内容包语言表；messages 以中文原文为 key，缺失时回退中文 */
export const MOONLIT_LOCALES: RpgLocaleDef[] = [
  {
    id: 'zh-CN',
    name: '简体中文',
    fontFamily: "'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif",
  },
  {
    id: 'en',
    name: 'English',
    fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
    messages: EN_CONTENT_MESSAGES,
  },
];
