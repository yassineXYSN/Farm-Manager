import { strFromU8, unzipSync } from 'fflate';

import { createCaisse, getCaisse, listCaisses } from '../../../db/caisses';
import { setAssocies } from '../../../db/parametres';
import { createRubrique } from '../../../db/rubriques';
import { createTransaction, listTransactions } from '../../../db/transactions';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { remplirFerme } from '../../../test-utils/fermeDeTest';
import { millimesEnDecimal } from '../../../utils/currency';
import { classeurCaisses } from '../excelCaisses';

const OPTIONS = { aujourdhui: '2026-09-28', cree: new Date('2026-09-28T15:02:11.000Z') };

interface CelluleLue {
  texte?: string;
  valeur?: string;
  formule?: string;
  style?: number;
}

/** The workbook's sheets, each as a map "B8" → what the cell holds. */
function lire(octets: Uint8Array) {
  const parts = Object.fromEntries(Object.entries(unzipSync(octets)).map(([nom, contenu]) => [nom, strFromU8(contenu)]));
  const dechiffrer = (xml: string) =>
    xml.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const chaines = [...parts['xl/sharedStrings.xml'].matchAll(/<si><t[^>]*>([\s\S]*?)<\/t><\/si>/g)].map((m) => dechiffrer(m[1]));
  const noms = [...parts['xl/workbook.xml'].matchAll(/<sheet name="([^"]*)"/g)].map((m) => dechiffrer(m[1]));
  return noms.map((nom, index) => {
    const xml = parts[`xl/worksheets/sheet${index + 1}.xml`];
    const cellules: Record<string, CelluleLue> = {};
    for (const m of xml.matchAll(/<c r="([A-Z]+\d+)"( s="(\d+)")?( t="s")?(\/>|>(<f>([\s\S]*?)<\/f>)?(<v>([\s\S]*?)<\/v>)?<\/c>)/g)) {
      const [, ref, , style, partage, , , formule, , valeur] = m;
      cellules[ref] = {
        style: style ? Number(style) : undefined,
        ...(partage ? { texte: chaines[Number(valeur)] } : {}),
        ...(!partage && valeur !== undefined ? { valeur } : {}),
        ...(formule !== undefined ? { formule: dechiffrer(formule) } : {}),
      };
    }
    return { nom, cellules, xml };
  });
}

let db: TestDb;
beforeEach(async () => {
  db = await createMigratedTestDb();
});
afterEach(() => db.close());

describe('classeurCaisses', () => {
  it('puts each caisse on its own sheet, in the order of the Caisses tab', async () => {
    await remplirFerme(db);
    const ids = (await listCaisses(db)).map((c) => c.id);
    const feuilles = lire(await classeurCaisses(db, ids, OPTIONS));
    expect(feuilles.map((f) => f.nom)).toEqual(['Céréales', 'Vignes', 'Vide']);
  });

  it('makes a workbook of one caisse alone', async () => {
    const { vignes } = await remplirFerme(db);
    expect(lire(await classeurCaisses(db, [vignes], OPTIONS)).map((f) => f.nom)).toEqual(['Vignes']);
  });

  it('writes the title, the period and the header of his sheets', async () => {
    const { cereales } = await remplirFerme(db);
    const [{ cellules }] = lire(await classeurCaisses(db, [cereales], OPTIONS));
    expect(cellules.B3.texte).toBe('CAISSE CÉRÉALES — DÉPENSES ET RECETTES');
    expect(cellules.E5.texte).toBe('Du 06/10/2025 au 20/01/2026 · exporté le 28/09/2026');
    expect(['B7', 'C7', 'D7', 'E7', 'F7', 'G7', 'H7', 'I7'].map((ref) => cellules[ref].texte)).toEqual([
      'Date',
      'Désignation',
      'Rubrique',
      'Apporteur',
      'Entrée',
      'Dépenses',
      'Solde',
      'Note',
    ]);
  });

  it('writes one row per opération, amounts blank when zero, and the solde as his formula with the app’s value', async () => {
    const { cereales } = await remplirFerme(db);
    const [{ cellules }] = lire(await classeurCaisses(db, [cereales], OPTIONS));
    expect(cellules.B8).toMatchObject({ valeur: '45936' });
    expect(cellules.C8.texte).toBe('Divers');
    expect(cellules.D8.texte).toBe('Divers');
    expect(cellules.F8.valeur).toBeUndefined();
    expect(cellules.G8.valeur).toBe('950');
    expect(cellules.H8).toMatchObject({ formule: 'F8-G8', valeur: '-950' });
    expect(cellules.H9).toMatchObject({ formule: 'F9-G9+H8', valeur: '-31950' });

    const operations = await listTransactions(db, cereales);
    operations.forEach((operation, index) => {
      const ligne = 8 + index;
      expect(cellules[`H${ligne}`].valeur).toBe(millimesEnDecimal(operation.soldeMillimes));
      expect(cellules[`H${ligne}`].formule).toBe(index === 0 ? `F${ligne}-G${ligne}` : `F${ligne}-G${ligne}+H${ligne - 1}`);
    });
    const entree = operations.findIndex((operation) => operation.entreeMillimes > 0);
    expect(cellules[`F${8 + entree}`].valeur).toBe('40000');
    expect(cellules[`G${8 + entree}`].valeur).toBeUndefined();
  });

  it('adds a Total row equal to the caisse card', async () => {
    const { cereales } = await remplirFerme(db);
    const [{ cellules }] = lire(await classeurCaisses(db, [cereales], OPTIONS));
    const caisse = await getCaisse(db, cereales);
    // 7 opérations on rows 8–14: Total on row 15.
    expect(cellules.C15.texte).toBe('Total');
    expect(cellules.F15).toEqual(expect.objectContaining({ formule: 'SUM(F8:F14)', valeur: millimesEnDecimal(caisse!.totalEntreesMillimes) }));
    expect(cellules.G15).toEqual(expect.objectContaining({ formule: 'SUM(G8:G14)', valeur: millimesEnDecimal(caisse!.totalDepensesMillimes) }));
    expect(cellules.H15).toEqual(expect.objectContaining({ formule: 'F15-G15', valeur: '3500' }));
  });

  it('adds his "Répartition des dépenses", largest first, with exact formulas', async () => {
    const { cereales } = await remplirFerme(db);
    const [{ cellules }] = lire(await classeurCaisses(db, [cereales], OPTIONS));
    // Three empty rows after the Total.
    expect(cellules.C19.texte).toBe('Répartition des dépenses');
    expect(cellules.D19.texte).toBe('Montant');
    const lignes = [20, 21, 22, 23, 24].map((ligne) => [cellules[`C${ligne}`].texte, cellules[`D${ligne}`].valeur]);
    expect(lignes).toEqual([
      ['Location', '31000'],
      ['Mazout', '4000'],
      ['Divers', '950'],
      ['Sans rubrique', '500'],
      ['Manœuvre', '50'],
    ]);
    expect(cellules.D20.formule).toBe('SUMPRODUCT(EXACT(D8:D14,"Location")*G8:G14)');
    expect(cellules.D23.formule).toBe('SUMPRODUCT((D8:D14="")*G8:G14)');
    expect(cellules.C25.texte).toBe('Total');
    expect(cellules.D25).toEqual(expect.objectContaining({ formule: 'SUM(D20:D24)', valeur: '36500' }));
  });

  it('quotes a rubrique name inside its formula', async () => {
    const caisse = await createCaisse(db, { nom: 'Spéciale' });
    const bizarre = await createRubrique(db, { nom: 'Ma*out "x" ~?', sens: 'depense' });
    await createTransaction(db, caisse, { date: '2026-01-02', designation: 'y', rubriqueId: bizarre, depenseMillimes: 7_125 });
    const [{ cellules }] = lire(await classeurCaisses(db, [caisse], OPTIONS));
    expect(cellules.C8.texte).toBe('y');
    expect(cellules.D14).toEqual(
      expect.objectContaining({ formule: 'SUMPRODUCT(EXACT(D8:D8,"Ma*out ""x"" ~?")*G8:G8)', valeur: '7.125' }),
    );
  });

  it('writes a memo line, an apporteur and a note where his Caisse sheet had them', async () => {
    const caisse = await createCaisse(db, { nom: 'Alimentation caisse', description: 'remarque : saison 2025-2026' });
    await createTransaction(db, caisse, { date: '2026-01-02', designation: 'alimentation', entreeMillimes: 950_000, apporteur: 'association', note: 'espece' });
    await createTransaction(db, caisse, { date: '2026-01-03', designation: 'à noter' });
    const [{ cellules }] = lire(await classeurCaisses(db, [caisse], OPTIONS));
    expect(cellules.B3.texte).toBe('ALIMENTATION CAISSE — DÉPENSES ET RECETTES');
    expect(cellules.C6.texte).toBe('remarque : saison 2025-2026');
    expect(cellules.E8.texte).toBe('association');
    expect(cellules.I8.texte).toBe('espece');
    expect(cellules.F9.valeur).toBeUndefined();
    expect(cellules.G9.valeur).toBeUndefined();
    expect(cellules.H9).toMatchObject({ formule: 'F9-G9+H8', valeur: '950' });
    // Only entrées: no répartition des dépenses.
    expect(Object.values(cellules).some((c) => c.texte === 'Répartition des dépenses')).toBe(false);
  });

  it('keeps an empty caisse readable: header and a Total of zero, no formula over no rows', async () => {
    const { vide } = await remplirFerme(db);
    const [{ cellules }] = lire(await classeurCaisses(db, [vide], OPTIONS));
    expect(cellules.E5.texte).toBe('Aucune opération · exporté le 28/09/2026');
    expect(cellules.H7.texte).toBe('Solde');
    expect(cellules.C8.texte).toBe('Total');
    expect(cellules.F8).toEqual(expect.objectContaining({ valeur: '0' }));
    expect(cellules.H8.formule).toBeUndefined();
    expect(Object.values(cellules).some((c) => c.texte === 'Répartition des dépenses')).toBe(false);
  });

  it('refuses when no caisse is left to export', async () => {
    await expect(classeurCaisses(db, [9_999], OPTIONS)).rejects.toThrow('Aucune caisse à exporter');
  });
});

describe('la caisse globale', () => {
  const dt = (n: number) => n * 1000;

  it('carries the analysis of his "Alimentation caisse" sheet under its table, with his words', async () => {
    const globale = await createCaisse(db, { nom: 'Alimentation caisse', globale: true });
    const cereales = await createCaisse(db, { nom: 'Céréales' });
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    const sgr = await createCaisse(db, { nom: 'SGR', aPart: true });
    const jour = { date: '2026-10-01', designation: 'x' };
    await createTransaction(db, globale, { ...jour, designation: 'alimentation', entreeMillimes: dt(85_520), apporteur: 'association' });
    await createTransaction(db, globale, { ...jour, designation: 'alimentation', entreeMillimes: dt(52_430), apporteur: 'association' });
    await createTransaction(db, cereales, { ...jour, depenseMillimes: dt(33_474) });
    await createTransaction(db, vignes, { ...jour, depenseMillimes: dt(31_170) });
    await createTransaction(db, sgr, { ...jour, depenseMillimes: dt(7_204) });
    await setAssocies(db, ['Amine Chtourou', 'Abouda Chtourou']);

    const [feuille] = lire(await classeurCaisses(db, [globale], OPTIONS));
    // A label in column C → the cell to its right (column D) and the cell itself.
    const ligne = (libelle: string) => {
      const ref = Object.keys(feuille.cellules).find((r) => r.startsWith('C') && feuille.cellules[r].texte === libelle);
      expect(ref).toBeDefined();
      return { d: feuille.cellules[`D${(ref as string).slice(1)}`], ligne: (ref as string).slice(1) };
    };

    expect(ligne('association').d.valeur).toBe('137950');
    expect(ligne('DEPENSES CÉRÉALES').d.valeur).toBe('33474');
    expect(ligne('DEPENSES VIGNES').d.valeur).toBe('31170');
    expect(ligne('TOTAL').d).toMatchObject({ valeur: '64644', formule: expect.stringMatching(/^SUM\(D\d+:D\d+\)$/) });
    expect(ligne('reste')).toMatchObject({ d: { valeur: '73306', formule: expect.stringMatching(/^D\d+-D\d+$/) } });
    expect(ligne('CAISSE  SGR').d.valeur).toBe('7204');
    expect(ligne('TOTAL CAISSES').d.valeur).toBe('66102');
    expect(ligne('Part de Amine Chtourou').d.valeur).toBe('0');
    const amine = ligne('Part de Amine Chtourou').ligne;
    expect(feuille.cellules[`E${amine}`]).toMatchObject({ valeur: '36653', formule: expect.stringMatching(/^D\d+\/2$/) });
    expect(feuille.cellules[`F${amine}`]).toMatchObject({ valeur: '36653', formule: `SUM(D${amine}:E${amine})` });
    expect(feuille.cellules[`H${amine}`].valeur).toBe('36653');
    expect(ligne('Solde recette apres remboursement').d.valeur).toBe('137950');
    expect(ligne('Bénéfices').d.valeur).toBe('73306');
  });

  it('leaves the other caisses\' sheets without any analysis', async () => {
    const globale = await createCaisse(db, { nom: 'Alimentation caisse', globale: true });
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    await createTransaction(db, vignes, { date: '2026-10-01', designation: 'x', depenseMillimes: 1000 });
    const feuilles = lire(await classeurCaisses(db, [globale, vignes], OPTIONS));
    const texte = (f: (typeof feuilles)[number]) => Object.values(f.cellules).map((c) => c.texte);
    expect(texte(feuilles[0])).toContain('Alimentation Caisse');
    expect(texte(feuilles[1])).not.toContain('Alimentation Caisse');
  });
});
