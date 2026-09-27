import { createApprovisionnement } from './approvisionnement';
import { createCaisse } from './caisses';
import { listCredits, recordPaiement } from './credits';
import { listRubriques } from './rubriques';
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
      checks.push(same(actual, expected) ? { label, ok: true } : { label, ok: false, detail: `${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}` });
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

  return checks;
}
