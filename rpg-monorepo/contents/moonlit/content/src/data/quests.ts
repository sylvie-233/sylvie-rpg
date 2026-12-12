import type { QuestDef } from '@sylvie/types';

import questsJson from './quests.json';

/** 任务数据由 `quests.json` 维护，任务编辑器直接读写该文件 */
export const QUESTS = questsJson as unknown as Record<string, QuestDef>;
