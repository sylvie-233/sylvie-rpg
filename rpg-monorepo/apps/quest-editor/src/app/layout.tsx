import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';

import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const project = resolveEditorProject();
    const name = project.meta.name || project.game;
    return {
      title: `${name}任务编辑器`,
      description: `编辑${name}任务阶段、目标与奖励（contents/${project.game}）`,
    };
  } catch {
    return {
      title: '任务编辑器',
      description: '编辑内容包任务阶段、目标与奖励',
    };
  }
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
