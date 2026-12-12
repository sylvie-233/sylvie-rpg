import type { EnemyDef } from '@sylvie/types';

import enemiesJson from './enemies.json';

/** 敌人数据由 `enemies.json` 维护，数据表编辑器直接读写该文件 */
export const ENEMIES = enemiesJson as unknown as Record<string, EnemyDef>;

export function getEnemy(id: string): EnemyDef | undefined {
  return ENEMIES[id];
}
