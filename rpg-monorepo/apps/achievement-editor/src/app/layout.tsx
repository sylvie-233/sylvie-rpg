import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';

import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  let name = '';
  try {
    const project = resolveEditorProject();
    name = project.meta.title ?? project.meta.name;
  } catch {
    // 项目未就绪时回退到通用标题
  }
  return {
    title: name ? `${name} 图鉴/成就编辑器` : '图鉴/成就编辑器',
    description: name
      ? `编辑${name}成就解锁条件，并预览魔物图鉴`
      : '编辑内容包成就解锁条件，并预览魔物图鉴',
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
