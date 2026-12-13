import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { getBilanGlobal } from '../bilanGlobal';
import { createCaisse, getCaisse } from '../caisses';
import { setAssocies } from '../parametres';
import { createTransaction } from '../transactions';

// The figures are those of his `Caisse` sheet (season 2026-2027), in millimes.
const dt = (n: number) => n * 1000;

describe('bilan de la caisse globale', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createMigratedTestDb();
  });
  afterEach(() => db.close());

  const depense = (caisseId: number, montant: number) =>
    createTransaction(db, caisseId, { date: '2026-10-01', designation: 'dépense', depenseMillimes: dt(montant) });
  const apport = (caisseId: number, apporteur: string, montant: number) =>
    createTransaction(db, caisseId, { date: '2026-10-01', designation: 'alimentation', entreeMillimes: dt(montant), apporteur });

  it('is null until a caisse is marked global', async () => {
    await createCaisse(db, { nom: 'Vignes' });
    expect(await getBilanGlobal(db)).toBeNull();
  });

  it('reproduces his reconciliation: reste, caisses à part, and each partner\'s share', async () => {
    const globale = await createCaisse(db, { nom: 'Alimentation caisse', globale: true });
    const cereales = await createCaisse(db, { nom: 'Céréales' });
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    const sgr = await createCaisse(db, { nom: 'SGR', aPart: true });
    await apport(globale, 'association ', 85_520);
    await apport(globale, 'Association', 52_430);
    await depense(cereales, 33_474);
    await depense(vignes, 31_170);
    await depense(sgr, 7_204);
    await setAssocies(db, ['Amine Chtourou', 'Abouda Chtourou']);

    const bilan = await getBilanGlobal(db);
    expect(bilan).toMatchObject({
      caisseNom: 'Alimentation caisse',
      alimentation: [{ nom: expect.stringMatching(/^association$/i), millimes: dt(137_950) }],
      totalAlimentationMillimes: dt(137_950),
      totalDepensesMillimes: dt(64_644),
      resteMillimes: dt(73_306),
      caissesAPart: [{ nom: 'SGR', millimes: dt(7_204) }],
      totalCaissesMillimes: dt(66_102),
      recetteApresRemboursementMillimes: dt(137_950),
      beneficesMillimes: dt(73_306),
    });
    expect(bilan?.depenses.map((l) => [l.nom, l.millimes])).toEqual([['Céréales', dt(33_474)], ['Vignes', dt(31_170)]]);
    expect(bilan?.associes).toEqual([
      { nom: 'Amine Chtourou', apportMillimes: 0, beneficeMillimes: dt(36_653), totalMillimes: dt(36_653) },
      { nom: 'Abouda Chtourou', apportMillimes: 0, beneficeMillimes: dt(36_653), totalMillimes: dt(36_653) },
    ]);
  });

  it('takes what a partner put in out of the recette, and the parts always add up', async () => {
    const globale = await createCaisse(db, { nom: 'Alimentation caisse', globale: true });
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    await apport(globale, 'Amine', 10_000);
    await apport(globale, 'association', 5_001);
    await depense(vignes, 1_000);
    await setAssocies(db, ['Amine Chtourou', 'Abouda Chtourou']);

    const bilan = await getBilanGlobal(db);
    expect(bilan?.recetteApresRemboursementMillimes).toBe(dt(5_001));
    expect(bilan?.beneficesMillimes).toBe(dt(4_001));
    const [amine, abouda] = bilan?.associes ?? [];
    expect(amine.apportMillimes).toBe(dt(10_000));
    expect(amine.beneficeMillimes + abouda.beneficeMillimes).toBe(dt(4_001));
    expect(amine.totalMillimes).toBe(dt(10_000) + amine.beneficeMillimes);
  });

  it('counts an entrée with no apporteur under its désignation, as his SUMIFS did', async () => {
    const globale = await createCaisse(db, { nom: 'Alimentation caisse', globale: true });
    await createTransaction(db, globale, { date: '2026-10-01', designation: 'association ', entreeMillimes: dt(7_210) });
    await createTransaction(db, globale, { date: '2026-10-02', designation: 'Association', entreeMillimes: dt(2_800), apporteur: '' });
    await createTransaction(db, globale, { date: '2026-10-03', designation: 'alimentation', entreeMillimes: dt(500), apporteur: 'Amine' });

    const bilan = await getBilanGlobal(db);
    expect(bilan?.alimentation.map((l) => [l.nom.toLowerCase(), l.millimes])).toEqual([['association', dt(10_010)], ['amine', dt(500)]]);
  });

  it('allows several global caisses, but never a global caisse à part', async () => {
    await createCaisse(db, { nom: 'Alimentation caisse', globale: true });
    const autre = await createCaisse(db, { nom: 'Autre', globale: true, aPart: true });
    expect((await getCaisse(db, autre))).toMatchObject({ globale: true, aPart: false });
    const id = await createCaisse(db, { nom: 'Mixte', aPart: true, globale: false });
    expect((await getCaisse(db, id))?.aPart).toBe(true);
  });

  it('keeps one bilan per global caisse, each counting only the caisses attached to it', async () => {
    const a = await createCaisse(db, { nom: 'Caisse A', globale: true });
    const b = await createCaisse(db, { nom: 'Caisse B', globale: true });
    const vigne = await createCaisse(db, { nom: 'Vigne', groupeId: a });
    const ble = await createCaisse(db, { nom: 'Blé', groupeId: b });
    const libre = await createCaisse(db, { nom: 'Libre', groupeId: null });
    await apport(a, 'association', 1_000);
    await apport(b, 'association', 500);
    await depense(vigne, 300);
    await depense(ble, 200);
    await depense(libre, 99);

    const bilanA = await getBilanGlobal(db, a);
    const bilanB = await getBilanGlobal(db, b);
    expect([bilanA?.caisseId, bilanA?.totalAlimentationMillimes, bilanA?.totalDepensesMillimes, bilanA?.resteMillimes]).toEqual([a, dt(1_000), dt(300), dt(700)]);
    expect([bilanB?.caisseId, bilanB?.totalAlimentationMillimes, bilanB?.totalDepensesMillimes, bilanB?.resteMillimes]).toEqual([b, dt(500), dt(200), dt(300)]);
    expect((await getBilanGlobal(db))?.caisseId).toBe(a);
    expect(await getBilanGlobal(db, vigne)).toBeNull();
  });
});
