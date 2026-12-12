import { AchievementEditor } from '@/components/AchievementEditor';
import {
  ACHIEVEMENT_REFERENCES,
  BESTIARY_ENTRIES,
  loadAchievements,
} from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const achievements = await loadAchievements();
  return (
    <AchievementEditor
      initialAchievements={achievements}
      references={ACHIEVEMENT_REFERENCES}
      enemies={BESTIARY_ENTRIES}
    />
  );
}
