import { createMigratedTestDb } from '../../test-utils/createMigratedTestDb';
import { getDatabaseInfo } from '../diagnostics';
import { MIGRATIONS } from '../migrations';
import { DEFAULT_RUBRIQUES } from '../seed/rubriques';
import { runSelfTest } from '../selfTest';

describe('runSelfTest', () => {
  it('passes every check on a freshly migrated database', async () => {
    const db = await createMigratedTestDb();

    const checks = await runSelfTest(db);

    expect(checks.filter((check) => !check.ok)).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(6);
    db.close();
  });
});

describe('getDatabaseInfo', () => {
  it('reports the schema version and how many rubriques exist', async () => {
    const db = await createMigratedTestDb();

    expect(await getDatabaseInfo(db)).toEqual({
      schemaVersion: MIGRATIONS.length,
      nbRubriques: DEFAULT_RUBRIQUES.length,
    });
    db.close();
  });
});
