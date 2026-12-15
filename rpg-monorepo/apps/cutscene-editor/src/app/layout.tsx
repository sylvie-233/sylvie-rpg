import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import '@sylvie/rpg-react-cutscene/styles.css';
import './globals.css';

export const metadata: Metadata = {
  title: '月影剧情演出编辑器',
  description: '编辑月影物语剧情演出：触发条件、步骤时间线、媒体预览与 JSON 写回',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
