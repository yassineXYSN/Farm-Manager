import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import {
  createApprovisionnement,
  deleteApprovisionnement,
  getApprovisionnement,
  getSourceTotals,
  listApprovisionnements,
  listFournisseurs,
  listProduits,
  updateApprovisionnement,
  type ApprovisionnementInput,
} from '../approvisionnement';
import { listCredits, recordPaiement } from '../credits';
import { DomainError } from '../errors';

const DT = 1000;

const mazout: ApprovisionnementInput = {
  source: 'externe',
  date: '2026-09-10',
  produit: 'Mazout',
  quantite: 200,
  unite: 'L',
  valeurMillimes: 1_200_500,
  numBonLivraison: 'BL-4471',
  fournisseurNom: 'Station Agil Borj Touta',
};

describe('approvisionnement', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await createMigratedTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('records a cash purchase with its bon de livraison and no credit', async () => {
    const id = await createApprovisionnement(db, mazout);

    expect(await listApprovisionnements(db, 'externe')).toEqual([
      expect.objectContaining({
        id,
        produit: 'Mazout',
        quantite: 200,
        unite: 'L',
        valeurMillimes: 1_200_500,
        numBonLivraison: 'BL-4471',
        fournisseurNom: 'Station Agil Borj Touta',
        montantCreditMillimes: 0,
        creditId: null,
      }),
    ]);
    expect(await listCredits(db)).toEqual([]);
  });

  it('opens a supplier credit for a purchase fully à crédit', async () => {
    const id = await createApprovisionnement(db, { ...mazout, montantCreditMillimes: mazout.valeurMillimes, dateEcheance: '2026-10-10' });

    expect(await listCredits(db)).toEqual([
      expect.objectContaining({
        type: 'fournisseur',
        contrepartieNom: 'Station Agil Borj Touta',
        sourceType: 'approvisionnement',
        sourceId: id,
        montantTotalMillimes: 1_200_500,
        dateEcheance: '2026-10-10',
      }),
    ]);
  });

  it('supports a partial credit: an amount paid up front, the rest owed', async () => {
    await createApprovisionnement(db, { ...mazout, montantCreditMillimes: 700 * DT });

    expect((await listCredits(db))[0].montantTotalMillimes).toBe(700 * DT);
  });

  it('needs a fournisseur to buy on credit', async () => {
    await expect(
      createApprovisionnement(db, { ...mazout, fournisseurNom: null, montantCreditMillimes: 1 }),
    ).rejects.toThrow(DomainError);
  });

  it('refuses a credit larger than the purchase', async () => {
    await expect(
      createApprovisionnement(db, { ...mazout, montantCreditMillimes: mazout.valeurMillimes + 1 }),
    ).rejects.toThrow(DomainError);
  });

  it('refuses a purchase without a product', async () => {
    await expect(createApprovisionnement(db, { ...mazout, produit: ' ' })).rejects.toThrow(DomainError);
  });

  it('keeps "de notre société" and "hors société" in separate lists', async () => {
    await createApprovisionnement(db, mazout);
    await createApprovisionnement(db, { ...mazout, source: 'interne', produit: 'Paille', fournisseurNom: null });

    expect((await listApprovisionnements(db, 'interne')).map((a) => a.produit)).toEqual(['Paille']);
    expect((await listApprovisionnements(db, 'externe')).map((a) => a.produit)).toEqual(['Mazout']);
  });

  it('reuses a fournisseur typed again with another case', async () => {
    await createApprovisionnement(db, mazout);
    await createApprovisionnement(db, { ...mazout, fournisseurNom: 'STATION AGIL BORJ TOUTA' });

    expect((await listFournisseurs(db)).map((f) => f.nom)).toEqual(['Station Agil Borj Touta']);
  });

  it('keeps the credit in step when the purchase is edited, and protects repayments', async () => {
    const id = await createApprovisionnement(db, { ...mazout, montantCreditMillimes: 1000 * DT });
    const [credit] = await listCredits(db);
    await recordPaiement(db, credit.id, { date: '2026-09-20', montantMillimes: 400 * DT });

    await updateApprovisionnement(db, id, { ...mazout, montantCreditMillimes: 600 * DT });

    expect((await listCredits(db))[0]).toMatchObject({ montantTotalMillimes: 600 * DT, statut: 'partiel' });
    await expect(updateApprovisionnement(db, id, { ...mazout, montantCreditMillimes: 0 })).rejects.toThrow(DomainError);
  });

  it('deletes a purchase and its unpaid credit together', async () => {
    const id = await createApprovisionnement(db, { ...mazout, montantCreditMillimes: 1000 * DT });

    await deleteApprovisionnement(db, id);

    expect(await listApprovisionnements(db, 'externe')).toEqual([]);
    expect(await listCredits(db)).toEqual([]);
  });

  it('does not leave a stray credit behind when editing a purchase that no longer exists', async () => {
    const id = await createApprovisionnement(db, mazout);
    await deleteApprovisionnement(db, id);

    await expect(updateApprovisionnement(db, id, { ...mazout, montantCreditMillimes: 1000 * DT })).rejects.toThrow();
    expect(await listCredits(db)).toEqual([]);
  });

  const count = async (table: string) =>
    (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`, []))!.n;

  it('deletes a purchase with its credit and the repayments already made, and returns its photo', async () => {
    const id = await createApprovisionnement(db, {
      ...mazout,
      montantCreditMillimes: 1000 * DT,
      photoUri: 'file:///docs/photos/bl.jpg',
    });
    const [credit] = await listCredits(db);
    await recordPaiement(db, credit.id, { date: '2026-09-20', montantMillimes: 400 * DT });

    expect(await deleteApprovisionnement(db, id)).toBe('file:///docs/photos/bl.jpg');

    expect([await count('approvisionnements'), await count('credits'), await count('paiements_credit')]).toEqual([0, 0, 0]);
    expect(await deleteApprovisionnement(db, id)).toBeNull();
  });

  it('reads one purchase with its credit details for editing', async () => {
    const id = await createApprovisionnement(db, {
      ...mazout,
      montantCreditMillimes: 1000 * DT,
      dateEcheance: '2026-10-10',
      note: 'livré au dépôt',
    });
    const [credit] = await listCredits(db);
    await recordPaiement(db, credit.id, { date: '2026-09-20', montantMillimes: 400 * DT });

    expect(await getApprovisionnement(db, id)).toEqual({
      id,
      source: 'externe',
      date: '2026-09-10',
      produit: 'Mazout',
      quantite: 200,
      unite: 'L',
      valeurMillimes: 1_200_500,
      numBonLivraison: 'BL-4471',
      fournisseurId: expect.any(Number),
      fournisseurNom: 'Station Agil Borj Touta',
      montantCreditMillimes: 1000 * DT,
      creditId: credit.id,
      creditStatut: 'partiel',
      creditResteMillimes: 600 * DT,
      creditPayeMillimes: 400 * DT,
      creditDateEcheance: '2026-10-10',
      nbRemboursements: 1,
      photoUri: null,
      ocrRawText: null,
      note: 'livré au dépôt',
      caisseId: null,
      caisseNom: null,
      depenseId: null,
      depenseRubriqueId: null,
    });
    expect(await getApprovisionnement(db, 999)).toBeNull();
  });

  it('totals each side: value bought, still owed and number of purchases', async () => {
    await createApprovisionnement(db, mazout);
    await createApprovisionnement(db, { ...mazout, valeurMillimes: 3000 * DT, montantCreditMillimes: 2000 * DT });
    await createApprovisionnement(db, { ...mazout, source: 'interne', valeurMillimes: 500 * DT, fournisseurNom: null });

    expect(await getSourceTotals(db, 'externe')).toEqual({
      totalMillimes: 1_200_500 + 3000 * DT,
      resteACreditMillimes: 2000 * DT,
      nbAchats: 2,
    });
    expect(await getSourceTotals(db, 'interne')).toEqual({ totalMillimes: 500 * DT, resteACreditMillimes: 0, nbAchats: 1 });
  });

  it('suggests the products already bought, each once, the most recent first', async () => {
    await createApprovisionnement(db, { ...mazout, produit: 'Engrais' });
    await createApprovisionnement(db, { ...mazout, produit: 'mazout' });
    await createApprovisionnement(db, { ...mazout, produit: 'Semences' });
    await createApprovisionnement(db, { ...mazout, produit: 'Mazout' });

    expect(await listProduits(db)).toEqual(['Mazout', 'Semences', 'Engrais']);
  });

  describe('suppliers left without any purchase (decision R7)', () => {
    const fournisseurNoms = async () => (await listFournisseurs(db)).map((f) => f.nom);

    it('forgets a supplier once their last purchase is deleted', async () => {
      const id = await createApprovisionnement(db, { ...mazout, fournisseurNom: 'Staton Agil' });

      await deleteApprovisionnement(db, id);

      expect(await fournisseurNoms()).toEqual([]);
    });

    it('keeps a supplier who still has another purchase', async () => {
      const first = await createApprovisionnement(db, mazout);
      await createApprovisionnement(db, mazout);

      await deleteApprovisionnement(db, first);

      expect(await fournisseurNoms()).toEqual(['Station Agil Borj Touta']);
    });

    it('forgets the supplier of a purchase changed to another one, or to none', async () => {
      const id = await createApprovisionnement(db, { ...mazout, fournisseurNom: 'Staton Agil' });
      await updateApprovisionnement(db, id, mazout);
      expect(await fournisseurNoms()).toEqual(['Station Agil Borj Touta']);

      await updateApprovisionnement(db, id, { ...mazout, fournisseurNom: null });

      expect(await fournisseurNoms()).toEqual([]);
    });
  });
});
