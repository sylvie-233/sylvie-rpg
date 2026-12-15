import { AchievementEditor } from '@/components/AchievementEditor';
import { loadEditorData } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const [data, params] = await Promise.all([loadEditorData(), searchParams]);
  const requestedId = typeof params.id === 'string' ? params.id : '';
  const initialSelectedId = data.achievements.some(
    (achievement) => achievement.id === requestedId,
  )
    ? requestedId
    : undefined;
  return (
    <AchievementEditor
      initialAchievements={data.achievements}
      initialVersion={data.version}
      initialIssues={data.issues}
      initialSelectedId={initialSelectedId}
      references={data.references}
      enemies={data.enemies}
      enemyVictoryFlags={data.enemyVictoryFlags}
      initialSimState={data.initialSimState}
      provenance={data.provenance}
    />
  );
}
