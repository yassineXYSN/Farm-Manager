import { createApprovisionnement } from './approvisionnement';
import {
  creerSauvegarde,
  lireJsonSauvegarde,
  remplacerDonnees,
  sauvegardeEnJson,
  verifierSauvegarde,
  type OuvrirBaseVide,
} from './backup';
import { createCaisse } from './caisses';
import { configureDatabase, initDatabase } from './client';
import { createStandaloneCredit, getCredit, listCredits, recordPaiement } from './credits';
import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import { setRappelSettings } from './parametres';
import { listRubriques } from './rubriques';
import { getCaisseStats, getTotauxCredits, getVentesStats } from './stats';
import { createTransaction, listTransactions } from './transactions';
import type { Db } from './types';
import { createSite, createVente, getSiteTotals } from './ventes';

export interface SelfTestCheck {
  label: string;
  ok: boolean;
  detail?: string;
}

const DT = 1000;

const same = (actual: unknown, expected: unknown) => JSON.stringify(actual) === JSON.stringify(expected);

const result = (label: string, actual: unknown, expected: unknown): SelfTestCheck =>
  same(actual, expected) ? { label, ok: true } : { label, ok: false, detail: `${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}` };

/**
 * Replays known scenarios through the real repositories and compares with the
 * expected numbers. Meant for a scratch database: on the phone it proves the
 * calculations hold on the device's own SQLite, not just in Jest.
 */
export async function runSelfTest(db: Db): Promise<SelfTestCheck[]> {
  const checks: SelfTestCheck[] = [];
  const check = async (label: string, run: () => Promise<[unknown, unknown]>) => {
    try {
      const [actual, expected] = await run();
      checks.push(result(label, actual, expected));
    } catch (error) {
      checks.push({ label, ok: false, detail: String(error) });
    }
  };

  const caisse = await createCaisse(db, { nom: 'Autotest céréales' });
  const rubriques = Object.fromEntries((await listRubriques(db)).map((r) => [r.nom, r.id]));

  await check('Solde des 5 premières lignes de « céréales »', async () => {
    const rows: [string, string, number][] = [
      ['2025-10-06', 'Divers', 950],
      ['2025-10-07', 'Location', 31_000],
      ['2025-10-07', 'Mazout', 2770],
      ['2025-10-09', 'Manœuvre', 50],
      ['2025-10-09', 'Réparation et entretien', 75],
    ];
    for (const [date, rubrique, dinars] of rows) {
      await createTransaction(db, caisse, { date, designation: rubrique, rubriqueId: rubriques[rubrique], depenseMillimes: dinars * DT });
    }
    const soldes = (await listTransactions(db, caisse)).map((t) => t.soldeMillimes / DT);
    return [soldes, [-950, -31_950, -34_720, -34_770, -34_845]];
  });

  await check('Une opération antidatée se range à sa date', async () => {
    await createTransaction(db, caisse, { date: '2025-10-01', designation: 'antidatée', entreeMillimes: 100_000 * DT });
    const [first, ...rest] = await listTransactions(db, caisse);
    return [[first.designation, rest[rest.length - 1].soldeMillimes / DT], ['antidatée', 65_155]];
  });

  await check('Montants enregistrés en entiers (millimes)', async () => {
    const row = await db.getFirstAsync<{ kind: string }>(
      'SELECT typeof(depense_millimes) AS kind FROM transactions WHERE caisse_id = ? LIMIT 1',
      [caisse],
    );
    return [row?.kind, 'integer'];
  });

  await check('Un montant non entier est refusé par la base', async () => {
    try {
      await db.runAsync(
        "INSERT INTO transactions (caisse_id, date, designation, depense_millimes, created_at) VALUES (?, '2025-10-10', 'x', 1.5, '')",
        [caisse],
      );
      return ['accepté', 'refusé'];
    } catch {
      return ['refusé', 'refusé'];
    }
  });

  await check('Total ventes, Total encaissé et reste à crédit', async () => {
    const site = await createSite(db, 'Autotest site');
    await createVente(db, site, { date: '2026-08-13', montantMillimes: 1500 * DT });
    await createVente(db, site, { date: '2026-08-22', montantMillimes: 1700 * DT, montantCreditMillimes: 1700 * DT, clientNom: 'Autotest client' });
    const [credit] = await listCredits(db, { type: 'client' });
    await recordPaiement(db, credit.id, { date: '2026-08-27', montantMillimes: 700 * DT });
    const totals = await getSiteTotals(db, site);
    return [
      [totals.totalVentesMillimes, totals.totalEncaisseMillimes, totals.resteACreditMillimes].map((m) => m / DT),
      [3200, 2200, 1000],
    ];
  });

  await check('Crédit fournisseur partiel puis remboursé', async () => {
    await createApprovisionnement(db, {
      source: 'externe',
      date: '2026-09-10',
      produit: 'Mazout',
      valeurMillimes: 1_200_500,
      montantCreditMillimes: 700_000,
      fournisseurNom: 'Autotest fournisseur',
    });
    const [credit] = await listCredits(db, { type: 'fournisseur' });
    await recordPaiement(db, credit.id, { date: '2026-09-20', montantMillimes: 700_000 });
    const [after] = await listCredits(db, { type: 'fournisseur', includeSoldes: true });
    return [[credit.statut, after.statut, after.resteMillimes], ['ouvert', 'solde', 0]];
  });

  await check('Crédit hors vente payé en deux fois', async () => {
    const id = await createStandaloneCredit(db, {
      type: 'client',
      nom: 'Autotest personne',
      montantMillimes: 1000 * DT,
      motif: 'avance',
      date: '2026-09-01',
    });
    await recordPaiement(db, id, { date: '2026-09-10', montantMillimes: 400 * DT });
    const partiel = (await getCredit(db, id))?.credit;
    await recordPaiement(db, id, { date: '2026-09-20', montantMillimes: 600 * DT });
    const solde = (await getCredit(db, id))?.credit;
    return [
      [partiel?.statut, solde?.statut, solde?.resteMillimes, solde?.sourceType],
      ['partiel', 'solde', 0, null],
    ];
  });

  // After the scenarios above: the caisse's six lines, the partly repaid sale
  // credit still open, the supplier and standalone credits settled.
  await check("Statistiques d'une caisse et des crédits", async () => {
    const stats = await getCaisseStats(db, caisse);
    const ventes = await getVentesStats(db);
    const credits = await getTotauxCredits(db, '2026-09-28');
    return [
      [
        stats?.rubriques.lignes.map((ligne) => [ligne.nom, ligne.totalMillimes / DT]),
        stats?.mois.map((m) => [m.mois, m.entreesMillimes / DT, m.depensesMillimes / DT]),
        [ventes.total.totalVentesMillimes, ventes.total.totalEncaisseMillimes, ventes.total.resteACreditMillimes].map((m) => m / DT),
        [credits.creancesMillimes / DT, credits.nbCreances, credits.dettesMillimes, credits.nbDettes],
      ],
      [
        [
          ['Location', 31_000],
          ['Mazout', 2770],
          ['Divers', 950],
          ['Réparation et entretien', 75],
          ['Manœuvre', 50],
        ],
        [['2025-10', 100_000, 34_845]],
        [3200, 2200, 1000],
        [1000, 1, 0, 0],
      ],
    ];
  });

  return checks;
}

/**
 * Replays migration 4 (the credits rebuild, decision R2) on a fresh database
 * holding a credit with a repayment — the case that fails with foreign keys
 * on — so the phone proves it with its own SQLite, whatever its own data.
 */
export async function checkCreditsRebuild(db: Db): Promise<SelfTestCheck> {
  const label = 'Migration des crédits avec paiements';
  try {
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 3));
    // Version 3's SQL: a credit sale of 1 700 DT with 700 DT repaid.
    await db.execAsync(`
      INSERT INTO sites_vente (id, nom, created_at) VALUES (1, 'Autotest site', '2026-09-27');
      INSERT INTO clients (id, nom, created_at) VALUES (1, 'Autotest client', '2026-09-27');
      INSERT INTO ventes (id, site_id, date, montant_millimes, client_id, montant_credit_millimes, created_at)
        VALUES (1, 1, '2026-08-22', 1700000, 1, 1700000, '2026-09-27');
      INSERT INTO credits (id, type, contrepartie_nom, client_id, source_type, source_id,
                           montant_total_millimes, montant_paye_millimes, date_creation, statut, created_at)
        VALUES (1, 'client', 'Autotest client', 1, 'vente', 1, 1700000, 700000, '2026-08-22', 'partiel', '2026-09-27');
      INSERT INTO paiements_credit (id, credit_id, date, montant_millimes, created_at)
        VALUES (1, 1, '2026-08-27', 700000, '2026-09-27');
    `);
    await migrate(db, MIGRATIONS);
    const credit = await getCredit(db, 1);
    const broken = await db.getAllAsync('PRAGMA foreign_key_check', []);
    return result(
      label,
      [credit?.credit.montantPayeMillimes, credit?.credit.statut, credit?.paiements.length, broken.length],
      [700 * DT, 'partiel', 1, 0],
    );
  } catch (error) {
    return { label, ok: false, detail: String(error) };
  }
}

/** Every table a backup carries, and the id counters, as plain rows. */
async function instantane(db: Db) {
  const tables = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'diagnostic_ping' ORDER BY name",
    [],
  );
  const contenu: Record<string, unknown[]> = {};
  for (const { name } of tables) {
    contenu[name] = await db.getAllAsync(`SELECT * FROM "${name}" ORDER BY rowid`, []);
  }
  contenu.sqlite_sequence = await db.getAllAsync(
    "SELECT name, seq FROM sqlite_sequence WHERE name != 'diagnostic_ping' ORDER BY name",
    [],
  );
  return contenu;
}

/**
 * Phase 8's safety net on the phone's own SQLite: the scratch database left
 * by the other checks (a caisse, sales, credits and payments, purchases, the
 * reminder settings) exported to backup text, checked, and restored into a
 * freshly installed database; every table and counter must come back equal.
 */
export async function checkSauvegarde(source: Db, ouvrirBaseVide: OuvrirBaseVide): Promise<SelfTestCheck> {
  const label = 'Sauvegarde puis restauration';
  try {
    await setRappelSettings(source, { joursAvant: 5, heure: 7, minute: 30 });
    const texte = sauvegardeEnJson(
      await creerSauvegarde(source, { versionApplication: 'autotest', plateforme: 'autotest', maintenant: new Date() }),
    );
    const verifiee = await verifierSauvegarde(lireJsonSauvegarde(texte), ouvrirBaseVide);
    const cible = await ouvrirBaseVide();
    try {
      await initDatabase(cible.db);
      await remplacerDonnees(cible.db, verifiee);
      const [avant, apres] = [await instantane(source), await instantane(cible.db)];
      const differente = Object.keys({ ...avant, ...apres }).find((table) => !same(avant[table], apres[table]));
      return differente
        ? { label, ok: false, detail: `la table ${differente} diffère après restauration` }
        : { label, ok: true };
    } finally {
      await cible.fermer();
    }
  } catch (error) {
    return { label, ok: false, detail: String(error) };
  }
}
