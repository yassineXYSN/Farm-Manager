import { createApprovisionnement, insertApprovisionnement } from '../db/approvisionnement';
import { createCaisse } from '../db/caisses';
import { createStandaloneCredit, listCredits, recordPaiement } from '../db/credits';
import { listRubriques } from '../db/rubriques';
import { createTransaction } from '../db/transactions';
import type { Db } from '../db/types';
import { createSite, createVente } from '../db/ventes';

const DT = 1000;

/** The day the statistics are read: Karim's sale credit (due 01/09) and standalone one (20/09) are overdue, as is Coop's. */
export const AUJOURDHUI = '2026-09-28';

/**
 * A small farm whose every statistic is worked out by hand below, so the
 * tests compare with numbers written out, not with a second computation.
 *
 * Caisse « Céréales » (dépenses 36 500, entrées 40 000, solde 3 500):
 *   Location 31 000 (1) · Mazout 4 000 (2) · Divers 950 · sans rubrique 500 · Manœuvre 50;
 *   months 2025-10 dépenses 34 770 · 2025-11 nothing · 2025-12 dépenses 1 230 · 2026-01 entrées 40 000, dépenses 500.
 * Caisse « Vignes »: one Mazout dépense of 999 (must never leak into Céréales). Solde −999.
 * Caisse « Vide »: nothing. Total caisses = 3 500 − 999 = 2 501.
 *
 * Site « Mehrine »: 1 500 cash (13/08); 1 700 all on credit to Karim, due 01/09, 700 repaid (22/08);
 *   4 110 with 1 100 on credit to Chedly, due 17/10 (05/09).
 *   Total ventes 7 310, encaissé 1 500 + 3 010 + 700 = 5 210, reste 1 000 + 1 100 = 2 100.
 * Site « Borj Touta »: 3 000 all on credit to Karim, no due date (10/09). Ventes 3 000, encaissé 0, reste 3 000.
 * Site « L0 »: nothing. All sites: ventes 10 310, encaissé 5 210, reste 5 100.
 * Standalone "on nous doit": « karim » 500 (avance, due 20/09) — the same client as Karim; Anis 2 000, paid (settled).
 *   Debtors: Karim 1 000 + 3 000 + 500 = 4 500 (3 credits, overdue), Chedly 1 100 (1). Créances 5 600, 4 credits, 2 overdue.
 *
 * Achats de notre société: Semences 2 000 cash from Coop (01/09); « semences » 1 000 all on credit from Coop, due 20/09 (15/09).
 * Hors société: Mazout 1 200,500 from Station Agil, 700 on credit, 200 repaid (10/08); Engrais 3 500 cash, no supplier (12/09).
 *   Interne 3 000 (reste 1 000, 2 achats), externe 4 700,500 (reste 500, 2 achats), total 7 700,500 (reste 1 500).
 *   Fournisseurs: sans fournisseur 3 500, Coop 3 000, Station Agil 1 200,500. Produits: Engrais 3 500, « semences » 3 000, Mazout 1 200,500.
 *   Months: 2026-08 1 200,500 · 2026-09 6 500.
 * Standalone "nous devons": Station Agil 300 (pièces, no due date).
 *   Payables: Coop 1 000 (overdue), Station Agil 500 + 300 = 800 (2 credits). Dettes 1 800, 3 credits, 1 overdue.
 */
export async function remplirFerme(db: Db) {
  const rubriques = Object.fromEntries((await listRubriques(db)).map((r) => [r.nom, r.id]));
  const depense = (caisseId: number, date: string, dinars: number, rubrique: string | null) =>
    createTransaction(db, caisseId, {
      date,
      designation: rubrique ?? 'sans rubrique',
      rubriqueId: rubrique ? rubriques[rubrique] : null,
      depenseMillimes: dinars * DT,
    });

  const cereales = await createCaisse(db, { nom: 'Céréales' });
  await depense(cereales, '2025-10-06', 950, 'Divers');
  await depense(cereales, '2025-10-07', 31_000, 'Location');
  await depense(cereales, '2025-10-07', 2_770, 'Mazout');
  await depense(cereales, '2025-10-09', 50, 'Manœuvre');
  await depense(cereales, '2025-12-02', 1_230, 'Mazout');
  await depense(cereales, '2026-01-15', 500, null);
  await createTransaction(db, cereales, {
    date: '2026-01-20',
    designation: 'Alimentation',
    rubriqueId: rubriques['Alimentation caisse'],
    entreeMillimes: 40_000 * DT,
  });
  const vignes = await createCaisse(db, { nom: 'Vignes' });
  await depense(vignes, '2025-10-06', 999, 'Mazout');
  const vide = await createCaisse(db, { nom: 'Vide' });

  const mehrine = await createSite(db, 'Mehrine');
  const borjTouta = await createSite(db, 'Borj Touta');
  const l0 = await createSite(db, 'L0');
  await createVente(db, mehrine, { date: '2026-08-13', montantMillimes: 1_500 * DT });
  await createVente(db, mehrine, {
    date: '2026-08-22',
    montantMillimes: 1_700 * DT,
    montantCreditMillimes: 1_700 * DT,
    clientNom: 'Karim',
    dateEcheance: '2026-09-01',
  });
  const [karimMehrine] = await listCredits(db, { type: 'client' });
  await recordPaiement(db, karimMehrine.id, { date: '2026-08-27', montantMillimes: 700 * DT });
  await createVente(db, mehrine, {
    date: '2026-09-05',
    montantMillimes: 4_110 * DT,
    montantCreditMillimes: 1_100 * DT,
    clientNom: 'Chedly',
    dateEcheance: '2026-10-17',
  });
  await createVente(db, borjTouta, {
    date: '2026-09-10',
    montantMillimes: 3_000 * DT,
    montantCreditMillimes: 3_000 * DT,
    clientNom: 'Karim',
  });
  await createStandaloneCredit(db, {
    type: 'client',
    nom: 'karim',
    montantMillimes: 500 * DT,
    motif: 'avance',
    date: '2026-09-02',
    dateEcheance: '2026-09-20',
  });
  const anis = await createStandaloneCredit(db, {
    type: 'client',
    nom: 'Anis',
    montantMillimes: 2_000 * DT,
    motif: 'avance',
    date: '2026-09-03',
  });
  await recordPaiement(db, anis, { date: '2026-09-04', montantMillimes: 2_000 * DT });

  // Since R27 an achat is entirely à crédit; the ones already paid (cash or part) are history, written with their credit.
  await insertApprovisionnement(
    db,
    { source: 'interne', date: '2026-09-01', produit: 'Semences', valeurMillimes: 2_000 * DT, fournisseurNom: 'Coop' },
    0,
  );
  await createApprovisionnement(db, {
    source: 'interne',
    date: '2026-09-15',
    produit: 'semences',
    valeurMillimes: 1_000 * DT,
    fournisseurNom: 'Coop',
    dateEcheance: '2026-09-20',
  });
  await insertApprovisionnement(
    db,
    { source: 'externe', date: '2026-08-10', produit: 'Mazout', valeurMillimes: 1_200_500, fournisseurNom: 'Station Agil' },
    700 * DT,
  );
  const agil = (await listCredits(db, { type: 'fournisseur' })).find((c) => c.contrepartieNom === 'Station Agil');
  await recordPaiement(db, agil!.id, { date: '2026-08-20', montantMillimes: 200 * DT });
  await insertApprovisionnement(db, { source: 'externe', date: '2026-09-12', produit: 'Engrais', valeurMillimes: 3_500 * DT }, 0);
  await createStandaloneCredit(db, {
    type: 'fournisseur',
    nom: 'Station Agil',
    montantMillimes: 300 * DT,
    motif: 'pièces',
    date: '2026-09-18',
  });

  return { cereales, vignes, vide, mehrine, borjTouta, l0 };
}
