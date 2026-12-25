import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { formatDinars } from '../../utils/currency';
import { getCredit, listCredits, recordPaiement } from '../credits';
import { DomainError } from '../errors';
import {
  createSite,
  createVente,
  deleteSite,
  deleteVente,
  getSite,
  getSiteTotals,
  getVente,
  listClients,
  listSites,
  listVentes,
  updateVente,
} from '../ventes';

const DT = 1000;

describe('ventes', () => {
  let db: TestDb;
  let mehrine: number;

  beforeEach(async () => {
    db = await createMigratedTestDb();
    mehrine = await createSite(db, 'Mehrine');
  });

  afterEach(() => {
    db.close();
  });

  const count = async (table: string) =>
    (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`, []))!.n;

  it('records a cash sale without opening a credit', async () => {
    await createVente(db, mehrine, { date: '2026-08-13', montantMillimes: 1500 * DT });

    expect(await listCredits(db)).toEqual([]);
  });

  it('opens a client credit for the unpaid part of a sale', async () => {
    const vente = await createVente(db, mehrine, {
      date: '2026-08-17',
      montantMillimes: 4110 * DT,
      montantCreditMillimes: 1100 * DT,
      clientNom: 'Chedly Mabrouk',
      dateEcheance: '2026-09-17',
    });

    expect(await listCredits(db)).toEqual([
      expect.objectContaining({
        type: 'client',
        contrepartieNom: 'Chedly Mabrouk',
        sourceType: 'vente',
        sourceId: vente,
        montantTotalMillimes: 1100 * DT,
        montantPayeMillimes: 0,
        resteMillimes: 1100 * DT,
        dateCreation: '2026-08-17',
        dateEcheance: '2026-09-17',
        statut: 'ouvert',
      }),
    ]);
  });

  it('needs a client name to sell on credit', async () => {
    await expect(
      createVente(db, mehrine, { date: '2026-08-22', montantMillimes: 1700 * DT, montantCreditMillimes: 1700 * DT }),
    ).rejects.toThrow(DomainError);
  });

  it('refuses a credit larger than the sale', async () => {
    await expect(
      createVente(db, mehrine, {
        date: '2026-08-22',
        montantMillimes: 100 * DT,
        montantCreditMillimes: 101 * DT,
        clientNom: 'Karim',
      }),
    ).rejects.toThrow(DomainError);
  });

  it('refuses a sale of zero dinars', async () => {
    await expect(createVente(db, mehrine, { date: '2026-08-22', montantMillimes: 0 })).rejects.toThrow(DomainError);
  });

  it('recognizes a returning client whatever the spelling case', async () => {
    const credit = { montantMillimes: 10 * DT, montantCreditMillimes: 10 * DT };
    await createVente(db, mehrine, { date: '2026-08-17', ...credit, clientNom: 'Karim' });
    await createVente(db, mehrine, { date: '2026-08-22', ...credit, clientNom: ' karim ' });

    expect((await listClients(db)).map((client) => client.nom)).toEqual(['Karim']);
  });

  it('keeps the linked credit in step when the sale is edited', async () => {
    const vente = await createVente(db, mehrine, {
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1700 * DT,
      clientNom: 'Karim',
    });

    await updateVente(db, vente, {
      date: '2026-08-23',
      montantMillimes: 2000 * DT,
      montantCreditMillimes: 500 * DT,
      clientNom: 'Karim',
    });

    expect(await listCredits(db)).toEqual([
      expect.objectContaining({ montantTotalMillimes: 500 * DT, dateCreation: '2026-08-23' }),
    ]);
  });

  it('closes the credit when an edit makes the sale fully paid', async () => {
    const vente = await createVente(db, mehrine, {
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1700 * DT,
      clientNom: 'Karim',
    });

    await updateVente(db, vente, { date: '2026-08-22', montantMillimes: 1700 * DT, clientNom: 'Karim' });

    expect(await listCredits(db, { includeSoldes: true })).toEqual([]);
  });

  it('protects repayments: the credit cannot drop below what was already repaid', async () => {
    const vente = await createVente(db, mehrine, {
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1700 * DT,
      clientNom: 'Karim',
    });
    const [credit] = await listCredits(db);
    await recordPaiement(db, credit.id, { date: '2026-08-27', montantMillimes: 1000 * DT });

    await expect(
      updateVente(db, vente, {
        date: '2026-08-22',
        montantMillimes: 1700 * DT,
        montantCreditMillimes: 900 * DT,
        clientNom: 'Karim',
      }),
    ).rejects.toThrow(DomainError);
    expect((await getCredit(db, credit.id))?.credit.montantTotalMillimes).toBe(1700 * DT);
  });

  it('refuses an edit that would drop a repaid credit, even to comptant', async () => {
    const vente = await createVente(db, mehrine, {
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1700 * DT,
      clientNom: 'Karim',
    });
    const [credit] = await listCredits(db);
    await recordPaiement(db, credit.id, { date: '2026-08-27', montantMillimes: 1000 * DT });

    await expect(updateVente(db, vente, { date: '2026-08-22', montantMillimes: 1700 * DT })).rejects.toThrow(
      new DomainError(
        `Des remboursements ont déjà été reçus sur ce crédit (${formatDinars(1000 * DT)}) : il ne peut plus être retiré.`,
      ),
    );
    expect(await count('paiements_credit')).toBe(1);
  });

  it('deletes a sale together with its credit and the repayments already received', async () => {
    const vente = await createVente(db, mehrine, {
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1700 * DT,
      clientNom: 'Karim',
    });
    const [credit] = await listCredits(db);
    await recordPaiement(db, credit.id, { date: '2026-08-27', montantMillimes: 1000 * DT });

    await deleteVente(db, vente);

    expect([await count('ventes'), await count('credits'), await count('paiements_credit')]).toEqual([0, 0, 0]);
  });

  it('reads one sale with its credit details for editing', async () => {
    const vente = await createVente(db, mehrine, {
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1200 * DT,
      clientNom: 'Karim',
      dateEcheance: '2026-09-30',
      note: 'raisin',
    });
    const [credit] = await listCredits(db);
    await recordPaiement(db, credit.id, { date: '2026-08-27', montantMillimes: 200 * DT });

    expect(await getVente(db, vente)).toEqual({
      id: vente,
      siteId: mehrine,
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1200 * DT,
      clientId: expect.any(Number),
      clientNom: 'Karim',
      note: 'raisin',
      creditId: credit.id,
      creditStatut: 'partiel',
      creditResteMillimes: 1000 * DT,
      creditPayeMillimes: 200 * DT,
      creditDateEcheance: '2026-09-30',
      nbRemboursements: 1,
    });
    expect(await getVente(db, 999)).toBeNull();
  });

  it('reads a cash sale with no credit details', async () => {
    const vente = await createVente(db, mehrine, { date: '2026-08-13', montantMillimes: 1500 * DT });

    expect(await getVente(db, vente)).toMatchObject({
      creditId: null,
      creditPayeMillimes: null,
      creditDateEcheance: null,
      nbRemboursements: 0,
    });
  });

  it('deletes a sale and its unpaid credit together', async () => {
    const vente = await createVente(db, mehrine, {
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1700 * DT,
      clientNom: 'Karim',
    });

    await deleteVente(db, vente);

    expect(await listVentes(db, mehrine)).toEqual([]);
    expect(await listCredits(db)).toEqual([]);
  });

  describe('site totals', () => {
    beforeEach(async () => {
      await createVente(db, mehrine, { date: '2026-08-13', montantMillimes: 1500 * DT });
      await createVente(db, mehrine, {
        date: '2026-08-22',
        montantMillimes: 1700 * DT,
        montantCreditMillimes: 1700 * DT,
        clientNom: 'Karim',
      });
      await createVente(db, mehrine, {
        date: '2026-08-25',
        montantMillimes: 4000 * DT,
        montantCreditMillimes: 1000 * DT,
        clientNom: 'Chedly Mabrouk',
      });
      const karim = (await listCredits(db)).find((credit) => credit.contrepartieNom === 'Karim');
      await recordPaiement(db, karim!.id, { date: '2026-08-27', montantMillimes: 1700 * DT, note: 'remboursement karim' });
    });

    it('counts value sold as Total ventes and cash collected, repayments included, as Total encaissé', async () => {
      expect(await getSiteTotals(db, mehrine)).toEqual({
        totalVentesMillimes: 7200 * DT,
        totalEncaisseMillimes: (1500 + 3000 + 1700) * DT,
        resteACreditMillimes: 1000 * DT,
      });
    });

    it('always satisfies Total ventes = Total encaissé + reste à crédit', async () => {
      const totals = await getSiteTotals(db, mehrine);

      expect(totals.totalVentesMillimes).toBe(totals.totalEncaisseMillimes + totals.resteACreditMillimes);
    });

    it('lists sales by date with a running Total ventes, like the "Total en dinars" column', async () => {
      expect((await listVentes(db, mehrine)).map((v) => [v.date, v.clientNom, v.totalVentesCumuleMillimes / DT])).toEqual([
        ['2026-08-13', null, 1500],
        ['2026-08-22', 'Karim', 3200],
        ['2026-08-25', 'Chedly Mabrouk', 7200],
      ]);
    });

    it('shows each sale with the state of its credit', async () => {
      const [, karim, chedly] = await listVentes(db, mehrine);

      expect(karim).toMatchObject({ creditStatut: 'solde', creditResteMillimes: 0 });
      expect(chedly).toMatchObject({ creditStatut: 'ouvert', creditResteMillimes: 1000 * DT });
    });

    it('keeps each site separate', async () => {
      const borjTouta = await createSite(db, 'Borj Touta');
      await createVente(db, borjTouta, { date: '2026-08-13', montantMillimes: 2900 * DT });

      expect(await getSiteTotals(db, borjTouta)).toEqual({
        totalVentesMillimes: 2900 * DT,
        totalEncaisseMillimes: 2900 * DT,
        resteACreditMillimes: 0,
      });
    });

    it('lists each site with what is still owed on it', async () => {
      const borjTouta = await createSite(db, 'Borj Touta');
      await createVente(db, borjTouta, { date: '2026-08-13', montantMillimes: 2900 * DT });

      expect(await listSites(db)).toEqual([
        { id: mehrine, nom: 'Mehrine', totalVentesMillimes: 7200 * DT, nbVentes: 3, resteACreditMillimes: 1000 * DT },
        { id: borjTouta, nom: 'Borj Touta', totalVentesMillimes: 2900 * DT, nbVentes: 1, resteACreditMillimes: 0 },
      ]);
    });

    it('counts what deleting the site would remove', async () => {
      expect(await getSite(db, mehrine)).toEqual({
        id: mehrine,
        nom: 'Mehrine',
        nbVentes: 3,
        nbCredits: 2,
        nbRemboursements: 1,
      });
      expect(await getSite(db, 999)).toBeNull();
    });

    it('deletes a site with its sales, their credits and repayments, and nothing of another site', async () => {
      const borjTouta = await createSite(db, 'Borj Touta');
      await createVente(db, borjTouta, {
        date: '2026-08-13',
        montantMillimes: 2900 * DT,
        montantCreditMillimes: 900 * DT,
        clientNom: 'Karim',
      });
      const [borjCredit] = (await listCredits(db)).filter((c) => c.montantTotalMillimes === 900 * DT);
      await recordPaiement(db, borjCredit.id, { date: '2026-08-20', montantMillimes: 100 * DT });

      await deleteSite(db, mehrine);

      expect((await listSites(db)).map((site) => site.nom)).toEqual(['Borj Touta']);
      expect((await listCredits(db, { includeSoldes: true })).map((c) => c.id)).toEqual([borjCredit.id]);
      expect(await count('paiements_credit')).toBe(1);
      expect(await count('ventes')).toBe(1);
    });
  });

  it('deletes a site with its sales and their unpaid credits', async () => {
    await createVente(db, mehrine, {
      date: '2026-08-22',
      montantMillimes: 1700 * DT,
      montantCreditMillimes: 1700 * DT,
      clientNom: 'Karim',
    });

    await deleteSite(db, mehrine);

    expect(await listSites(db)).toEqual([]);
    expect(await listCredits(db)).toEqual([]);
  });

  it('refuses two sites with the same name', async () => {
    await expect(createSite(db, 'MEHRINE')).rejects.toThrow(DomainError);
  });

  it('does not leave a stray credit behind when editing a sale that no longer exists', async () => {
    const vente = await createVente(db, mehrine, { date: '2026-08-13', montantMillimes: 1500 * DT });
    await deleteVente(db, vente);

    await expect(
      updateVente(db, vente, { date: '2026-08-13', montantMillimes: 1500 * DT, montantCreditMillimes: 1500 * DT, clientNom: 'Karim' }),
    ).rejects.toThrow();
    expect(await listCredits(db)).toEqual([]);
  });

  describe('clients left without any sale (decision R7)', () => {
    const clientNoms = async () => (await listClients(db)).map((client) => client.nom);
    const onCredit = (clientNom: string) => ({
      date: '2026-08-22',
      montantMillimes: 1000 * DT,
      montantCreditMillimes: 1000 * DT,
      clientNom,
    });

    it('forgets a client once their last sale is deleted', async () => {
      const vente = await createVente(db, mehrine, onCredit('Karimm'));

      await deleteVente(db, vente);

      expect(await clientNoms()).toEqual([]);
    });

    it('keeps a client who still has another sale', async () => {
      const first = await createVente(db, mehrine, onCredit('Karim'));
      await createVente(db, mehrine, onCredit('Karim'));

      await deleteVente(db, first);

      expect(await clientNoms()).toEqual(['Karim']);
    });

    it('forgets the client of a sale changed to comptant or to another client', async () => {
      const vente = await createVente(db, mehrine, onCredit('Karimm'));
      await updateVente(db, vente, onCredit('Karim'));
      expect(await clientNoms()).toEqual(['Karim']);

      await updateVente(db, vente, { date: '2026-08-22', montantMillimes: 1000 * DT });

      expect(await clientNoms()).toEqual([]);
    });

    it("forgets the clients of a deleted site, but keeps those buying on another site", async () => {
      const borjTouta = await createSite(db, 'Borj Touta');
      await createVente(db, mehrine, onCredit('Karim'));
      await createVente(db, mehrine, onCredit('Chedly'));
      await createVente(db, borjTouta, onCredit('Karim'));

      await deleteSite(db, mehrine);

      expect(await clientNoms()).toEqual(['Karim']);
    });
  });
});
