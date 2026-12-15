import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';

import './globals.css';

const FALLBACK_METADATA: Metadata = {
  title: '小游戏编辑器',
  description: '编辑小游戏定义与钓鱼配置：权重概率、收购价预览与 JSON 写回',
};

export async function generateMetadata(): Promise<Metadata> {
  try {
    const { meta } = resolveEditorProject();
    const gameName = meta.title ?? meta.name;
    return {
      title: `${gameName} · 小游戏编辑器`,
      description: `编辑${gameName}的小游戏定义与钓鱼配置，写回 minigames.json`,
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
