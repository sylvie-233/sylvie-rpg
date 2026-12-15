import { CutsceneEditor } from '@/components/CutsceneEditor';
import { loadEditorData } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const [data, params] = await Promise.all([loadEditorData(), searchParams]);
  const requestedId = typeof params.id === 'string' ? params.id : '';
  const initialSelectedId = data.cutscenes[requestedId]
    ? requestedId
    : undefined;
  return (
    <CutsceneEditor
      initialCutscenes={data.cutscenes}
      initialVersion={data.version}
      initialIssues={data.issues}
      initialSelectedId={initialSelectedId}
      references={data.references}
      media={data.media}
      mediaDirHint={data.mediaDirHint}
      links={data.links}
      usages={data.usages}
      flagSources={data.flagSources}
      achievementInfo={data.achievementInfo}
    />
  );
}
