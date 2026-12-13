import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { DomainError } from '../errors';
import {
  createMouvement,
  createProduit,
  deleteMouvement,
  deleteProduit,
  getProduitsRecents,
  getStockProduit,
  listMouvements,
  listSitesStock,
  listStock,
  trouverOuCreerSite,
  updateMouvement,
  updateProduit,
} from '../stock';

describe('stock', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createMigratedTestDb();
  });
  afterEach(() => db.close());

  const mouvement = (produitId: number, siteId: number, sens: 'entree' | 'sortie', quantiteMilli: number, date = '2026-10-04') =>
    createMouvement(db, { produitId, siteId, date, sens, quantiteMilli });

  it('adds up entrées and sorties per site, exactly', async () => {
    const venol = await createProduit(db, { nom: 'venol', unite: 'l' });
    const mehrine = await trouverOuCreerSite(db, 'Mehrine');
    const borj = await trouverOuCreerSite(db, 'Borj Touta');
    await mouvement(venol, mehrine, 'entree', 118_000);
    await mouvement(venol, borj, 'entree', 12_750);
    await mouvement(venol, borj, 'entree', 100);
    await mouvement(venol, borj, 'sortie', 5_550);

    expect(await getStockProduit(db, venol)).toEqual({
      id: venol,
      nom: 'venol',
      unite: 'l',
      totalMilli: 125_300,
      parSite: [
        { siteId: borj, siteNom: 'Borj Touta', milli: 7_300 },
        { siteId: mehrine, siteNom: 'Mehrine', milli: 118_000 },
      ],
      nbMouvements: 4,
    });
  });

  it('lets a stock go negative and keeps a product with no movement at zero', async () => {
    const tripsol = await createProduit(db, { nom: 'tripsol', unite: 'l' });
    const vide = await createProduit(db, { nom: 'agrical', unite: 'kg' });
    const borj = await trouverOuCreerSite(db, 'Borj Touta');
    await mouvement(tripsol, borj, 'entree', 4_500);
    await mouvement(tripsol, borj, 'sortie', 6_000);

    const stock = await listStock(db);
    expect(stock.map((p) => [p.nom, p.totalMilli, p.nbMouvements])).toEqual([
      ['agrical', 0, 0],
      ['tripsol', -1_500, 2],
    ]);
    expect(stock[0].id).toBe(vide);
    expect(stock[0].parSite).toEqual([]);
  });

  it('recomputes the stock when a movement is edited or deleted', async () => {
    const produit = await createProduit(db, { nom: 'soufre', unite: 'kg' });
    const site = await trouverOuCreerSite(db, 'Mehrine');
    const entree = await mouvement(produit, site, 'entree', 740_000);
    const sortie = await mouvement(produit, site, 'sortie', 30_000);
    await updateMouvement(db, sortie, { produitId: produit, siteId: site, date: '2026-10-06', sens: 'sortie', quantiteMilli: 40_000, note: 'traitement' });
    expect((await getStockProduit(db, produit))?.totalMilli).toBe(700_000);
    expect((await listMouvements(db, produit)).map((m) => [m.id, m.date, m.note])).toEqual([
      [sortie, '2026-10-06', 'traitement'],
      [entree, '2026-10-04', null],
    ]);
    await deleteMouvement(db, sortie);
    expect((await getStockProduit(db, produit))?.totalMilli).toBe(740_000);
  });

  it('refuses a product whose name exists, whatever the case or accents', async () => {
    const id = await createProduit(db, { nom: 'Sulfate d’ammonium' });
    await expect(createProduit(db, { nom: ' sulfate d ammonium ' })).rejects.toThrow(DomainError);
    await expect(createProduit(db, { nom: '  ' })).rejects.toThrow('Donnez un nom au produit.');
    await updateProduit(db, id, { nom: 'Sulfate d’ammonium', unite: 'kg' });
    expect((await getStockProduit(db, id))?.unite).toBe('kg');
  });

  it('lists the products moved most recently first, each once', async () => {
    const [a, b, c] = [await createProduit(db, { nom: 'a' }), await createProduit(db, { nom: 'b' }), await createProduit(db, { nom: 'c' })];
    const site = await trouverOuCreerSite(db, 'Mehrine');
    await mouvement(b, site, 'entree', 1_000);
    await mouvement(a, site, 'entree', 1_000);
    await mouvement(b, site, 'sortie', 500);
    expect(await getProduitsRecents(db)).toEqual([b, a]);
    expect(await getProduitsRecents(db, 1)).toEqual([b]);
    expect(c).toBeGreaterThan(0);
  });

  it('finds a site by name before creating one', async () => {
    const a = await trouverOuCreerSite(db, 'Borj Touta');
    expect(await trouverOuCreerSite(db, ' borj  touta')).toBe(a);
    expect(await listSitesStock(db)).toEqual([{ id: a, nom: 'Borj Touta' }]);
  });

  it('deletes a product with its movements, and refuses a bad quantity', async () => {
    const produit = await createProduit(db, { nom: 'miltop', unite: 'kg' });
    const site = await trouverOuCreerSite(db, 'Mehrine');
    await mouvement(produit, site, 'entree', 27_000);
    await expect(mouvement(produit, site, 'entree', 0)).rejects.toThrow('thousandths');
    await expect(mouvement(produit, site, 'entree', 1.5)).rejects.toThrow('thousandths');
    await deleteProduit(db, produit);
    expect(await listStock(db)).toEqual([]);
    expect(await db.getFirstAsync('SELECT id FROM mouvements_stock', [])).toBeNull();
  });
});
