import { QuestEditor } from '@/components/QuestEditor';
import {
  buildQuestFlow,
  buildQuestReferences,
  loadQuests,
} from '@/lib/server-content';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const [loaded, params] = await Promise.all([loadQuests(), searchParams]);
  const requestedId = typeof params.id === 'string' ? params.id : '';
  const references = buildQuestReferences(loaded.quests);
  const flowReport = buildQuestFlow(loaded.quests);
  return (
    <QuestEditor
      initialQuests={loaded.quests}
      initialVersion={loaded.version}
      initialLoadIssues={loaded.issues}
      initialLoadWarnings={loaded.warnings}
      references={references}
      initialSelected={requestedId && loaded.quests[requestedId] ? requestedId : undefined}
      flow={flowReport.index}
      flowDiagnostics={flowReport.diagnostics}
    />
  );
}
