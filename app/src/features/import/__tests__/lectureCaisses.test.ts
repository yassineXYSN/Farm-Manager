import { readFileSync } from 'fs';
import { join } from 'path';

import { createCaisse, listCaisses } from '../../../db/caisses';
import { apercuImport, importerCaisses, type LigneImport } from '../../../db/importCaisses';
import { listRubriques } from '../../../db/rubriques';
import { createTransaction, listTransactions } from '../../../db/transactions';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { lireClasseur } from '../../../utils/xlsxLecture';
import { classeurCaisses } from '../../sauvegarde/excelCaisses';
import { lireCaisses } from '../lectureCaisses';

// His real workbook (reference/): what the import must find in it, checked
// against Excel's own Solde cells (ARCHITECTURE.md → Reference workbooks).
const REFERENCE = join(__dirname, '../../../../../reference/caisse 2025 - 2026.xlsx');
const DT = 1000;

const lu = () => lireCaisses(lireClasseur(new Uint8Array(readFileSync(REFERENCE))));

describe('his caisse workbook', () => {
  const { feuilles, autres } = lu();
  const feuille = (nom: string) => feuilles.find((f) => f.nom === nom)!;

  it('finds the four caisse sheets and leaves the empty one', () => {
    expect(feuilles.map((f) => f.nom)).toEqual(['céréales', 'Vignes', 'SGR', 'Caisse']);
    expect(autres).toEqual(['Feuil1']);
  });

  it.each([
    ['céréales', 161, 0, 162_886 * DT],
    ['Vignes', 374, 0, 336_184_500],
    ['SGR', 63, 0, 103_752 * DT],
    ['Caisse', 47, 602_842 * DT, 0],
  ])('reads %s: %i operations whose totals give the solde Excel shows', (nom, nb, entrees, depenses) => {
    const f = feuille(nom);
    expect(f.lignes).toHaveLength(nb);
    expect(f.totalEntreesMillimes).toBe(entrees);
    expect(f.totalDepensesMillimes).toBe(depenses);
    expect(f.soldeExcelMillimes).toBe(entrees - depenses);
    expect(f.lignes.every((ligne) => /^\d{4}-\d{2}-\d{2}$/.test(ligne.date))).toBe(true);
    expect(f.ignorees).toEqual([]);
  });

  it('gives a row without a date the date of the row above', () => {
    const [location, mazout] = feuille('céréales').lignes.slice(1, 3);
    expect(location).toMatchObject({ ligneExcel: 9, date: '2025-10-07', designation: 'location lot technicien', rubrique: 'location' });
    expect(mazout).toMatchObject({ ligneExcel: 10, date: '2025-10-07', designation: 'mazout', depenseMillimes: 2770 * DT });
  });

  it('reads the SGR table shifted to column D, and keeps its two lines without an amount as notes', () => {
    const sgr = feuille('SGR');
    expect(sgr.lignes[0]).toMatchObject({ date: '2026-04-22', designation: 'labour', rubrique: null, depenseMillimes: 100 * DT });
    const memos = sgr.lignes.filter((l) => l.entreeMillimes === 0 && l.depenseMillimes === 0);
    expect(memos).toMatchObject([
      { ligneExcel: 35, designation: 'achat beton', rubrique: null, note: 'annulé' },
      { ligneExcel: 67, designation: 'maçon 2000 d et reste 700', rubrique: null, note: null },
    ]);
    expect(sgr.remarques).toEqual(['2 ligne(s) sans montant : gardées comme notes, elles ne changent pas le solde.']);
    expect(feuilles.filter((f) => f.nom !== 'SGR').every((f) => f.remarques.length === 0)).toBe(true);
  });

  it('reads who put the money in and where it came from on the Caisse sheet', () => {
    const lignes = feuille('Caisse').lignes;
    expect(lignes[0]).toMatchObject({ designation: 'alimentation caisse', apporteur: 'Association', entreeMillimes: 950 * DT });
    expect(new Set(lignes.map((l) => l.apporteur))).toEqual(new Set(['Association', 'Amine']));
    expect(lignes.some((l) => l.note === 'chèque sscc')).toBe(true);
  });
});

describe('importing it', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createMigratedTestDb();
  });
  afterEach(() => db.close());

  const tout = () => lu().feuilles.map((f) => ({ cible: { type: 'nouvelle' as const, nom: f.nom }, lignes: f.lignes }));

  it('makes one caisse per sheet whose solde is the one in Excel, with his rubriques', async () => {
    const avant = (await listRubriques(db)).length;
    const resultat = await importerCaisses(db, tout());
    expect(resultat.caisses.map((c) => [c.nom, c.nbImportees, c.nbDoublons])).toEqual([
      ['céréales', 161, 0],
      ['Vignes', 374, 0],
      ['SGR', 63, 0],
      ['Caisse', 47, 0],
    ]);
    expect((await listCaisses(db)).map((c) => [c.nom, c.soldeMillimes])).toEqual([
      ['céréales', -162_886 * DT],
      ['Vignes', -336_184_500],
      ['SGR', -103_752 * DT],
      ['Caisse', 602_842 * DT],
    ]);
    // Every spelling of his sheets is one of the default rubriques: nothing new.
    expect((await listRubriques(db)).length).toBe(avant);
    const lignes = await listTransactions(db, resultat.caisses[1].caisseId);
    expect(lignes.filter((l) => l.rubriqueNom === null)).toHaveLength(0);
    expect(new Set(lignes.map((l) => l.rubriqueNom))).toContain('Manœuvre');
  });

  it('adds nothing the second time', async () => {
    const premier = await importerCaisses(db, tout());
    const encore = lu().feuilles.map((f, i) => ({
      cible: { type: 'existante' as const, caisseId: premier.caisses[i].caisseId },
      lignes: f.lignes,
    }));
    expect((await apercuImport(db, encore)).map((p) => [p.aEcrire.length, p.doublons])).toEqual([
      [0, 161],
      [0, 374],
      [0, 63],
      [0, 47],
    ]);
    await importerCaisses(db, encore);
    expect((await listCaisses(db)).map((c) => c.nbOperations)).toEqual([161, 374, 63, 47]);
  });

  it('adds only what is missing to a caisse he already filled by hand', async () => {
    const vigne = await createCaisse(db, { nom: 'Vigne' });
    const vignes = lu().feuilles[1];
    const premiere = vignes.lignes[0];
    await createTransaction(db, vigne, { date: premiere.date, designation: premiere.designation, depenseMillimes: premiere.depenseMillimes });
    const [plan] = await apercuImport(db, [{ cible: { type: 'existante', caisseId: vigne }, lignes: vignes.lignes }]);
    expect([plan.aEcrire.length, plan.doublons]).toEqual([373, 1]);
  });

  it('creates a rubrique the app does not have, once, on the side it is used', async () => {
    const ligne = (designation: string, rubrique: string): LigneImport => ({
      ligneExcel: 8,
      date: '2026-01-02',
      designation,
      rubrique,
      entreeMillimes: 0,
      depenseMillimes: 5 * DT,
      apporteur: null,
      note: null,
    });
    const feuilles = [{ cible: { type: 'nouvelle' as const, nom: 'Test' }, lignes: [ligne('a', 'gardiennage '), ligne('b', 'Gardiennage')] }];
    const [plan] = await apercuImport(db, feuilles);
    expect(plan.rubriquesNouvelles).toEqual(['Gardiennage']);
    await importerCaisses(db, feuilles);
    expect((await listRubriques(db)).filter((r) => r.nom === 'Gardiennage')).toEqual([expect.objectContaining({ sens: 'depense' })]);
  });

  it('writes nothing when one caisse cannot be created', async () => {
    await createCaisse(db, { nom: 'SGR' });
    await expect(importerCaisses(db, tout())).rejects.toThrow('existe déjà');
    expect((await listCaisses(db)).map((c) => c.nom)).toEqual(['SGR']);
  });

  it('reads back the app’s own Excel export', async () => {
    const [cereales] = (await importerCaisses(db, tout())).caisses;
    const octets = await classeurCaisses(db, [cereales.caisseId], { aujourdhui: '2026-09-29', cree: new Date() });
    const [relue] = lireCaisses(lireClasseur(octets)).feuilles;
    const origine = await listTransactions(db, cereales.caisseId);
    expect(relue.lignes.map((l) => [l.date, l.designation, l.depenseMillimes])).toEqual(
      origine.map((t) => [t.date, t.designation, t.depenseMillimes]),
    );
    expect(relue.soldeExcelMillimes).toBe(-162_886 * DT);
  });
});
