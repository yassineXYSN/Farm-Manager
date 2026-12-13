import { createMigratedTestDb } from '../../test-utils/createMigratedTestDb';
import { createCaisse } from '../caisses';
import { createTestDb } from '../../test-utils/createTestDb';
import { getDatabaseInfo } from '../diagnostics';
import { MIGRATIONS } from '../migrations';
import { DEFAULT_RUBRIQUES } from '../seed/rubriques';
import { checkExportExcel } from '../../features/sauvegarde/selfCheck';
import type { OuvrirBaseVide } from '../backup';
import { checkCreditsRebuild, checkSauvegarde, runSelfTest } from '../selfTest';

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

describe('runSelfTest on a phone that has a global caisse', () => {
  it('still passes: its history is written past the rule that only the global caisse takes entrées (R28)', async () => {
    const db = await createMigratedTestDb();
    await createCaisse(db, { nom: 'Alimentation caisse', globale: true });

    expect((await runSelfTest(db)).filter((check) => !check.ok)).toEqual([]);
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

const ouvrirBaseVide: OuvrirBaseVide = async () => {
  const db = createTestDb();
  return { db, fermer: async () => db.close() };
};

describe('checkSauvegarde', () => {
  it('backs up the scratch database left by the other checks and restores it identically', async () => {
    const db = await createMigratedTestDb();
    await runSelfTest(db);

    expect(await checkSauvegarde(db, ouvrirBaseVide)).toEqual({ label: 'Sauvegarde puis restauration', ok: true });
    db.close();
  });

  it('reports a failure instead of throwing', async () => {
    const db = await createMigratedTestDb();
    await runSelfTest(db);
    let ouvertures = 0;
    const plein: OuvrirBaseVide = async () => {
      ouvertures += 1;
      if (ouvertures === 2) {
        throw new Error('mémoire pleine');
      }
      return ouvrirBaseVide();
    };

    expect(await checkSauvegarde(db, plein)).toMatchObject({ ok: false, detail: expect.stringContaining('mémoire pleine') });
    db.close();
  });
});

describe('checkExportExcel', () => {
  it("finds the app's soldes in the workbook of the first caisse", async () => {
    const db = await createMigratedTestDb();
    await runSelfTest(db);

    expect(await checkExportExcel(db)).toEqual({ label: "Export Excel d'une caisse", ok: true });
    db.close();
  });

  it('reports a database without a caisse instead of throwing', async () => {
    const db = await createMigratedTestDb();

    expect(await checkExportExcel(db)).toMatchObject({ ok: false });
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
