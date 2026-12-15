import { MinigameEditor } from '@/components/MinigameEditor';
import { loadEditorData } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const [data, params] = await Promise.all([loadEditorData(), searchParams]);
  const requestedId = typeof params.id === 'string' ? params.id : '';
  const initialSelectedId = data.minigames[requestedId] ? requestedId : undefined;
  return (
    <MinigameEditor
      initialMinigames={data.minigames}
      initialVersion={data.version}
      initialIssues={data.issues}
      initialSelectedId={initialSelectedId}
      items={data.items}
      flags={data.flags}
      project={data.project}
    />
  );
}
