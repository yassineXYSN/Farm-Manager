import { createMigratedTestDb } from '../../test-utils/createMigratedTestDb';
import { createTestDb } from '../../test-utils/createTestDb';
import { getDatabaseInfo } from '../diagnostics';
import { MIGRATIONS } from '../migrations';
import { DEFAULT_RUBRIQUES } from '../seed/rubriques';
import { checkCreditsRebuild, runSelfTest } from '../selfTest';

describe('runSelfTest', () => {
  it('passes every check on a freshly migrated database, standalone credits included', async () => {
    const db = await createMigratedTestDb();

    const checks = await runSelfTest(db);

    expect(checks.filter((check) => !check.ok)).toEqual([]);
    expect(checks.map((check) => check.label)).toContain('Crédit hors vente payé en deux fois');
    expect(checks.map((check) => check.label)).toContain("Statistiques d'une caisse et des crédits");
    expect(checks).toHaveLength(8);
    db.close();
  });
});

describe('checkCreditsRebuild', () => {
  it('replays the credits rebuild on a database holding repaid credits', async () => {
    const db = createTestDb();

    expect(await checkCreditsRebuild(db)).toEqual({ label: 'Migration des crédits avec paiements', ok: true });
    db.close();
  });

  it('reports a failure instead of throwing', async () => {
    // Already at the latest version: it cannot be taken back to version 3.
    const db = await createMigratedTestDb();

    expect(await checkCreditsRebuild(db)).toMatchObject({ ok: false, detail: expect.stringMatching(/plus récente/) });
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
