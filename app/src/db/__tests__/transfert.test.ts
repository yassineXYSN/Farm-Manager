import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { DomainError } from '../errors';
import { createMouvement, createProduit, getStockProduit, listMouvements, trouverOuCreerSite } from '../stock';
import { resteAuSite, transfererStock } from '../transfert';

describe('transfert entre sites', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createMigratedTestDb();
  });
  afterEach(() => db.close());

  async function avecStock() {
    const produit = await createProduit(db, { nom: 'agrosoufre', unite: 'kg' });
    const mehrine = await trouverOuCreerSite(db, 'Mehrine');
    const borj = await trouverOuCreerSite(db, 'Borj Touta');
    await createMouvement(db, { produitId: produit, siteId: mehrine, date: '2026-10-01', sens: 'entree', quantiteMilli: 740_000 });
    return { produit, mehrine, borj };
  }

  it('moves the quantity from one site to the other and leaves the total alone', async () => {
    const { produit, mehrine, borj } = await avecStock();
    await transfererStock(db, { produitId: produit, siteSourceId: mehrine, siteDestId: borj, date: '2026-10-05', quantiteMilli: 200_000, note: 'vigne' });

    expect(await resteAuSite(db, produit, mehrine)).toBe(540_000);
    expect(await resteAuSite(db, produit, borj)).toBe(200_000);
    expect((await getStockProduit(db, produit))?.totalMilli).toBe(740_000);
    const notes = (await listMouvements(db, produit)).filter((m) => m.date === '2026-10-05').map((m) => `${m.sens}:${m.siteNom}:${m.note}`);
    expect(notes.sort()).toEqual(['entree:Borj Touta:Transfert depuis Mehrine · vigne', 'sortie:Mehrine:Transfert vers Borj Touta · vigne']);
  });

  it('refuses more than the site holds, the same site twice, and writes nothing then', async () => {
    const { produit, mehrine, borj } = await avecStock();
    const base = { produitId: produit, date: '2026-10-05' };
    await expect(transfererStock(db, { ...base, siteSourceId: mehrine, siteDestId: borj, quantiteMilli: 740_001 })).rejects.toThrow(DomainError);
    await expect(transfererStock(db, { ...base, siteSourceId: mehrine, siteDestId: mehrine, quantiteMilli: 1_000 })).rejects.toThrow(DomainError);
    expect(await listMouvements(db, produit)).toHaveLength(1);
  });
});
