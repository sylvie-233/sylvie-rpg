import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';

import '@sylvie/rpg-react-cutscene/styles.css';
import './globals.css';

const FALLBACK_METADATA: Metadata = {
  title: '剧情演出编辑器',
  description: '编辑游戏剧情演出：触发条件、步骤时间线、媒体预览与 JSON 写回',
};

export async function generateMetadata(): Promise<Metadata> {
  try {
    const { meta } = resolveEditorProject();
    const gameName = meta.title ?? meta.name;
    return {
      title: `${gameName} · 剧情演出编辑器`,
      description: `编辑${gameName}剧情演出：触发条件、步骤时间线、媒体预览与 JSON 写回`,
    };
  } catch {
    return FALLBACK_METADATA;
  }
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
