import { EditorApp } from '@/components/EditorApp';
import { loadEditorBootstrap } from '@/lib/server-content';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function Page() {
  try {
    const bootstrap = await loadEditorBootstrap();
    return (
      <EditorApp
        initialMaps={bootstrap.maps}
        initialMetaList={bootstrap.metaList}
        tilesetMeta={bootstrap.tilesetMeta}
        initialReferences={bootstrap.references}
        initialVersions={bootstrap.versions}
        initialDialogues={bootstrap.dialogues}
        tilesetImageUrl="/api/tileset-image"
      />
    );
  } catch (error) {
    return (
      <main className="fatal-error">
        <h1>无法加载地图内容</h1>
        <p>{error instanceof Error ? error.message : '未知错误'}</p>
        <p>
          编辑器需要在 <code>rpg-monorepo/apps/map-editor</code> 下运行，并能访问仓库内的
          <code>contents/moonlit/game/assets/maps</code>。
        </p>
      </main>
    );
  }
}
