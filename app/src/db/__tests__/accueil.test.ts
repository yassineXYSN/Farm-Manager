import { createTestDb } from '../../test-utils/createTestDb';
import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { getAccueilData, moisAvant, type AccueilData } from '../accueil';
import { createApprovisionnement } from '../approvisionnement';
import { createCaisse } from '../caisses';
import { createStandaloneCredit, listCredits, recordPaiement } from '../credits';
import { createEmploye, createVersement, setPointage } from '../employes';
import { createMouvement, createProduit, trouverOuCreerSite } from '../stock';
import { createTransaction } from '../transactions';
import { createSite, createVente } from '../ventes';

const DT = 1000;
const AUJOURDHUI = '2026-10-15';

/**
 * A farm worked out by hand, seen on 15/10/2026:
 *
 * Caisses: « Caisse » (globale) entrée 10 000 (01/10), dépense 200 (20/09) → solde 9 800.
 *   « Céréales » dépenses 1 000 (03/10), 500 (14/10), 300 (05/09), 50 (30/08) → solde −1 850.
 *   « SGR » (à part) dépense 100 (10/10) → −100. Total caisses 9 800 − 1 850 − 100 = 7 850.
 *   Dépenses d'octobre 1 000 + 500 + 100 = 1 600; de septembre 200 + 300 = 500.
 * Ventes: « Mehrine » 3 000 cash (12/10), 1 200 all on credit to Chedly due 20/10 (13/10).
 *   Total 4 200, encaissé 3 000, 1 site.
 * Crédits: Karim 500 avance due 01/10, 100 repaid (15/10) → 400, 14 days late. Anis 2 000 repaid: settled.
 *   Achat Engrais 1 000 from Coop (11/10, due 12/10): always à crédit → we owe 1 000, 3 days late.
 *   Station Agil 300 (pièces), no due date.
 *   On nous doit 1 200 + 400 = 1 600 (2, 1 late); nous devons 1 000 + 300 = 1 300 (2, 1 late).
 * Stock: Engrais +50 −70 kg = −20 kg (negative); Gasoil +100 l.
 * Employés: Ali 30/day, journée 14/10 and 15/10 → 60, avance 20 → owed 40. Salah 25/day, demi 14/10 → 12,5.
 *   Ancien (inactive) nothing. À payer 52,5 to 2; 1 pointage today.
 */
async function remplir(db: TestDb) {
  const caisse = await createCaisse(db, { nom: 'Caisse', globale: true });
  const cereales = await createCaisse(db, { nom: 'Céréales' });
  const sgr = await createCaisse(db, { nom: 'SGR', aPart: true });
  const operation = (caisseId: number, date: string, designation: string, entree: number, depense: number) =>
    createTransaction(db, caisseId, { date, designation, entreeMillimes: entree * DT, depenseMillimes: depense * DT });
  await operation(caisse, '2026-10-01', 'Alimentation', 10_000, 0);
  await operation(caisse, '2026-09-20', 'Frais', 0, 200);
  await operation(cereales, '2026-10-03', 'Mazout', 0, 1_000);
  await operation(cereales, '2026-10-14', 'Location', 0, 500);
  await operation(cereales, '2026-09-05', 'Semences', 0, 300);
  await operation(cereales, '2026-08-30', 'Divers', 0, 50);
  await operation(sgr, '2026-10-10', 'Gardien', 0, 100);

  const mehrine = await createSite(db, 'Mehrine');
  await createVente(db, mehrine, { date: '2026-10-12', montantMillimes: 3_000 * DT });
  await createVente(db, mehrine, {
    date: '2026-10-13',
    montantMillimes: 1_200 * DT,
    montantCreditMillimes: 1_200 * DT,
    clientNom: 'Chedly',
    dateEcheance: '2026-10-20',
  });

  const karim = await createStandaloneCredit(db, {
    type: 'client',
    nom: 'Karim',
    montantMillimes: 500 * DT,
    motif: 'avance',
    date: '2026-09-01',
    dateEcheance: '2026-10-01',
  });
  await recordPaiement(db, karim, { date: '2026-10-15', montantMillimes: 100 * DT });
  const anis = await createStandaloneCredit(db, { type: 'client', nom: 'Anis', montantMillimes: 2_000 * DT, motif: 'avance', date: '2026-09-03' });
  await recordPaiement(db, anis, { date: '2026-09-04', montantMillimes: 2_000 * DT });
  const engrais = await createApprovisionnement(db, {
    source: 'externe',
    date: '2026-10-11',
    produit: 'Engrais',
    valeurMillimes: 1_000 * DT,
    fournisseurNom: 'Coop',
    dateEcheance: '2026-10-12',
  });
  await createStandaloneCredit(db, { type: 'fournisseur', nom: 'Station Agil', montantMillimes: 300 * DT, motif: 'pièces', date: '2026-10-11' });

  const hangar = await trouverOuCreerSite(db, 'Hangar');
  const engraisStock = await createProduit(db, { nom: 'Engrais', unite: 'kg' });
  const gasoil = await createProduit(db, { nom: 'Gasoil', unite: 'l' });
  await createMouvement(db, { produitId: engraisStock, siteId: hangar, date: '2026-10-02', sens: 'entree', quantiteMilli: 50_000 });
  await createMouvement(db, { produitId: engraisStock, siteId: hangar, date: '2026-10-05', sens: 'sortie', quantiteMilli: 70_000 });
  await createMouvement(db, { produitId: gasoil, siteId: hangar, date: '2026-10-05', sens: 'entree', quantiteMilli: 100_000 });

  const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 30 * DT });
  const salah = await createEmploye(db, { nom: 'Salah', salaireJourMillimes: 25 * DT });
  await createEmploye(db, { nom: 'Ancien', salaireJourMillimes: 20 * DT, actif: false });
  await setPointage(db, ali, '2026-10-14', 2);
  await setPointage(db, ali, AUJOURDHUI, 2);
  await setPointage(db, salah, '2026-10-14', 1);
  await createVersement(db, ali, { date: '2026-10-14', type: 'avance', montantMillimes: 20 * DT });

  return { caisse, cereales, sgr, mehrine, karim, engrais, engraisStock };
}

function lu<T>(bloc: { ok: true; data: T } | { ok: false; erreur: unknown }): T {
  if (!bloc.ok) {
    throw bloc.erreur;
  }
  return bloc.data;
}

let db: TestDb;
beforeEach(async () => {
  db = await createMigratedTestDb();
});
afterEach(() => db.close());

describe('getAccueilData', () => {
  it('reads every block of a farm, as worked out by hand', async () => {
    const ids = await remplir(db);
    const data = await getAccueilData(db, AUJOURDHUI);

    const caisses = lu(data.caisses);
    expect(caisses.totalMillimes).toBe(7_850 * DT);
    expect(caisses.globales).toEqual([{ id: ids.caisse, nom: 'Caisse' }]);
    expect(caisses.caisses.map((c) => [c.nom, c.soldeMillimes, c.totalDepensesMillimes])).toEqual([
      ['Caisse', 9_800 * DT, 200 * DT],
      ['Céréales', -1_850 * DT, 1_850 * DT],
      ['SGR', -100 * DT, 100 * DT],
    ]);
    expect(caisses).toMatchObject({
      mois: '2026-10',
      depensesMoisMillimes: 1_600 * DT,
      moisPrecedent: '2026-09',
      depensesMoisPrecedentMillimes: 500 * DT,
    });

    const credits = lu(data.credits);
    expect(credits.totaux).toEqual({
      creancesMillimes: 1_600 * DT,
      dettesMillimes: 1_300 * DT,
      nbCreances: 2,
      nbDettes: 2,
      nbCreancesEnRetard: 1,
      nbDettesEnRetard: 1,
    });
    expect(credits.debiteurs.map((p) => [p.nom, p.totalMillimes, p.enRetard])).toEqual([
      ['Chedly', 1_200 * DT, false],
      ['Karim', 400 * DT, true],
    ]);
    expect(credits.crediteurs.map((p) => [p.nom, p.totalMillimes, p.enRetard])).toEqual([
      ['Coop', 1_000 * DT, true],
      ['Station Agil', 300 * DT, false],
    ]);
    // Soonest due first, no due date last; Anis's is settled and left out.
    expect(credits.ouverts.map((c) => [c.contrepartieNom, c.resteMillimes, c.dateEcheance])).toEqual([
      ['Karim', 400 * DT, '2026-10-01'],
      ['Coop', 1_000 * DT, '2026-10-12'],
      ['Chedly', 1_200 * DT, '2026-10-20'],
      ['Station Agil', 300 * DT, null],
    ]);

    expect(lu(data.ventes)).toEqual({ nbSites: 1, totalVentesMillimes: 4_200 * DT, totalEncaisseMillimes: 3_000 * DT });
    expect(lu(data.stock)).toEqual({
      nbProduits: 2,
      negatifs: [{ id: ids.engraisStock, nom: 'Engrais', unite: 'kg', totalMilli: -20_000 }],
    });
    expect(lu(data.employes)).toEqual({ nbEmployes: 3, nbActifs: 2, aPayerMillimes: 52_500, nbAPayer: 2, pointesAujourdhui: 1 });

    // Newest date first; the four kinds that move money.
    expect(lu(data.activite)).toEqual([
      { sorte: 'paiement', id: expect.any(Number), date: '2026-10-15', creditId: ids.karim, type: 'client', nom: 'Karim', montantMillimes: 100 * DT },
      {
        sorte: 'operation',
        id: expect.any(Number),
        date: '2026-10-14',
        caisseId: ids.cereales,
        caisseNom: 'Céréales',
        designation: 'Location',
        montantMillimes: -500 * DT,
      },
      {
        sorte: 'vente',
        id: expect.any(Number),
        date: '2026-10-13',
        siteId: ids.mehrine,
        siteNom: 'Mehrine',
        clientNom: 'Chedly',
        montantMillimes: 1_200 * DT,
        creditMillimes: 1_200 * DT,
      },
      {
        sorte: 'vente',
        id: expect.any(Number),
        date: '2026-10-12',
        siteId: ids.mehrine,
        siteNom: 'Mehrine',
        clientNom: null,
        montantMillimes: 3_000 * DT,
        creditMillimes: 0,
      },
      { sorte: 'achat', id: ids.engrais, date: '2026-10-11', source: 'externe', produit: 'Engrais', fournisseurNom: 'Coop', montantMillimes: 1_000 * DT },
    ]);
  });

  it('reads an empty database as zeros, with no global caisse', async () => {
    const data = await getAccueilData(db, AUJOURDHUI);
    expect(lu(data.caisses)).toMatchObject({ caisses: [], totalMillimes: 0, globales: [], depensesMoisMillimes: 0 });
    expect(lu(data.credits).ouverts).toEqual([]);
    expect(lu(data.ventes)).toEqual({ nbSites: 0, totalVentesMillimes: 0, totalEncaisseMillimes: 0 });
    expect(lu(data.stock)).toEqual({ nbProduits: 0, negatifs: [] });
    expect(lu(data.employes)).toEqual({ nbEmployes: 0, nbActifs: 0, aPayerMillimes: 0, nbAPayer: 0, pointesAujourdhui: 0 });
    expect(lu(data.activite)).toEqual([]);
  });

  it('keeps the other blocks when one cannot be read', async () => {
    // A database without the stock and personnel tables (as if an update had not reached them).
    const partielle = createTestDb();
    await partielle.execAsync(`
      CREATE TABLE caisses (id INTEGER PRIMARY KEY, nom TEXT, description TEXT, globale INTEGER DEFAULT 0, a_part INTEGER DEFAULT 0, groupe_id INTEGER);
      CREATE TABLE transactions (id INTEGER PRIMARY KEY, caisse_id INTEGER, date TEXT, entree_millimes INTEGER, depense_millimes INTEGER);
      INSERT INTO caisses (id, nom) VALUES (1, 'Céréales');
      INSERT INTO transactions VALUES (1, 1, '2026-10-02', 0, 4000);`);
    const data: AccueilData = await getAccueilData(partielle, AUJOURDHUI);
    expect(lu(data.caisses)).toMatchObject({ totalMillimes: -4000, depensesMoisMillimes: 4000 });
    expect(data.stock.ok).toBe(false);
    expect(data.employes.ok).toBe(false);
    partielle.close();
  });

  it('counts back across a new year', () => {
    expect(moisAvant('2026-01')).toBe('2025-12');
    expect(moisAvant('2026-10')).toBe('2026-09');
  });
});
