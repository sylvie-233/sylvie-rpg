import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';

import { EditorApp } from '@/components/EditorApp';
import { loadDialogueBootstrap } from '@/lib/server-content';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function describeProject(): { name?: string; dialoguesPath: string } {
  try {
    const project = resolveEditorProject();
    return {
      name: project.meta.name,
      dialoguesPath: `contents/${project.game}/content/src/data/dialogues.json`,
    };
  } catch {
    return { dialoguesPath: 'contents/<游戏目录>/content/src/data/dialogues.json' };
  }
}

export default async function Page() {
  try {
    const bootstrap = await loadDialogueBootstrap();
    const project = describeProject();
    return (
      <EditorApp
        initialDialogues={bootstrap.dialogues}
        initialVersion={bootstrap.version}
        initialReferences={bootstrap.contentReferences}
        contentSets={bootstrap.contentSets}
        previewDefinitions={bootstrap.previewDefinitions}
        usages={bootstrap.usages}
        {...(project.name ? { projectName: project.name } : {})}
      />
    );
  } catch (error) {
    const project = describeProject();
    return (
      <main className="fatal-error">
        <h1>无法加载对话内容</h1>
        <p>{error instanceof Error ? error.message : '未知错误'}</p>
        <p>
          编辑器需要在 <code>rpg-monorepo/apps/dialogue-editor</code> 下运行，并能访问
          <code>{project.dialoguesPath}</code>。可通过环境变量 <code>SYLVIE_GAME</code>{' '}
          指定要编辑的游戏目录。
        </p>
      </main>
    );
  }
}
