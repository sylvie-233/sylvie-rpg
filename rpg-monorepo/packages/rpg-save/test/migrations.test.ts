import { describe, expect, it } from 'vitest';

import {
  createSaveMigrator,
  defineMigration,
  SaveMigrationError,
  validateMigrationChain,
} from '../src/migrations';

function expectCode(fn: () => void, code: string): void {
  try {
    fn();
    throw new Error('预期抛出 SaveMigrationError');
  } catch (error) {
    expect(error).toBeInstanceOf(SaveMigrationError);
    expect((error as SaveMigrationError).code).toBe(code);
  }
}

describe('存档迁移链', () => {
  it('按版本顺序应用迁移并记录已应用步骤', () => {
    const migrator = createSaveMigrator(3, [
      defineMigration({
        from: 2,
        to: 3,
        description: '补装备',
        migrate: (state) => ({ ...(state as object), equipment: [] }),
      }),
      defineMigration({
        from: 1,
        to: 2,
        description: '补伙伴',
        migrate: (state) => ({ ...(state as object), companions: {} }),
      }),
    ]);
    const result = migrator.migrate({ gold: 10 }, 1);
    expect(result.state).toEqual({ gold: 10, companions: {}, equipment: [] });
    expect(result.applied.map((step) => `${step.from}->${step.to}`)).toEqual([
      '1->2',
      '2->3',
    ]);
    expect(migrator.currentVersion).toBe(3);
    expect(migrator.migrations.map((migration) => migration.from)).toEqual([1, 2]);
  });

  it('当前版本存档不执行迁移', () => {
    const migrator = createSaveMigrator(2, [
      defineMigration({ from: 1, to: 2, migrate: (state) => state }),
    ]);
    const state = { gold: 5 };
    expect(migrator.migrate(state, 2)).toEqual({ state, applied: [] });
  });

  it('拒绝未来版本、重复版本、非单步与缺失链', () => {
    const migrator = createSaveMigrator(3, [
      defineMigration({ from: 1, to: 2, migrate: (state) => state }),
      defineMigration({ from: 2, to: 3, migrate: (state) => state }),
    ]);
    expectCode(() => migrator.migrate({}, 4), 'future');

    expectCode(
      () =>
        createSaveMigrator(2, [
          defineMigration({ from: 1, to: 2, migrate: (state) => state }),
          defineMigration({ from: 1, to: 2, migrate: (state) => state }),
        ]),
      'duplicate',
    );
    expectCode(
      () =>
        createSaveMigrator(2, [
          defineMigration({ from: 1, to: 3, migrate: (state) => state }),
        ]),
      'invalid-migration',
    );
    expectCode(
      () =>
        createSaveMigrator(3, [
          defineMigration({ from: 1, to: 2, migrate: (state) => state }),
        ]),
      'gap',
    );
  });

  it('迁移抛错时包装为 failure', () => {
    const migrator = createSaveMigrator(2, [
      defineMigration({
        from: 1,
        to: 2,
        migrate: () => {
          throw new Error('坏数据');
        },
      }),
    ]);
    expectCode(() => migrator.migrate({}, 1), 'failure');
  });

  it('直接校验迁移链', () => {
    expect(() => validateMigrationChain(1, [])).not.toThrow();
    expectCode(() => validateMigrationChain(0, []), 'invalid-version');
  });
});
