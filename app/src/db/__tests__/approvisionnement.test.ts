import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import {
  createApprovisionnement,
  deleteApprovisionnement,
  getApprovisionnement,
  getSourceTotals,
  insertApprovisionnement,
  listApprovisionnements,
  listFournisseurs,
  listProduits,
  updateApprovisionnement,
  type ApprovisionnementInput,
} from '../approvisionnement';
import { createCaisse, deleteCaisse, listCaisses } from '../caisses';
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

  it('records a purchase with its bon de livraison, entirely à crédit (R27)', async () => {
    const id = await createApprovisionnement(db, { ...mazout, dateEcheance: '2026-10-10' });

    expect(await listApprovisionnements(db, 'externe')).toEqual([
      expect.objectContaining({
        id,
        produit: 'Mazout',
        quantite: 200,
        unite: 'L',
        valeurMillimes: 1_200_500,
        numBonLivraison: 'BL-4471',
        fournisseurNom: 'Station Agil Borj Touta',
        montantCreditMillimes: 1_200_500,
        creditId: expect.any(Number),
      }),
    ]);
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

  it('needs the fournisseur who gives credit', async () => {
    await expect(createApprovisionnement(db, { ...mazout, fournisseurNom: null })).rejects.toThrow('Indiquez le fournisseur qui fait crédit.');
    await expect(createApprovisionnement(db, { ...mazout, fournisseurNom: '  ' })).rejects.toThrow(DomainError);
    expect(await listApprovisionnements(db, 'externe')).toEqual([]);
  });

  it('never writes in a caisse: no dépense, no solde moved', async () => {
    await db.runAsync("INSERT INTO caisses (nom, created_at) VALUES ('Vigne', '2026-10-29')", []);
    await createApprovisionnement(db, { ...mazout, source: 'interne' });

    expect(await db.getAllAsync('SELECT * FROM transactions', [])).toEqual([]);
    expect((await listCaisses(db)).map((c) => c.soldeMillimes)).toEqual([0]);
    expect(await db.getFirstAsync('SELECT caisse_id FROM approvisionnements', [])).toEqual({ caisse_id: null });
  });

  it('refuses a purchase without a product', async () => {
    await expect(createApprovisionnement(db, { ...mazout, produit: ' ' })).rejects.toThrow(DomainError);
  });

  it('keeps "de notre société" and "hors société" in separate lists', async () => {
    await createApprovisionnement(db, mazout);
    await createApprovisionnement(db, { ...mazout, source: 'interne', produit: 'Paille' });

    expect((await listApprovisionnements(db, 'interne')).map((a) => a.produit)).toEqual(['Paille']);
    expect((await listApprovisionnements(db, 'externe')).map((a) => a.produit)).toEqual(['Mazout']);
  });

  it('reuses a fournisseur typed again with another case', async () => {
    await createApprovisionnement(db, mazout);
    await createApprovisionnement(db, { ...mazout, fournisseurNom: 'STATION AGIL BORJ TOUTA' });

    expect((await listFournisseurs(db)).map((f) => f.nom)).toEqual(['Station Agil Borj Touta']);
  });

  it('keeps the credit in step when the purchase is edited, and protects repayments', async () => {
    const id = await createApprovisionnement(db, { ...mazout, valeurMillimes: 1000 * DT });
    const [credit] = await listCredits(db);
    await recordPaiement(db, credit.id, { date: '2026-09-20', montantMillimes: 400 * DT });

    await updateApprovisionnement(db, id, { ...mazout, valeurMillimes: 600 * DT });

    expect((await listCredits(db))[0]).toMatchObject({ montantTotalMillimes: 600 * DT, statut: 'partiel' });
    await expect(updateApprovisionnement(db, id, { ...mazout, valeurMillimes: 300 * DT })).rejects.toThrow(DomainError);
    expect((await listCredits(db))[0]).toMatchObject({ montantTotalMillimes: 600 * DT });
  });

  describe('an achat written before R27 and already paid', () => {
    it('stays comptant when edited, even without a fournisseur: no debt is invented', async () => {
      const id = await insertApprovisionnement(db, { ...mazout, fournisseurNom: null }, 0);

      await updateApprovisionnement(db, id, { ...mazout, fournisseurNom: null, produit: 'Gasoil', valeurMillimes: 900 * DT });

      expect(await getApprovisionnement(db, id)).toMatchObject({ produit: 'Gasoil', valeurMillimes: 900 * DT, montantCreditMillimes: 0, creditId: null });
      expect(await listCredits(db)).toEqual([]);
    });

    it('keeps the part it still owes, never more than before, when edited', async () => {
      const id = await insertApprovisionnement(db, mazout, 700 * DT);

      await updateApprovisionnement(db, id, { ...mazout, valeurMillimes: 3000 * DT });
      expect(await getApprovisionnement(db, id)).toMatchObject({ valeurMillimes: 3000 * DT, montantCreditMillimes: 700 * DT });
      await updateApprovisionnement(db, id, { ...mazout, valeurMillimes: 500 * DT });
      expect(await getApprovisionnement(db, id)).toMatchObject({ valeurMillimes: 500 * DT, montantCreditMillimes: 500 * DT });
    });
  });

  it('deletes a purchase and its unpaid credit together', async () => {
    const id = await createApprovisionnement(db, mazout);

    await deleteApprovisionnement(db, id);

    expect(await listApprovisionnements(db, 'externe')).toEqual([]);
    expect(await listCredits(db)).toEqual([]);
  });

  it('does not leave a stray credit behind when editing a purchase that no longer exists', async () => {
    const id = await createApprovisionnement(db, mazout);
    await deleteApprovisionnement(db, id);

    await expect(updateApprovisionnement(db, id, mazout)).rejects.toThrow();
    expect(await listCredits(db)).toEqual([]);
  });

  const count = async (table: string) =>
    (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`, []))!.n;

  it('deletes a purchase with its credit and the repayments already made, and returns its photo', async () => {
    const id = await createApprovisionnement(db, {
      ...mazout,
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
      valeurMillimes: 1000 * DT,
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
      valeurMillimes: 1000 * DT,
      numBonLivraison: 'BL-4471',
      fournisseurId: expect.any(Number),
      fournisseurNom: 'Station Agil Borj Touta',
      caisseId: null,
      caisseNom: null,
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
    });
    expect(await getApprovisionnement(db, 999)).toBeNull();
  });

  it('totals each side: value bought, still owed and number of purchases', async () => {
    await createApprovisionnement(db, mazout);
    await insertApprovisionnement(db, { ...mazout, valeurMillimes: 3000 * DT }, 2000 * DT);
    await insertApprovisionnement(db, { ...mazout, source: 'interne', valeurMillimes: 500 * DT, fournisseurNom: null }, 0);

    expect(await getSourceTotals(db, 'externe')).toEqual({
      totalMillimes: 1_200_500 + 3000 * DT,
      resteACreditMillimes: 1_200_500 + 2000 * DT,
      nbAchats: 2,
    });
    expect(await getSourceTotals(db, 'interne')).toEqual({ totalMillimes: 500 * DT, resteACreditMillimes: 0, nbAchats: 1 });
  });

  describe('link to a caisse (R31): a label, never a payment', () => {
    const soldes = async () => (await listCaisses(db)).map((c) => [c.nom, c.nbOperations, c.soldeMillimes]);

    it('shows the caisse on the achat and leaves the caisse, and the credit, exactly as they were', async () => {
      const vignes = await createCaisse(db, { nom: 'Vignes' });
      const avant = await soldes();

      const id = await createApprovisionnement(db, { ...mazout, caisseId: vignes });

      expect(await getApprovisionnement(db, id)).toMatchObject({
        caisseId: vignes,
        caisseNom: 'Vignes',
        montantCreditMillimes: 1_200_500,
        creditId: expect.any(Number),
      });
      expect(await soldes()).toEqual(avant);
      expect((await listApprovisionnements(db, 'externe')).map((a) => a.caisseNom)).toEqual(['Vignes']);
    });

    it('can be changed or removed later, still without touching a caisse', async () => {
      const vignes = await createCaisse(db, { nom: 'Vignes' });
      const cereales = await createCaisse(db, { nom: 'Céréales' });
      const id = await createApprovisionnement(db, { ...mazout, caisseId: vignes });
      const avant = await soldes();

      await updateApprovisionnement(db, id, { ...mazout, caisseId: cereales });
      expect(await getApprovisionnement(db, id)).toMatchObject({ caisseId: cereales, caisseNom: 'Céréales' });

      await updateApprovisionnement(db, id, mazout);
      expect(await getApprovisionnement(db, id)).toMatchObject({ caisseId: null, caisseNom: null, montantCreditMillimes: 1_200_500 });
      expect(await soldes()).toEqual(avant);
    });

    it('refuses a caisse that does not exist', async () => {
      await expect(createApprovisionnement(db, { ...mazout, caisseId: 999 })).rejects.toThrow(DomainError);
      expect(await listApprovisionnements(db, 'externe')).toEqual([]);
    });

    it('deleting the caisse keeps the achat and its credit, unlinked', async () => {
      const vignes = await createCaisse(db, { nom: 'Vignes' });
      const id = await createApprovisionnement(db, { ...mazout, caisseId: vignes });

      await deleteCaisse(db, vignes);

      expect(await getApprovisionnement(db, id)).toMatchObject({ caisseId: null, caisseNom: null, montantCreditMillimes: 1_200_500 });
      expect(await db.getAllAsync('PRAGMA foreign_key_check', [])).toEqual([]);
    });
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

      // Only an achat already paid before R27 can lose its supplier.
      const paye = await insertApprovisionnement(db, mazout, 0);
      await updateApprovisionnement(db, paye, { ...mazout, fournisseurNom: null });
      await deleteApprovisionnement(db, id);

      expect(await fournisseurNoms()).toEqual([]);
    });
  });
});
