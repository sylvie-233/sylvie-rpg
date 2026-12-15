import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';

import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const project = resolveEditorProject();
    return {
      title: `${project.meta.name} 数据表编辑器`,
      description: `编辑${project.meta.name}的物品、技能、敌人、商店与配方数据表，支持 CSV 导入导出`,
    };
  } catch {
    return {
      title: '数据表编辑器',
      description: '编辑物品、技能、敌人、商店与配方数据表，支持 CSV 导入导出',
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
