import { QuestEditor } from '@/components/QuestEditor';
import { QUEST_REFERENCES, buildQuestFlow, loadQuests } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const [quests, params] = await Promise.all([loadQuests(), searchParams]);
  const requestedId = typeof params.id === 'string' ? params.id : '';
  const flow = buildQuestFlow(quests);
  return (
    <QuestEditor
      initialQuests={quests}
      references={QUEST_REFERENCES}
      initialSelected={requestedId && quests[requestedId] ? requestedId : undefined}
      flow={flow}
    />
  );
}
