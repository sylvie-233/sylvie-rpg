import { AchievementEditor } from '@/components/AchievementEditor';
import {
  ACHIEVEMENT_REFERENCES,
  BESTIARY_ENTRIES,
  loadAchievements,
} from '@/lib/server-content';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const [achievements, params] = await Promise.all([loadAchievements(), searchParams]);
  const requestedId = typeof params.id === 'string' ? params.id : '';
  const initialSelectedId = achievements.some((achievement) => achievement.id === requestedId)
    ? requestedId
    : undefined;
  return (
    <AchievementEditor
      initialAchievements={achievements}
      initialSelectedId={initialSelectedId}
      references={ACHIEVEMENT_REFERENCES}
      enemies={BESTIARY_ENTRIES}
    />
  );
}
