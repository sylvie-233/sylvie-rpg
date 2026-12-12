import { QuestEditor } from '@/components/QuestEditor';
import { QUEST_REFERENCES, loadQuests } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const quests = await loadQuests();
  return <QuestEditor initialQuests={quests} references={QUEST_REFERENCES} />;
}
