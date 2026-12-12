export interface SaveMigration {
  /** 旧存档版本 */
  from: number;
  /** 迁移后的版本；必须等于 from + 1 */
  to: number;
  description?: string;
  migrate(state: unknown): unknown;
}

export interface AppliedMigration {
  from: number;
  to: number;
  description?: string;
}

export interface SaveMigrationResult {
  state: unknown;
  applied: AppliedMigration[];
}

export type SaveMigrationErrorCode =
  | 'invalid-version'
  | 'invalid-migration'
  | 'duplicate'
  | 'gap'
  | 'future'
  | 'failure';

export class SaveMigrationError extends Error {
  constructor(
    readonly code: SaveMigrationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SaveMigrationError';
  }
}

export function defineMigration(migration: SaveMigration): SaveMigration {
  return migration;
}

function assertVersion(version: number, label: string): void {
  if (!Number.isInteger(version) || version < 1) {
    throw new SaveMigrationError(
      'invalid-version',
      `${label} 必须是大于等于 1 的整数，收到 ${String(version)}`,
    );
  }
}

/** 校验迁移链：每级唯一、单步递增，并覆盖 1..currentVersion-1 */
export function validateMigrationChain(
  currentVersion: number,
  migrations: SaveMigration[],
): void {
  assertVersion(currentVersion, 'currentVersion');
  const byFrom = new Map<number, SaveMigration>();
  for (const migration of migrations) {
    assertVersion(migration.from, 'migration.from');
    assertVersion(migration.to, 'migration.to');
    if (migration.to !== migration.from + 1) {
      throw new SaveMigrationError(
        'invalid-migration',
        `迁移 ${migration.from}→${migration.to} 必须是单步递增`,
      );
    }
    if (migration.to > currentVersion) {
      throw new SaveMigrationError(
        'invalid-migration',
        `迁移 ${migration.from}→${migration.to} 超过当前版本 ${currentVersion}`,
      );
    }
    if (byFrom.has(migration.from)) {
      throw new SaveMigrationError(
        'duplicate',
        `版本 ${migration.from} 存在重复迁移`,
      );
    }
    byFrom.set(migration.from, migration);
  }
  for (let version = 1; version < currentVersion; version += 1) {
    if (!byFrom.has(version)) {
      throw new SaveMigrationError('gap', `缺少版本 ${version}→${version + 1} 的迁移`);
    }
  }
}

export interface SaveMigrator {
  readonly currentVersion: number;
  readonly migrations: readonly SaveMigration[];
  migrate(state: unknown, fromVersion: number): SaveMigrationResult;
}

/**
 * 创建存档迁移器。
 * 迁移函数只处理原始 JSON 状态；校验、默认字段补全仍由 SaveCodec.validate 完成。
 */
export function createSaveMigrator(
  currentVersion: number,
  migrations: SaveMigration[],
): SaveMigrator {
  validateMigrationChain(currentVersion, migrations);
  const byFrom = new Map(migrations.map((migration) => [migration.from, migration]));
  const sorted = [...migrations].sort((left, right) => left.from - right.from);

  return {
    currentVersion,
    migrations: sorted,
    migrate(state, fromVersion) {
      assertVersion(fromVersion, 'fromVersion');
      if (fromVersion > currentVersion) {
        throw new SaveMigrationError(
          'future',
          `存档版本 ${fromVersion} 高于当前版本 ${currentVersion}`,
        );
      }
      let current = state;
      const applied: AppliedMigration[] = [];
      for (let version = fromVersion; version < currentVersion; version += 1) {
        const migration = byFrom.get(version);
        if (!migration) {
          throw new SaveMigrationError('gap', `缺少版本 ${version}→${version + 1} 的迁移`);
        }
        try {
          current = migration.migrate(current);
        } catch (error) {
          throw new SaveMigrationError(
            'failure',
            `版本 ${version}→${version + 1} 迁移失败：${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
        applied.push({
          from: migration.from,
          to: migration.to,
          ...(migration.description ? { description: migration.description } : {}),
        });
      }
      return { state: current, applied };
    },
  };
}
