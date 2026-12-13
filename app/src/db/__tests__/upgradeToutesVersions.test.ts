import { createTestDb } from '../../test-utils/createTestDb';
import { createApprovisionnement, getApprovisionnement } from '../approvisionnement';
import { createCaisse, deleteCaisse, listCaisses } from '../caisses';
import { configureDatabase } from '../client';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';

// An update is installed over whatever version he has: a database left at any
// schema version must reach the latest without an error, keep every reference
// intact, and then work, the link between an achat and a caisse (R31) included.
describe('updating a database left at any older version', () => {
  it.each(MIGRATIONS.map((_, depuis) => depuis))('from schema v%i to the latest', async (depuis) => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, depuis));

    await migrate(db, MIGRATIONS);

    expect(await db.getFirstAsync('PRAGMA user_version', [])).toEqual({ user_version: MIGRATIONS.length });
    expect(await db.getAllAsync('PRAGMA foreign_key_check', [])).toEqual([]);

    const caisse = await createCaisse(db, { nom: 'Vignes' });
    const achat = await createApprovisionnement(db, {
      source: 'interne',
      date: '2026-11-01',
      produit: 'Engrais',
      valeurMillimes: 900_000,
      fournisseurNom: 'Agil',
      caisseId: caisse,
    });
    expect(await getApprovisionnement(db, achat)).toMatchObject({ caisseNom: 'Vignes', montantCreditMillimes: 900_000 });
    expect((await listCaisses(db)).map((c) => [c.nom, c.nbOperations, c.soldeMillimes])).toEqual([['Vignes', 0, 0]]);

    await deleteCaisse(db, caisse);
    expect(await getApprovisionnement(db, achat)).toMatchObject({ caisseId: null });
    db.close();
  });
});
