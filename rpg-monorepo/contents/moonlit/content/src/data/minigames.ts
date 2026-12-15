import type { MiniGameDef } from '@sylvie/types';

import minigamesJson from './minigames.json';

/** 小游戏数据由 `minigames.json` 维护，运行时与内容校验共享 */
export const MINIGAMES = minigamesJson as unknown as Record<string, MiniGameDef>;
