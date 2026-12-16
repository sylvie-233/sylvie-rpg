import { normalizeCompanionState } from '@sylvie/rpg-companion';
import { defineMigration } from '@sylvie/rpg-save';
import { normalizeVisitedMaps, normalizeWorldObjects } from '@sylvie/rpg-session';
import type { SaveMigration } from '@sylvie/rpg-save';

/** 本作存档结构迁移；新字段必须在迁移与 normalizeLoadedState 两处都能补全 */
export const MOONLIT_SAVE_MIGRATIONS: SaveMigration[] = [
  defineMigration({
    from: 1,
    to: 2,
    description: '补充伙伴状态',
    migrate: (state) => {
      if (!state || typeof state !== 'object') {
        return state;
      }
      const record = state as Record<string, unknown>;
      return {
        ...record,
        companions: normalizeCompanionState(
          (record as { companions?: unknown }).companions,
        ),
      };
    },
  }),
  defineMigration({
    from: 2,
    to: 3,
    description: '补充世界对象状态与已访问地图',
    migrate: (state) => {
      if (!state || typeof state !== 'object') {
        return state;
      }
      const record = state as Record<string, unknown>;
      const currentMap =
        typeof record.currentMap === 'string' ? record.currentMap : '';
      const visitedMaps = normalizeVisitedMaps(record.visitedMaps);
      if (currentMap) visitedMaps[currentMap] = true;
      return {
        ...record,
        worldObjects: normalizeWorldObjects(record.worldObjects),
        visitedMaps,
      };
    },
  }),
];
