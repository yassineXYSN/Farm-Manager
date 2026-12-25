import { totauxCredits } from '../../features/credits/echeance';
import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { AUJOURDHUI, remplirFerme } from '../../test-utils/fermeDeTest';
import { getSourceTotals } from '../approvisionnement';
import { createCaisse, getCaisse, listCaisses } from '../caisses';
import { listCredits } from '../credits';
import { mergeRubrique, listRubriques } from '../rubriques';
import {
  classement,
  getAchatsParSource,
  getAchatsStats,
  getCaisseStats,
  getCrediteurs,
  getDebiteurs,
  getDepensesParRubrique,
  getResumeCaisses,
  getTotauxCredits,
  getVentesStats,
  remplirMois,
  ventesParMois,
  type Classement,
} from '../stats';
import { createTransaction } from '../transactions';
import { getSiteTotals } from '../ventes';

const DT = 1000;

/** [nom, total in dinars, count] per row: the numbers a person reads. */
const lignes = ({ lignes }: Classement) => lignes.map((l) => [l.nom, l.totalMillimes / DT, l.nb]);
const sumOf = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((sum, row) => sum + pick(row), 0);
const totalClassement = (c: Classement) => sumOf(c.lignes, (l) => l.totalMillimes) + (c.autres?.totalMillimes ?? 0);

let db: TestDb;

beforeEach(async () => {
  db = await createMigratedTestDb();
});

afterEach(() => {
  db.close();
});

describe('classement', () => {
  const row = (nom: string, dinars: number) => ({ cle: nom, nom, totalMillimes: dinars * DT, nb: 1 });

  it('sorts the rows, gives each its share of the total and its bar length against the largest', () => {
    const c = classement([row('b', 1_000), row('a', 3_000)]);

    expect(c.lignes).toEqual([
      { cle: 'a', nom: 'a', totalMillimes: 3_000 * DT, nb: 1, part: 0.75, echelle: 1 },
      { cle: 'b', nom: 'b', totalMillimes: 1_000 * DT, nb: 1, part: 0.25, echelle: 1 / 3 },
    ]);
    expect(c.autres).toBeNull();
    expect(c.totalMillimes).toBe(4_000 * DT);
  });

  it('folds the rows past the limit into one "autres" row', () => {
    const c = classement([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((dinars) => row(`r${dinars}`, dinars)));

    expect(c.lignes.map((l) => l.nom)).toEqual(['r10', 'r9', 'r8', 'r7', 'r6', 'r5', 'r4', 'r3']);
    expect(c.autres).toEqual({ nbLignes: 2, nb: 2, totalMillimes: 3 * DT, part: 3 / 55, echelle: 3 / 10 });
    expect(c.totalMillimes).toBe(55 * DT);
  });

  it('shows a ninth row rather than an "autres" of one', () => {
    const c = classement([9, 8, 7, 6, 5, 4, 3, 2, 1].map((dinars) => row(`r${dinars}`, dinars)));

    expect(c.lignes).toHaveLength(9);
    expect(c.autres).toBeNull();
  });

  it('measures the bars against "autres" when it is the largest', () => {
    const c = classement([row('grand', 10), ...Array.from({ length: 12 }, (_, i) => row(`petit${i}`, 5))], 1);

    expect(c.autres).toMatchObject({ nbLignes: 12, totalMillimes: 60 * DT, echelle: 1 });
    expect(c.lignes[0].echelle).toBe(10 / 60);
  });

  it('is empty and zero for nothing', () => {
    expect(classement([])).toEqual({ lignes: [], autres: null, totalMillimes: 0 });
  });
});

describe('remplirMois', () => {
  const vide = (mois: string) => ({ mois, n: 0 });

  it('adds the months with nothing between the first and the last, across a new year', () => {
    expect(remplirMois([{ mois: '2025-11', n: 1 }, { mois: '2026-02', n: 2 }], vide)).toEqual([
      { mois: '2025-11', n: 1 },
      { mois: '2025-12', n: 0 },
      { mois: '2026-01', n: 0 },
      { mois: '2026-02', n: 2 },
    ]);
  });

  it('keeps a single month, and nothing stays nothing', () => {
    expect(remplirMois([{ mois: '2026-09', n: 1 }], vide)).toEqual([{ mois: '2026-09', n: 1 }]);
    expect(remplirMois([], vide)).toEqual([]);
  });
});

describe('caisse statistics', () => {
  it("gives the caisse's totals, its dépenses by rubrique and its months", async () => {
    const { cereales } = await remplirFerme(db);
    const stats = await getCaisseStats(db, cereales);

    expect(stats?.caisse).toMatchObject({
      nom: 'Céréales',
      totalEntreesMillimes: 40_000 * DT,
      totalDepensesMillimes: 36_500 * DT,
      soldeMillimes: 3_500 * DT,
      nbOperations: 7,
    });
    expect(lignes(stats!.rubriques)).toEqual([
      ['Location', 31_000, 1],
      ['Mazout', 4_000, 2],
      ['Divers', 950, 1],
      [null, 500, 1],
      ['Manœuvre', 50, 1],
    ]);
    expect(stats!.rubriques.totalMillimes).toBe(36_500 * DT);
    expect(stats!.rubriques.lignes[0]).toMatchObject({ part: 31_000 / 36_500, echelle: 1 });
    expect(stats!.mois).toEqual([
      { mois: '2025-10', entreesMillimes: 0, depensesMillimes: 34_770 * DT },
      { mois: '2025-11', entreesMillimes: 0, depensesMillimes: 0 },
      { mois: '2025-12', entreesMillimes: 0, depensesMillimes: 1_230 * DT },
      { mois: '2026-01', entreesMillimes: 40_000 * DT, depensesMillimes: 500 * DT },
    ]);
  });

  it('gives nothing but zeros for a caisse without entries, and null for a deleted one', async () => {
    const { vide } = await remplirFerme(db);

    const stats = await getCaisseStats(db, vide);
    expect(stats?.caisse).toMatchObject({ soldeMillimes: 0, totalDepensesMillimes: 0, nbOperations: 0 });
    expect(stats?.rubriques).toEqual({ lignes: [], autres: null, totalMillimes: 0 });
    expect(stats?.mois).toEqual([]);
    expect(await getCaisseStats(db, 9_999)).toBeNull();
  });

  it('shows a merged rubrique under its new name', async () => {
    const { cereales } = await remplirFerme(db);
    const ids = Object.fromEntries((await listRubriques(db)).map((r) => [r.nom, r.id]));

    await mergeRubrique(db, ids['Divers'], ids['Mazout']);

    expect(lignes((await getCaisseStats(db, cereales))!.rubriques)).toEqual([
      ['Location', 31_000, 1],
      ['Mazout', 4_950, 3],
      [null, 500, 1],
      ['Manœuvre', 50, 1],
    ]);
  });

  it('lists every rubrique of the dépenses, unfolded, for the Excel export', async () => {
    const caisse = await createCaisse(db, { nom: 'Beaucoup' });
    const rubriques = (await listRubriques(db, { sens: 'depense' })).slice(0, 10);
    for (const [index, rubrique] of rubriques.entries()) {
      await createTransaction(db, caisse, { date: '2026-01-02', designation: 'x', rubriqueId: rubrique.id, depenseMillimes: (index + 1) * DT });
    }

    const toutes = await getDepensesParRubrique(db, caisse);
    expect(toutes).toHaveLength(10);
    expect(toutes[0]).toEqual({ rubriqueId: rubriques[9].id, nom: rubriques[9].nom, totalMillimes: 10 * DT, nb: 1 });
    expect(sumOf(toutes, (r) => r.totalMillimes)).toBe((await getCaisse(db, caisse))?.totalDepensesMillimes);
    expect((await getCaisseStats(db, caisse))?.rubriques.autres).toMatchObject({ nbLignes: 2 });
  });

  it('counts only dépenses in the breakdown: a caisse of entrées has none', async () => {
    const caisse = await createCaisse(db, { nom: 'Alimentation' });
    await createTransaction(db, caisse, { date: '2026-01-02', designation: 'Anis', entreeMillimes: 5_000 * DT });

    const stats = await getCaisseStats(db, caisse);
    expect(stats?.rubriques.lignes).toEqual([]);
    expect(stats?.mois).toEqual([{ mois: '2026-01', entreesMillimes: 5_000 * DT, depensesMillimes: 0 }]);
  });

  it('adds up every caisse into Total caisses', async () => {
    await remplirFerme(db);

    const resume = await getResumeCaisses(db);
    expect(resume.caisses.map((c) => [c.nom, c.soldeMillimes / DT])).toEqual([
      ['Céréales', 3_500],
      ['Vignes', -999],
      ['Vide', 0],
    ]);
    expect(resume.totalSoldeMillimes).toBe(2_501 * DT);
  });
});

describe('ventes statistics', () => {
  it('gives each site its Total ventes, Total encaissé and Reste à crédit, and all sites together', async () => {
    await remplirFerme(db);
    const stats = await getVentesStats(db);

    expect(stats.sites.map((s) => [s.nom, s.nbVentes, s.totalVentesMillimes / DT, s.totalEncaisseMillimes / DT, s.resteACreditMillimes / DT])).toEqual([
      ['Mehrine', 3, 7_310, 5_210, 2_100],
      ['Borj Touta', 1, 3_000, 0, 3_000],
      ['L0', 0, 0, 0, 0],
    ]);
    expect(stats.sites.map((s) => s.partEncaisse)).toEqual([5_210 / 7_310, 0, 0]);
    expect(stats.total).toEqual({
      nbVentes: 4,
      totalVentesMillimes: 10_310 * DT,
      totalEncaisseMillimes: 5_210 * DT,
      resteACreditMillimes: 5_100 * DT,
      partEncaisse: 5_210 / 10_310,
    });
  });

  it('gives the ventes month by month, for one site or all', async () => {
    const { mehrine, l0 } = await remplirFerme(db);

    expect(await ventesParMois(db, null)).toEqual([
      { mois: '2026-08', montantMillimes: 3_200 * DT },
      { mois: '2026-09', montantMillimes: 7_110 * DT },
    ]);
    expect(await ventesParMois(db, mehrine)).toEqual([
      { mois: '2026-08', montantMillimes: 3_200 * DT },
      { mois: '2026-09', montantMillimes: 4_110 * DT },
    ]);
    expect(await ventesParMois(db, l0)).toEqual([]);
  });

  it('lists who owes us the most, sales and standalone credits together, settled ones left out', async () => {
    await remplirFerme(db);
    const debiteurs = await getDebiteurs(db, AUJOURDHUI);

    expect(lignes(debiteurs)).toEqual([
      ['Karim', 4_500, 3],
      ['Chedly', 1_100, 1],
    ]);
    expect(debiteurs.lignes.map((l) => l.enRetard)).toEqual([true, false]);
    expect(debiteurs.totalMillimes).toBe(5_600 * DT);
  });

  it('flags a credit as late only once its due date is past', async () => {
    await remplirFerme(db);

    // Chedly is due on 17/10: on the day it is not late yet, the day after it is.
    expect((await getDebiteurs(db, '2026-10-17')).lignes[1]).toMatchObject({ nom: 'Chedly', enRetard: false });
    expect((await getDebiteurs(db, '2026-10-18')).lignes[1]).toMatchObject({ nom: 'Chedly', enRetard: true });
    // Karim's sale credit was due on 01/09.
    expect((await getDebiteurs(db, '2026-08-30')).lignes[0]).toMatchObject({ nom: 'Karim', enRetard: false });
  });
});

describe('approvisionnement statistics', () => {
  it('gives each side its Total achats and Reste à payer, and both together', async () => {
    await remplirFerme(db);

    expect(await getAchatsParSource(db)).toEqual({
      interne: { totalMillimes: 3_000 * DT, resteACreditMillimes: 1_000 * DT, nbAchats: 2 },
      externe: { totalMillimes: 4_700_500, resteACreditMillimes: 500 * DT, nbAchats: 2 },
      total: { totalMillimes: 7_700_500, resteACreditMillimes: 1_500 * DT, nbAchats: 4 },
    });
  });

  it('breaks the purchases down by fournisseur, by produit and by month', async () => {
    await remplirFerme(db);
    const stats = await getAchatsStats(db, null);

    expect(lignes(stats.fournisseurs)).toEqual([
      [null, 3_500, 1],
      ['Coop', 3_000, 2],
      ['Station Agil', 1_200.5, 1],
    ]);
    // "Semences" and "semences" are one product, under the latest spelling.
    expect(lignes(stats.produits)).toEqual([
      ['Engrais', 3_500, 1],
      ['semences', 3_000, 2],
      ['Mazout', 1_200.5, 1],
    ]);
    expect(stats.mois).toEqual([
      { mois: '2026-08', montantMillimes: 1_200_500 },
      { mois: '2026-09', montantMillimes: 6_500 * DT },
    ]);
  });

  it('narrows the breakdowns to one side', async () => {
    await remplirFerme(db);
    const interne = await getAchatsStats(db, 'interne');

    expect(lignes(interne.fournisseurs)).toEqual([['Coop', 3_000, 2]]);
    expect(lignes(interne.produits)).toEqual([['semences', 3_000, 2]]);
    expect(interne.mois).toEqual([{ mois: '2026-09', montantMillimes: 3_000 * DT }]);
  });

  it('lists whom we owe, purchases and standalone credits together', async () => {
    await remplirFerme(db);
    const crediteurs = await getCrediteurs(db, AUJOURDHUI);

    expect(lignes(crediteurs)).toEqual([
      ['Coop', 1_000, 1],
      ['Station Agil', 800, 2],
    ]);
    expect(crediteurs.lignes.map((l) => l.enRetard)).toEqual([true, false]);
  });
});

describe('credit totals', () => {
  it('adds up what is owed each way, with how many credits are late', async () => {
    await remplirFerme(db);

    expect(await getTotauxCredits(db, AUJOURDHUI)).toEqual({
      creancesMillimes: 5_600 * DT,
      dettesMillimes: 1_800 * DT,
      nbCreances: 4,
      nbDettes: 3,
      nbCreancesEnRetard: 2,
      nbDettesEnRetard: 1,
    });
  });
});

describe('an empty farm', () => {
  it('gives zeros and empty lists everywhere, never null sums', async () => {
    expect(await getResumeCaisses(db)).toEqual({ caisses: [], totalSoldeMillimes: 0 });
    expect(await getVentesStats(db)).toEqual({
      sites: [],
      total: { nbVentes: 0, totalVentesMillimes: 0, totalEncaisseMillimes: 0, resteACreditMillimes: 0, partEncaisse: 0 },
    });
    expect(await ventesParMois(db, null)).toEqual([]);
    expect(await getDebiteurs(db, AUJOURDHUI)).toEqual({ lignes: [], autres: null, totalMillimes: 0 });
    expect(await getCrediteurs(db, AUJOURDHUI)).toEqual({ lignes: [], autres: null, totalMillimes: 0 });
    const zero = { totalMillimes: 0, resteACreditMillimes: 0, nbAchats: 0 };
    expect(await getAchatsParSource(db)).toEqual({ interne: zero, externe: zero, total: zero });
    const vide = { lignes: [], autres: null, totalMillimes: 0 };
    expect(await getAchatsStats(db, null)).toEqual({ fournisseurs: vide, produits: vide, mois: [] });
    expect(await getTotauxCredits(db, AUJOURDHUI)).toEqual({
      creancesMillimes: 0,
      dettesMillimes: 0,
      nbCreances: 0,
      nbDettes: 0,
      nbCreancesEnRetard: 0,
      nbDettesEnRetard: 0,
    });
  });
});

describe('the statistics agree with the module screens', () => {
  it('caisses: rubriques and months add up to the caisse card, Total caisses to the Caisses list', async () => {
    const ids = await remplirFerme(db);
    for (const id of [ids.cereales, ids.vignes, ids.vide]) {
      const stats = (await getCaisseStats(db, id))!;
      const carte = (await getCaisse(db, id))!;
      expect(stats.caisse).toEqual(carte);
      expect(totalClassement(stats.rubriques)).toBe(carte.totalDepensesMillimes);
      expect(sumOf(stats.mois, (m) => m.depensesMillimes)).toBe(carte.totalDepensesMillimes);
      expect(sumOf(stats.mois, (m) => m.entreesMillimes)).toBe(carte.totalEntreesMillimes);
    }
    const resume = await getResumeCaisses(db);
    expect(resume.caisses).toEqual(await listCaisses(db));
    expect(resume.totalSoldeMillimes).toBe(sumOf(await listCaisses(db), (c) => c.soldeMillimes));
  });

  it('ventes: each site as on its own screen, the months adding up to Total ventes', async () => {
    await remplirFerme(db);
    const stats = await getVentesStats(db);
    for (const site of stats.sites) {
      expect(site).toMatchObject(await getSiteTotals(db, site.id));
    }
    expect(sumOf(await ventesParMois(db, null), (m) => m.montantMillimes)).toBe(stats.total.totalVentesMillimes);
  });

  it('crédits: debtors = Créances = "On nous doit" on the Crédits screen; payables = Dettes = "Nous devons"', async () => {
    await remplirFerme(db);
    const totaux = await getTotauxCredits(db, AUJOURDHUI);
    const ecran = totauxCredits(await listCredits(db));

    expect((await getDebiteurs(db, AUJOURDHUI)).totalMillimes).toBe(totaux.creancesMillimes);
    expect(totaux.creancesMillimes).toBe(ecran.onNousDoitMillimes);
    expect((await getCrediteurs(db, AUJOURDHUI)).totalMillimes).toBe(totaux.dettesMillimes);
    expect(totaux.dettesMillimes).toBe(ecran.nousDevonsMillimes);
  });

  it('approvisionnement: each side as on its tab; fournisseurs, produits and months add up to Total achats', async () => {
    await remplirFerme(db);
    const sources = await getAchatsParSource(db);
    expect(sources.interne).toEqual(await getSourceTotals(db, 'interne'));
    expect(sources.externe).toEqual(await getSourceTotals(db, 'externe'));

    for (const [source, attendu] of [
      [null, sources.total],
      ['interne', sources.interne],
      ['externe', sources.externe],
    ] as const) {
      const stats = await getAchatsStats(db, source);
      expect(totalClassement(stats.fournisseurs)).toBe(attendu.totalMillimes);
      expect(totalClassement(stats.produits)).toBe(attendu.totalMillimes);
      expect(sumOf(stats.mois, (m) => m.montantMillimes)).toBe(attendu.totalMillimes);
    }
  });
});
