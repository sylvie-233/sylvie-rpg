import { normalizeCompanionState } from '@sylvie/rpg-companion';
import { defineMigration } from '@sylvie/rpg-save';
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
];
