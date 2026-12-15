import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';
import type { EditorProject } from '@sylvie/rpg-content-tools/editor-project';

import { EditorApp } from '@/components/EditorApp';
import { loadEditorBootstrap } from '@/lib/server-content';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function Page() {
  let project: EditorProject | undefined;
  try {
    project = resolveEditorProject();
    const bootstrap = await loadEditorBootstrap(project);
    const mapsPathLabel = `contents/${project.game}/game/assets/maps`;
    return (
      <EditorApp
        initialMaps={bootstrap.maps}
        initialMetaList={bootstrap.metaList}
        tilesetMeta={bootstrap.tilesetMeta}
        initialReferences={bootstrap.references}
        initialVersions={bootstrap.versions}
        initialDialogues={bootstrap.dialogues}
        tilesetImageUrl="/api/tileset-image"
        mapsPathLabel={mapsPathLabel}
      />
    );
  } catch (error) {
    const mapsPathLabel = project
      ? `contents/${project.game}/game/assets/maps`
      : 'contents/<game>/game/assets/maps';
    return (
      <main className="fatal-error">
        <h1>无法加载地图内容</h1>
        <p>{error instanceof Error ? error.message : '未知错误'}</p>
        <p>
          编辑器需要在 <code>rpg-monorepo/apps/map-editor</code> 下运行，并能访问仓库内的
          <code>{mapsPathLabel}</code>。可通过环境变量 <code>SYLVIE_GAME</code>{' '}
          指定其他游戏项目。
        </p>
      </main>
    );
  }
}
