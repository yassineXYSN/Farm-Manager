import { createTestDb } from '../../test-utils/createTestDb';
import { configureDatabase } from '../client';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';

const now = '2026-09-29T10:00:00.000Z';

describe('migration 6 keeps what is on the phone', () => {
  it('upgrading a version 5 database changes no row and adds two empty columns', async () => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 5));
    await db.execAsync(`
      INSERT INTO caisses (id, nom, created_at) VALUES (1, 'Vigne', '${now}');
      INSERT INTO transactions (id, caisse_id, date, designation, depense_millimes, created_at)
        VALUES (1, 1, '2026-09-01', 'mazout', 400000, '${now}'), (2, 1, '2026-09-02', 'alimentation', 0, '${now}');
      INSERT INTO fournisseurs (id, nom, created_at) VALUES (1, 'Agil', '${now}');
      INSERT INTO approvisionnements (id, source, date, produit, valeur_millimes, fournisseur_id, montant_credit_millimes, created_at)
        VALUES (1, 'interne', '2026-09-03', 'Engrais', 900000, 1, 300000, '${now}');
    `);
    const avant = {
      t: await db.getAllAsync('SELECT * FROM transactions ORDER BY id', []),
      a: await db.getAllAsync('SELECT * FROM approvisionnements ORDER BY id', []),
      rubriques: await db.getAllAsync('SELECT * FROM rubriques ORDER BY id', []),
    };

    await migrate(db, MIGRATIONS);

    const apres = {
      t: await db.getAllAsync<Record<string, unknown>>('SELECT * FROM transactions ORDER BY id', []),
      a: await db.getAllAsync<Record<string, unknown>>('SELECT * FROM approvisionnements ORDER BY id', []),
      rubriques: await db.getAllAsync('SELECT * FROM rubriques ORDER BY id', []),
    };
    const sans = (rows: Record<string, unknown>[], colonne: string) =>
      rows.map(({ [colonne]: valeur, ...reste }) => {
        expect(valeur).toBeNull();
        return reste;
      });
    // Migration 8's column (payments to employees) is not part of this migration: it starts empty too.
    const sansPaiement = apres.t.map(({ versement_id: _vide, ...reste }) => reste);
    expect(sans(sansPaiement, 'approvisionnement_id')).toEqual(avant.t);
    expect(sans(apres.a, 'caisse_id')).toEqual(avant.a);
    expect(apres.rubriques).toEqual(avant.rubriques);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(MIGRATIONS.length);
    expect(await db.getAllAsync('PRAGMA foreign_key_check', [])).toEqual([]);
    db.close();
  });
});
