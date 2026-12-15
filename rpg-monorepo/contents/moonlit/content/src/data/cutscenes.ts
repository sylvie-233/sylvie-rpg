import type { CutsceneDef } from '@sylvie/types';

import cutscenesJson from './cutscenes.json';

/** 剧情演出数据由 `cutscenes.json` 维护，运行时、内容校验与编辑器共享 */
export const CUTSCENES = cutscenesJson as unknown as Record<string, CutsceneDef>;
