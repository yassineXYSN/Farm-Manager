import { createTestDb } from '../../test-utils/createTestDb';
import { deleteApprovisionnement, listApprovisionnements } from '../approvisionnement';
import {
  creerSauvegarde,
  lireJsonSauvegarde,
  remplacerDonnees,
  sauvegardeEnJson,
  verifierSauvegarde,
  type OuvrirBaseVide,
} from '../backup';
import { configureDatabase } from '../client';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';
import { listTransactions, updateTransaction } from '../transactions';
import type { Db } from '../types';

// Migration 10 (R27) cuts the link between achats and caisses with two UPDATEs:
// the dépenses stay in their caisse as ordinary ones, the achats keep their
// credit / comptant status. Nothing else may change.
const now = '2026-10-29T10:00:00.000Z';

/** A phone still on schema v9: one achat part-paid from Vigne, one paid cash from Céréales, one hors société. */
async function baseV9() {
  const db = createTestDb();
  await configureDatabase(db);
  await migrate(db, MIGRATIONS.slice(0, 9));
  await db.execAsync(`
    INSERT INTO caisses (id, nom, created_at) VALUES (1, 'Vigne', '${now}'), (2, 'Céréales', '${now}');
    INSERT INTO fournisseurs (id, nom, created_at) VALUES (1, 'Agil', '${now}');
    INSERT INTO approvisionnements (id, source, date, produit, valeur_millimes, fournisseur_id, montant_credit_millimes, caisse_id, created_at)
      VALUES (1, 'interne', '2026-10-03', 'Engrais', 900000, 1, 300000, 1, '${now}'),
             (2, 'interne', '2026-10-04', 'Semences', 500000, NULL, 0, 2, '${now}'),
             (3, 'externe', '2026-10-05', 'Mazout', 100000, 1, 100000, NULL, '${now}');
    INSERT INTO credits (id, type, contrepartie_nom, fournisseur_id, source_type, source_id,
                         montant_total_millimes, montant_paye_millimes, date_creation, statut, created_at)
      VALUES (1, 'fournisseur', 'Agil', 1, 'approvisionnement', 1, 300000, 100000, '2026-10-03', 'partiel', '${now}'),
             (2, 'fournisseur', 'Agil', 1, 'approvisionnement', 3, 100000, 0, '2026-10-05', 'ouvert', '${now}');
    INSERT INTO paiements_credit (id, credit_id, date, montant_millimes, created_at) VALUES (1, 1, '2026-10-10', 100000, '${now}');
    INSERT INTO transactions (id, caisse_id, date, designation, depense_millimes, entree_millimes, approvisionnement_id, created_at)
      VALUES (1, 1, '2026-10-01', 'mazout', 400000, 0, NULL, '${now}'),
             (2, 1, '2026-10-02', 'Alimentation', 0, 2000000, NULL, '${now}'),
             (3, 1, '2026-10-03', 'Engrais', 900000, 0, 1, '${now}'),
             (4, 2, '2026-10-04', 'Semences', 500000, 0, 2, '${now}');
  `);
  return db;
}

const TABLES = ['caisses', 'rubriques', 'transactions', 'fournisseurs', 'approvisionnements', 'credits', 'paiements_credit', 'parametres'];

const lire = async (db: Db) => {
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const table of TABLES) {
    tables[table] = await db.getAllAsync(`SELECT * FROM ${table} ORDER BY rowid`, []);
  }
  return tables;
};

/** The same rows with the two links cut: the only difference migration 10 may make. */
const detaches = (tables: Record<string, Record<string, unknown>[]>) => ({
  ...tables,
  // Migration 11 adds `groupe_id`, null here: no global caisse in this base.
  caisses: tables.caisses.map((c) => ({ ...c, groupe_id: null })),
  transactions: tables.transactions.map((t) => ({ ...t, approvisionnement_id: null })),
  approvisionnements: tables.approvisionnements.map((a) => ({ ...a, caisse_id: null })),
});

// Plain SQL: this also reads the database before migration 11, which `listCaisses` needs.
const soldes = async (db: Db) =>
  (
    await db.getAllAsync<{ nom: string; d: number; e: number }>(
      'SELECT c.nom, ifnull(SUM(t.depense_millimes), 0) AS d, ifnull(SUM(t.entree_millimes), 0) AS e FROM caisses c LEFT JOIN transactions t ON t.caisse_id = c.id GROUP BY c.id ORDER BY c.id',
      [],
    )
  ).map((c) => [c.nom, c.d, c.e, c.e - c.d]);

describe('migration 10 detaches the achats from the caisses', () => {
  it('upgrading a version 9 database only empties the two links: dépenses, soldes and credits stay as they were', async () => {
    const db = await baseV9();
    const avant = await lire(db);
    const soldesAvant = await soldes(db);
    expect(avant.transactions.filter((t) => t.approvisionnement_id !== null)).toHaveLength(2);

    await migrate(db, MIGRATIONS);

    expect(await lire(db)).toEqual(detaches(avant));
    expect(await soldes(db)).toEqual(soldesAvant);
    expect(soldesAvant).toEqual([
      ['Vigne', 1_300_000, 2_000_000, 700_000],
      ['Céréales', 500_000, 0, -500_000],
    ]);
    // Vigne: the Engrais dépense is the same line, same amount, same running solde.
    expect((await listTransactions(db, 1)).map((t) => [t.designation, t.depenseMillimes, t.soldeMillimes, t.approvisionnementId])).toEqual([
      ['mazout', 400_000, -400_000, null],
      ['Alimentation', 0, 1_600_000, null],
      ['Engrais', 900_000, 700_000, null],
    ]);
    // The cash achat stays comptant (no debt invented), the part-paid one keeps its 300 DT credit.
    expect((await listApprovisionnements(db, 'interne')).map((a) => [a.produit, a.montantCreditMillimes, a.creditId])).toEqual([
      ['Engrais', 300_000, 1],
      ['Semences', 0, null],
    ]);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(MIGRATIONS.length);
    expect(await db.getAllAsync('PRAGMA foreign_key_check', [])).toEqual([]);
    db.close();
  });

  it('afterwards the old dépense is an ordinary one: editable, and kept when the achat is deleted', async () => {
    const db = await baseV9();
    await migrate(db, MIGRATIONS);

    await updateTransaction(db, 3, { date: '2026-10-03', designation: 'Engrais NPK', depenseMillimes: 950_000 });
    await deleteApprovisionnement(db, 1);

    expect((await listTransactions(db, 1)).map((t) => [t.designation, t.depenseMillimes])).toEqual([
      ['mazout', 400_000],
      ['Alimentation', 0],
      ['Engrais NPK', 950_000],
    ]);
    expect(await listApprovisionnements(db, 'interne')).toHaveLength(1);
    db.close();
  });

  it('a backup made at version 9 restores and is upgraded by migration 10 on the way in', async () => {
    const source = await baseV9();
    const avant = await lire(source);
    const sauvegarde = lireJsonSauvegarde(
      sauvegardeEnJson(
        await creerSauvegarde(source, { versionApplication: '1.2.0', plateforme: 'android', maintenant: new Date('2026-10-29T15:00:00.000Z') }),
      ),
    );
    expect(sauvegarde.versionSchema).toBe(9);

    const ouvrirBaseVide: OuvrirBaseVide = async () => {
      const db = createTestDb();
      return { db, fermer: async () => db.close() };
    };
    const verifiee = await verifierSauvegarde(sauvegarde, ouvrirBaseVide);
    expect(verifiee.infos.versionSchema).toBe(9);
    expect(verifiee.tables.transactions.every((t) => t.approvisionnement_id === null)).toBe(true);
    expect(verifiee.tables.approvisionnements.every((a) => a.caisse_id === null)).toBe(true);

    const cible = createTestDb();
    await configureDatabase(cible);
    await migrate(cible, MIGRATIONS);
    await remplacerDonnees(cible, verifiee);

    expect(await lire(cible)).toEqual(detaches(avant));
    expect(await cible.getFirstAsync('PRAGMA user_version', [])).toEqual({ user_version: MIGRATIONS.length });
    source.close();
    cible.close();
  });
});
