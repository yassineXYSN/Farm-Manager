import { createTestDb } from '../../test-utils/createTestDb';
import { recordPaiement } from '../credits';
import { configureDatabase } from '../client';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';

describe('migration 3: clients left without any sale', () => {
  it('removes the clients no sale or credit refers to, and only those', async () => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 2));
    const now = '2026-09-27T00:00:00.000Z';
    await db.runAsync("INSERT INTO sites_vente (nom, created_at) VALUES ('Test site', ?)", [now]);
    await db.runAsync("INSERT INTO clients (id, nom, created_at) VALUES (1, 'Test Karim', ?), (2, 'Karim', ?)", [now, now]);
    await db.runAsync(
      "INSERT INTO ventes (site_id, date, montant_millimes, client_id, created_at) VALUES (1, '2026-09-27', 1000, 2, ?)",
      [now],
    );

    await migrate(db, MIGRATIONS.slice(0, 3));

    expect(await db.getAllAsync('SELECT id, nom FROM clients', [])).toEqual([{ id: 2, nom: 'Karim' }]);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(3);
    db.close();
  });
});

describe('migration 4: credits that stand alone (decision R2)', () => {
  const now = '2026-09-27T00:00:00.000Z';
  const rows = (db: ReturnType<typeof createTestDb>, sql: string) => db.getAllAsync<Record<string, unknown>>(sql, []);
  const seq = async (db: ReturnType<typeof createTestDb>) =>
    (await db.getFirstAsync<{ seq: number }>("SELECT seq FROM sqlite_sequence WHERE name = 'credits'", []))?.seq;

  /**
   * A database as the phone has it before Phase 5 (version 3), written in
   * that version's SQL: a sale credit with two repayments, a purchase
   * credit paid off, and a credit deleted since (its id must not come back).
   */
  async function version3WithRepaidCredits() {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 3));
    await db.execAsync(`
      INSERT INTO sites_vente (id, nom, created_at) VALUES (1, 'Mehrine', '${now}');
      INSERT INTO clients (id, nom, created_at) VALUES (1, 'Karim', '${now}');
      INSERT INTO fournisseurs (id, nom, created_at) VALUES (1, 'Station Agil', '${now}');
      INSERT INTO ventes (id, site_id, date, montant_millimes, client_id, montant_credit_millimes, created_at)
        VALUES (1, 1, '2026-08-22', 1700000, 1, 1700000, '${now}'),
               (2, 1, '2026-08-23', 500000, 1, 500000, '${now}');
      INSERT INTO approvisionnements (id, source, date, produit, valeur_millimes, fournisseur_id, montant_credit_millimes, created_at)
        VALUES (1, 'externe', '2026-09-10', 'Mazout', 1200000, 1, 700000, '${now}');
      INSERT INTO credits (id, type, contrepartie_nom, client_id, fournisseur_id, source_type, source_id,
                           montant_total_millimes, montant_paye_millimes, date_creation, date_echeance, statut, created_at)
        VALUES (1, 'client', 'Karim', 1, NULL, 'vente', 1, 1700000, 1000000, '2026-08-22', '2026-09-30', 'partiel', '${now}'),
               (2, 'fournisseur', 'Station Agil', NULL, 1, 'approvisionnement', 1, 700000, 700000, '2026-09-10', NULL, 'solde', '${now}'),
               (3, 'client', 'Karim', 1, NULL, 'vente', 2, 500000, 0, '2026-08-23', NULL, 'ouvert', '${now}');
      INSERT INTO paiements_credit (id, credit_id, date, montant_millimes, note, created_at)
        VALUES (1, 1, '2026-08-27', 600000, NULL, '${now}'),
               (2, 1, '2026-09-02', 400000, 'espèces', '${now}'),
               (3, 2, '2026-09-20', 700000, NULL, '${now}');
      DELETE FROM credits WHERE id = 3;
      DELETE FROM ventes WHERE id = 2;
    `);
    return db;
  }

  it('keeps every credit, repayment and the id counter, and turns foreign keys back on', async () => {
    const db = await version3WithRepaidCredits();
    const credits = await rows(db, 'SELECT * FROM credits ORDER BY id');
    const paiements = await rows(db, 'SELECT * FROM paiements_credit ORDER BY id');

    await migrate(db, MIGRATIONS.slice(0, 4));

    expect(await rows(db, 'SELECT * FROM credits ORDER BY id')).toEqual(credits.map((c) => ({ ...c, motif: null })));
    expect(await rows(db, 'SELECT * FROM paiements_credit ORDER BY id')).toEqual(paiements);
    expect(await seq(db)).toBe(3);
    expect(await rows(db, 'PRAGMA foreign_key_check')).toEqual([]);
    expect((await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []))?.foreign_keys).toBe(1);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(4);
    expect(await rows(db, "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'credits' AND sql IS NOT NULL"))
      .toEqual([{ name: 'credits_statut_echeance' }]);
    db.close();
  });

  it('cannot be done with foreign keys on once repayments exist (the R2 probe)', async () => {
    const db = await version3WithRepaidCredits();
    const withForeignKeys = [...MIGRATIONS.slice(0, 3), { ...MIGRATIONS[3], foreignKeysOff: false }];

    await expect(migrate(db, withForeignKeys)).rejects.toThrow(/FOREIGN KEY constraint failed/);

    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(3);
    db.close();
  });

  it('accepts a credit tied to nothing, with its motif, and still guards linked ones', async () => {
    const db = await version3WithRepaidCredits();
    await migrate(db, MIGRATIONS.slice(0, 4));
    const insert = (type: string, sourceType: string | null, sourceId: number | null) =>
      db.runAsync(
        `INSERT INTO credits (type, contrepartie_nom, client_id, source_type, source_id, motif,
                              montant_total_millimes, date_creation, statut, created_at)
         VALUES (?, 'Karim', 1, ?, ?, 'avance', 1000, '2026-09-27', 'ouvert', ?)`,
        [type, sourceType, sourceId, now],
      );

    const standalone = await insert('client', null, null);

    expect(standalone.lastInsertRowId).toBe(4);
    await expect(insert('client', 'vente', null)).rejects.toThrow(/CHECK/);
    await expect(insert('client', null, 7)).rejects.toThrow(/CHECK/);
    await expect(insert('client', 'approvisionnement', 7)).rejects.toThrow(/CHECK/);
    await expect(insert('client', 'vente', 1)).rejects.toThrow(/UNIQUE/);
    db.close();
  });

  it('lets repayments go on being recorded on a credit that was rebuilt', async () => {
    const db = await version3WithRepaidCredits();
    await migrate(db, MIGRATIONS.slice(0, 4));

    await recordPaiement(db, 1, { date: '2026-09-27', montantMillimes: 700000 });

    expect(await rows(db, 'SELECT montant_paye_millimes, statut FROM credits WHERE id = 1')).toEqual([
      { montant_paye_millimes: 1700000, statut: 'solde' },
    ]);
    db.close();
  });
});
