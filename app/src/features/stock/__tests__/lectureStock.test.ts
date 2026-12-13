import { readFileSync } from 'fs';
import { join } from 'path';

import { apercuImportStock, importerStock } from '../../../db/importStock';
import { listStock } from '../../../db/stock';
import { normalizeLabel } from '../../../db/seed/rubriques';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { lireClasseur, type ClasseurLu, type ValeurCellule } from '../../../utils/xlsxLecture';
import { lireStock } from '../lectureStock';
import attendu from './stockAttendu.json';

// His real stock workbook (reference/). stockAttendu.json was computed from
// the same sheet by separate code (openpyxl), not by the app's reader.
const REFERENCE = join(__dirname, '../../../../../reference/stock_organise.xlsx');
const lu = () => lireStock(lireClasseur(new Uint8Array(readFileSync(REFERENCE))))!;

describe('reading his stock workbook', () => {
  it('reads the movements, not the Stock actuel sheet', () => {
    const { lignes } = lu();
    expect(lignes).toHaveLength(attendu.nbMouvements);
    expect(new Set(lignes.map((ligne) => ligne.site))).toEqual(new Set(['Borj Touta', 'Mehrine']));
    expect(lignes.filter((ligne) => ligne.sens === 'sortie')).toHaveLength(8);
    // Entree and Entrée are the same sens.
    expect(lignes.filter((ligne) => ligne.sens === 'entree')).toHaveLength(148);
  });

  it('reads the quantity typed as text, and takes the Note column as the unit', () => {
    const spinobest = lu().lignes.find((ligne) => ligne.produit === 'spinobest' && ligne.site === 'Borj Touta');
    expect(spinobest).toMatchObject({ date: '2026-10-04', quantiteMilli: 600, unite: 'l', note: null });
    expect(lu().lignes.find((ligne) => ligne.produit === 'frugico')).toMatchObject({ quantiteMilli: 25_000, unite: 'l' });
  });

  it('shows the row without a date instead of guessing one, and the product counted in two units', () => {
    const { ignorees, remarques } = lu();
    expect(ignorees).toEqual([{ ligneExcel: attendu.lignesIgnorees[0], texte: 'zinche — Borj Touta', raison: 'date manquante ou illisible' }]);
    expect(remarques).toEqual(["« mastor » est compté en l et kg : l'unité l est gardée, vérifiez ses quantités."]);
  });

  it('finds nothing in a workbook without a movements table', () => {
    const sansMouvements: ClasseurLu = {
      date1904: false,
      feuilles: [{ nom: 'Autre', lignes: new Map([[1, new Map<number, ValeurCellule>([[1, 'Produit'], [2, 'Prix']])]]) }],
    };
    expect(lireStock(sansMouvements)).toBeNull();
  });
});

describe('importing it', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createMigratedTestDb();
  });
  afterEach(() => db.close());

  it('gives the stock of every product and site that the separate computation gives', async () => {
    const resultat = await importerStock(db, lu().lignes);
    expect(resultat).toEqual({ nbImportes: attendu.nbMouvements, nbDoublons: 0, nbProduitsCrees: 97, nbSitesCrees: 2 });

    const stock = await listStock(db);
    expect(stock).toHaveLength(Object.keys(attendu.stock).length);
    for (const produit of stock) {
      const attenduParSite = (attendu.stock as Record<string, Record<string, number>>)[normalizeLabel(produit.nom)];
      expect(Object.fromEntries(produit.parSite.map((site) => [normalizeLabel(site.siteNom), site.milli]))).toEqual(attenduParSite);
      expect(produit.totalMilli).toBe(Object.values(attenduParSite).reduce((somme, milli) => somme + milli, 0));
    }
  });

  it('previews without writing, and warns about the sortie that has no entrée before it', async () => {
    const plan = await apercuImportStock(db, lu().lignes);
    expect(plan.aEcrire).toHaveLength(attendu.nbMouvements);
    expect(plan.produitsNouveaux).toHaveLength(97);
    expect(plan.negatifs).toEqual([{ produit: 'tripsol', site: 'Borj Touta', milli: -1500, unite: 'l' }]);
    expect(await listStock(db)).toEqual([]);
  });

  it('adds only what is new when the same workbook is imported again', async () => {
    await importerStock(db, lu().lignes);
    const resultat = await importerStock(db, lu().lignes);
    expect(resultat).toEqual({ nbImportes: 0, nbDoublons: attendu.nbMouvements, nbProduitsCrees: 0, nbSitesCrees: 0 });
    expect((await listStock(db)).reduce((somme, produit) => somme + produit.nbMouvements, 0)).toBe(attendu.nbMouvements);
  });
});
