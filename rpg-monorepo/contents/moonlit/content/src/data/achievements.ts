import type { AchievementDef } from '@sylvie/types';

import achievementsJson from './achievements.json';

/** 成就数据由 `achievements.json` 维护，成就编辑器直接读写该文件 */
export const ACHIEVEMENTS = achievementsJson as AchievementDef[];
