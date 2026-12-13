import { createTestDb } from '../../test-utils/createTestDb';
import { configureDatabase } from '../client';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';

// Migrations 7 and 8 only add tables and columns (R22): upgrading the database
// he already has must change no row of it.
const now = '2026-10-16T10:00:00.000Z';

describe('migrations 7 and 8 keep what is on the phone', () => {
  it('upgrading a version 6 database changes no row and adds six empty tables', async () => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 6));
    await db.execAsync(`
      INSERT INTO caisses (id, nom, created_at) VALUES (1, 'Vigne', '${now}');
      INSERT INTO transactions (id, caisse_id, date, designation, depense_millimes, created_at)
        VALUES (1, 1, '2026-10-01', 'mazout', 400000, '${now}');
      INSERT INTO fournisseurs (id, nom, created_at) VALUES (1, 'Agil', '${now}');
      INSERT INTO approvisionnements (id, source, date, produit, valeur_millimes, fournisseur_id, created_at)
        VALUES (1, 'interne', '2026-10-03', 'Engrais', 900000, 1, '${now}');
    `);
    const lire = async () => ({
      // Migration 9's two flags are not his data either: they start at 0.
      caisses: (await db.getAllAsync<Record<string, unknown>>('SELECT * FROM caisses ORDER BY id', [])).map(
        ({ globale: _g, a_part: _p, groupe_id: _q, ...reste }) => reste,
      ),
      // Migration 8's column is not one of his data: it starts empty (tested below).
      transactions: (await db.getAllAsync<Record<string, unknown>>('SELECT * FROM transactions ORDER BY id', [])).map(
        ({ versement_id: _vide, ...reste }) => reste,
      ),
      approvisionnements: await db.getAllAsync('SELECT * FROM approvisionnements ORDER BY id', []),
      rubriques: await db.getAllAsync('SELECT * FROM rubriques ORDER BY id', []),
    });
    const avant = await lire();

    await migrate(db, MIGRATIONS);

    expect(await lire()).toEqual(avant);
    for (const table of ['produits', 'sites_stock', 'mouvements_stock', 'employes', 'pointages', 'versements_employe']) {
      expect(await db.getAllAsync(`SELECT * FROM ${table}`, [])).toEqual([]);
    }
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(MIGRATIONS.length);
    expect(await db.getAllAsync('PRAGMA foreign_key_check', [])).toEqual([]);
    db.close();
  });

  it('migration 8 only adds two empty columns to a version 7 database', async () => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 7));
    await db.execAsync(`
      INSERT INTO caisses (id, nom, created_at) VALUES (1, 'Vigne', '${now}');
      INSERT INTO transactions (id, caisse_id, date, designation, depense_millimes, created_at)
        VALUES (1, 1, '2026-10-01', 'mazout', 400000, '${now}');
      INSERT INTO employes (id, nom, salaire_jour_millimes, created_at) VALUES (1, 'Ali', 35000, '${now}');
      INSERT INTO versements_employe (id, employe_id, date, type, montant_millimes, created_at)
        VALUES (1, 1, '2026-10-10', 'salaire', 70000, '${now}');
    `);
    const avant = {
      t: await db.getAllAsync('SELECT * FROM transactions', []),
      v: await db.getAllAsync('SELECT * FROM versements_employe', []),
    };

    await migrate(db, MIGRATIONS);

    const sans = (rows: Record<string, unknown>[], colonne: string) =>
      rows.map(({ [colonne]: valeur, ...reste }) => {
        expect(valeur).toBeNull();
        return reste;
      });
    expect(sans(await db.getAllAsync('SELECT * FROM transactions', []), 'versement_id')).toEqual(avant.t);
    expect(sans(await db.getAllAsync('SELECT * FROM versements_employe', []), 'caisse_id')).toEqual(avant.v);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(MIGRATIONS.length);
    expect(await db.getAllAsync('PRAGMA foreign_key_check', [])).toEqual([]);
    db.close();
  });
});
