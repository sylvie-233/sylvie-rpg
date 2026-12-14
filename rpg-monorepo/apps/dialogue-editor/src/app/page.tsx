import { EditorApp } from '@/components/EditorApp';
import { loadDialogueBootstrap } from '@/lib/server-content';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function Page() {
  try {
    const bootstrap = await loadDialogueBootstrap();
    return (
      <EditorApp
        initialDialogues={bootstrap.dialogues}
        initialVersion={bootstrap.version}
        initialReferences={bootstrap.contentReferences}
        contentSets={bootstrap.contentSets}
        previewDefinitions={bootstrap.previewDefinitions}
        usages={bootstrap.usages}
      />
    );
  } catch (error) {
    return (
      <main className="fatal-error">
        <h1>无法加载对话内容</h1>
        <p>{error instanceof Error ? error.message : '未知错误'}</p>
        <p>
          编辑器需要在 <code>rpg-monorepo/apps/dialogue-editor</code> 下运行，并能访问
          <code>contents/moonlit/content/src/data/dialogues.json</code>。
        </p>
      </main>
    );
  }
}
