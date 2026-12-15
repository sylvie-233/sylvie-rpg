import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';

import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const project = resolveEditorProject();
    return {
      title: `${project.meta.name} 对话编辑器`,
      description: `Yarn Spinner 风格的${project.meta.name}节点图对话编辑器`,
    };
  } catch {
    return {
      title: '对话编辑器',
      description: 'Yarn Spinner 风格的节点图对话编辑器',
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
