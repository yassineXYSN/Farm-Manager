import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { formatDinars } from '../../utils/currency';
import { createApprovisionnement, listFournisseurs } from '../approvisionnement';
import {
  createStandaloneCredit,
  deletePaiement,
  deleteStandaloneCredit,
  getCredit,
  listCredits,
  recordPaiement,
  updatePaiement,
  updateStandaloneCredit,
  type StandaloneCreditInput,
} from '../credits';
import { DomainError } from '../errors';
import { createSite, createVente, listClients } from '../ventes';

const DT = 1000;

describe('credits', () => {
  let db: TestDb;
  let site: number;

  const venteACredit = async (clientNom: string, montantDt: number, dateEcheance: string | null = null) => {
    await createVente(db, site, {
      date: '2026-08-22',
      montantMillimes: montantDt * DT,
      montantCreditMillimes: montantDt * DT,
      clientNom,
      dateEcheance,
    });
    return (await listCredits(db, { includeSoldes: true })).find((c) => c.contrepartieNom === clientNom)!.id;
  };

  beforeEach(async () => {
    db = await createMigratedTestDb();
    site = await createSite(db, 'Borj Touta');
  });

  afterEach(() => {
    db.close();
  });

  it('becomes partiel after a partial repayment, then soldé when fully repaid', async () => {
    const kefi = await venteACredit('Kefi', 6300);

    await recordPaiement(db, kefi, { date: '2026-08-28', montantMillimes: 3700 * DT });
    const partiel = (await getCredit(db, kefi))!.credit;
    await recordPaiement(db, kefi, { date: '2026-08-31', montantMillimes: 2600 * DT });
    const solde = (await getCredit(db, kefi))!.credit;

    expect(partiel).toMatchObject({ statut: 'partiel', montantPayeMillimes: 3700 * DT, resteMillimes: 2600 * DT });
    expect(solde).toMatchObject({ statut: 'solde', montantPayeMillimes: 6300 * DT, resteMillimes: 0 });
  });

  it('refuses a repayment larger than what is still owed, and records nothing', async () => {
    const kefi = await venteACredit('Kefi', 1700);

    await expect(recordPaiement(db, kefi, { date: '2026-08-27', montantMillimes: 1800 * DT })).rejects.toThrow(
      DomainError,
    );
    expect((await getCredit(db, kefi))!.paiements).toEqual([]);
  });

  it('refuses a repayment of zero', async () => {
    const kefi = await venteACredit('Kefi', 1700);

    await expect(recordPaiement(db, kefi, { date: '2026-08-27', montantMillimes: 0 })).rejects.toThrow(DomainError);
  });

  it('reopens the credit when a repayment typed by mistake is deleted', async () => {
    const kefi = await venteACredit('Kefi', 1700);
    const paiement = await recordPaiement(db, kefi, { date: '2026-08-27', montantMillimes: 1700 * DT });

    await deletePaiement(db, paiement);

    expect((await getCredit(db, kefi))!.credit).toMatchObject({ statut: 'ouvert', montantPayeMillimes: 0 });
  });

  it('keeps the repayment history in date order', async () => {
    const kefi = await venteACredit('Kefi', 10_000);
    await recordPaiement(db, kefi, { date: '2026-09-03', montantMillimes: 2 * DT, note: 'deuxième' });
    await recordPaiement(db, kefi, { date: '2026-08-28', montantMillimes: 1 * DT, note: 'premier' });

    expect((await getCredit(db, kefi))!.paiements.map((p) => [p.date, p.note])).toEqual([
      ['2026-08-28', 'premier'],
      ['2026-09-03', 'deuxième'],
    ]);
  });

  it('lists what is owed both ways, soonest due date first, undated last, settled ones hidden', async () => {
    await venteACredit('Sans échéance', 100);
    await venteACredit('Plus tard', 100, '2026-10-15');
    const solde = await venteACredit('Déjà payé', 100, '2026-09-01');
    await recordPaiement(db, solde, { date: '2026-09-01', montantMillimes: 100 * DT });
    await createApprovisionnement(db, {
      source: 'externe',
      date: '2026-09-01',
      produit: 'Ammonitrate',
      valeurMillimes: 900 * DT,
      montantCreditMillimes: 900 * DT,
      fournisseurNom: 'Coopérative',
      dateEcheance: '2026-09-30',
    });

    const credits = await listCredits(db);

    expect(credits.map((c) => [c.type, c.contrepartieNom])).toEqual([
      ['fournisseur', 'Coopérative'],
      ['client', 'Plus tard'],
      ['client', 'Sans échéance'],
    ]);
    expect(await listCredits(db, { type: 'client', includeSoldes: true })).toHaveLength(3);
  });
});

const domainError = (message: string) => ({ name: 'DomainError', message });

describe('standalone credits (decision R2)', () => {
  let db: TestDb;

  const kefi: StandaloneCreditInput = {
    type: 'client',
    nom: ' Kefi ',
    montantMillimes: 1700 * DT,
    motif: ' avance ',
    date: '2026-09-01',
    dateEcheance: '2026-09-30',
  };
  const credit = async (id: number) => (await getCredit(db, id))!.credit;
  const noms = async () => ({
    clients: (await listClients(db)).map((c) => c.nom),
    fournisseurs: (await listFournisseurs(db)).map((f) => f.nom),
  });
  const count = async (table: string) =>
    (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`, []))!.n;

  beforeEach(async () => {
    db = await createMigratedTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('records who owes us what, and why, tied to no sale', async () => {
    const id = await createStandaloneCredit(db, kefi);

    expect(await credit(id)).toEqual({
      id,
      type: 'client',
      contrepartieNom: 'Kefi',
      clientId: expect.any(Number),
      fournisseurId: null,
      sourceType: null,
      sourceId: null,
      motif: 'avance',
      montantTotalMillimes: 1700 * DT,
      montantPayeMillimes: 0,
      resteMillimes: 1700 * DT,
      dateCreation: '2026-09-01',
      dateEcheance: '2026-09-30',
      statut: 'ouvert',
      origine: null,
      sourceSiteId: null,
      sourceAppro: null,
      nbPaiements: 0,
    });
    expect(await noms()).toEqual({ clients: ['Kefi'], fournisseurs: [] });
  });

  it('records what we owe a supplier the same way', async () => {
    const id = await createStandaloneCredit(db, {
      ...kefi,
      type: 'fournisseur',
      nom: 'Station Agil',
      motif: 'mazout de juin',
      dateEcheance: null,
    });

    expect(await credit(id)).toMatchObject({
      type: 'fournisseur',
      contrepartieNom: 'Station Agil',
      clientId: null,
      fournisseurId: expect.any(Number),
      dateEcheance: null,
    });
    expect(await noms()).toEqual({ clients: [], fournisseurs: ['Station Agil'] });
  });

  it('finds the client of a sale however the name is typed, and keeps the name as first entered', async () => {
    const site = await createSite(db, 'Mehrine');
    await createVente(db, site, { date: '2026-08-22', montantMillimes: 500 * DT, montantCreditMillimes: 500 * DT, clientNom: 'Kefi' });
    const [venteCredit] = await listCredits(db);

    const id = await createStandaloneCredit(db, { ...kefi, nom: 'KEFI' });

    expect(await credit(id)).toMatchObject({ clientId: venteCredit.clientId, contrepartieNom: 'Kefi' });
    expect((await noms()).clients).toEqual(['Kefi']);
  });

  it.each<[Partial<StandaloneCreditInput>, string]>([
    [{ nom: ' ' }, 'Indiquez le nom de la personne.'],
    [{ type: 'fournisseur', nom: '' }, 'Indiquez le fournisseur.'],
    [{ motif: '  ' }, 'Indiquez le motif.'],
    [{ montantMillimes: 0 }, 'Le montant doit être supérieur à zéro.'],
  ])('refuses %j in French and records nothing', async (changes, message) => {
    await expect(createStandaloneCredit(db, { ...kefi, ...changes })).rejects.toMatchObject(domainError(message));

    expect(await count('credits')).toBe(0);
    expect(await noms()).toEqual({ clients: [], fournisseurs: [] });
  });

  it('is paid like any other credit, in several goes', async () => {
    const id = await createStandaloneCredit(db, kefi);

    await recordPaiement(db, id, { date: '2026-09-10', montantMillimes: 700 * DT });
    expect(await credit(id)).toMatchObject({ statut: 'partiel', resteMillimes: 1000 * DT, nbPaiements: 1 });

    await recordPaiement(db, id, { date: '2026-09-20', montantMillimes: 1000 * DT });
    expect(await credit(id)).toMatchObject({ statut: 'solde', resteMillimes: 0, nbPaiements: 2 });
  });

  describe('editing', () => {
    it('changes the amount, the motif, the date and the due date', async () => {
      const id = await createStandaloneCredit(db, kefi);

      await updateStandaloneCredit(db, id, {
        ...kefi,
        montantMillimes: 2000 * DT,
        motif: 'avance et gasoil',
        date: '2026-09-02',
        dateEcheance: null,
      });

      expect(await credit(id)).toMatchObject({
        montantTotalMillimes: 2000 * DT,
        motif: 'avance et gasoil',
        dateCreation: '2026-09-02',
        dateEcheance: null,
        statut: 'ouvert',
      });
    });

    it('cannot lower the amount below what is already paid, and changes nothing', async () => {
      const id = await createStandaloneCredit(db, kefi);
      await recordPaiement(db, id, { date: '2026-09-10', montantMillimes: 1000 * DT });

      await expect(
        updateStandaloneCredit(db, id, { ...kefi, nom: 'Ali', montantMillimes: 999 * DT }),
      ).rejects.toMatchObject(
        domainError(`Le montant ne peut pas être inférieur à ce qui a déjà été payé (${formatDinars(1000 * DT)}).`),
      );

      expect(await credit(id)).toMatchObject({ montantTotalMillimes: 1700 * DT, contrepartieNom: 'Kefi' });
      expect((await noms()).clients).toEqual(['Kefi']);
    });

    it('becomes paid when the amount is brought down to what was already paid', async () => {
      const id = await createStandaloneCredit(db, kefi);
      await recordPaiement(db, id, { date: '2026-09-10', montantMillimes: 1000 * DT });

      await updateStandaloneCredit(db, id, { ...kefi, montantMillimes: 1000 * DT });

      expect(await credit(id)).toMatchObject({ statut: 'solde', resteMillimes: 0 });
    });

    it('moves the person to the other side with the payments, removing the client left with nothing', async () => {
      const id = await createStandaloneCredit(db, kefi);
      await recordPaiement(db, id, { date: '2026-09-10', montantMillimes: 200 * DT });

      await updateStandaloneCredit(db, id, { ...kefi, type: 'fournisseur' });

      expect(await credit(id)).toMatchObject({
        type: 'fournisseur',
        clientId: null,
        fournisseurId: expect.any(Number),
        montantPayeMillimes: 200 * DT,
      });
      expect(await noms()).toEqual({ clients: [], fournisseurs: ['Kefi'] });
    });

    it('forgets a name typed wrong once corrected', async () => {
      const id = await createStandaloneCredit(db, { ...kefi, nom: 'Kefii' });

      await updateStandaloneCredit(db, id, kefi);

      expect((await noms()).clients).toEqual(['Kefi']);
    });

    it('refuses a credit that comes from a sale or a purchase: those change from the sale or the purchase', async () => {
      const site = await createSite(db, 'Mehrine');
      await createVente(db, site, { date: '2026-08-22', montantMillimes: 500 * DT, montantCreditMillimes: 500 * DT, clientNom: 'Kefi' });
      await createApprovisionnement(db, {
        source: 'externe',
        date: '2026-09-10',
        produit: 'Mazout',
        valeurMillimes: 700 * DT,
        montantCreditMillimes: 700 * DT,
        fournisseurNom: 'Agil',
      });
      const [vente, achat] = (await listCredits(db)).sort((a, b) => a.id - b.id);

      await expect(updateStandaloneCredit(db, vente.id, kefi)).rejects.toMatchObject(
        domainError("Ce crédit vient d'une vente : modifiez-le ou supprimez-le depuis la vente."),
      );
      await expect(deleteStandaloneCredit(db, achat.id)).rejects.toMatchObject(
        domainError("Ce crédit vient d'un achat : modifiez-le ou supprimez-le depuis l'achat."),
      );
      expect(await count('credits')).toBe(2);
    });

    it('says so when the credit was deleted meanwhile', async () => {
      await expect(updateStandaloneCredit(db, 999, kefi)).rejects.toMatchObject(
        domainError("Ce crédit n'existe plus : il a été supprimé entre-temps."),
      );
    });
  });

  describe('deleting', () => {
    it('removes the credit with its payments, and the person left with nothing', async () => {
      const id = await createStandaloneCredit(db, kefi);
      await recordPaiement(db, id, { date: '2026-09-10', montantMillimes: 200 * DT });
      await recordPaiement(db, id, { date: '2026-09-11', montantMillimes: 300 * DT });

      await deleteStandaloneCredit(db, id);

      expect([await count('credits'), await count('paiements_credit')]).toEqual([0, 0]);
      expect(await noms()).toEqual({ clients: [], fournisseurs: [] });
    });

    it('keeps a client who still has a sale, and the other credits', async () => {
      const site = await createSite(db, 'Mehrine');
      await createVente(db, site, { date: '2026-08-22', montantMillimes: 500 * DT, montantCreditMillimes: 500 * DT, clientNom: 'Kefi' });
      const other = await createStandaloneCredit(db, { ...kefi, nom: 'Ali' });
      const id = await createStandaloneCredit(db, kefi);

      await deleteStandaloneCredit(db, id);

      expect((await noms()).clients).toEqual(['Ali', 'Kefi']);
      const ids = (await listCredits(db)).map((c) => c.id);
      expect(ids).not.toContain(id);
      expect(ids).toContain(other);
    });

    it('does nothing for a credit already deleted', async () => {
      await expect(deleteStandaloneCredit(db, 999)).resolves.toBeUndefined();
    });
  });
});

describe('payments', () => {
  let db: TestDb;
  let creditId: number;
  const read = async () => (await getCredit(db, creditId))!;

  beforeEach(async () => {
    db = await createMigratedTestDb();
    creditId = await createStandaloneCredit(db, {
      type: 'client',
      nom: 'Kefi',
      montantMillimes: 1700 * DT,
      motif: 'avance',
      date: '2026-09-01',
    });
  });

  afterEach(() => {
    db.close();
  });

  it('refuses, in the words of the Crédits screens, a payment larger than what is owed or of zero', async () => {
    await expect(recordPaiement(db, creditId, { date: '2026-09-10', montantMillimes: 1_700_001 })).rejects.toMatchObject(
      domainError(`Ce paiement (${formatDinars(1_700_001)}) dépasse le reste à payer (${formatDinars(1700 * DT)}).`),
    );
    await expect(recordPaiement(db, creditId, { date: '2026-09-10', montantMillimes: 0 })).rejects.toMatchObject(
      domainError('Le montant du paiement doit être supérieur à zéro.'),
    );
  });

  it('corrects a payment and recomputes what is paid and the statut, both ways', async () => {
    const first = await recordPaiement(db, creditId, { date: '2026-09-10', montantMillimes: 300 * DT });
    await recordPaiement(db, creditId, { date: '2026-09-12', montantMillimes: 400 * DT });

    await updatePaiement(db, first, { date: '2026-09-11', montantMillimes: 1300 * DT, note: ' corrigé ' });
    expect((await read()).credit).toMatchObject({ montantPayeMillimes: 1700 * DT, statut: 'solde' });
    expect((await read()).paiements[0]).toEqual({
      id: first,
      creditId,
      date: '2026-09-11',
      montantMillimes: 1300 * DT,
      note: 'corrigé',
    });

    await updatePaiement(db, first, { date: '2026-09-11', montantMillimes: 100 * DT });
    expect((await read()).credit).toMatchObject({ montantPayeMillimes: 500 * DT, statut: 'partiel' });
  });

  it('refuses a correction larger than what is owed with it, and changes nothing', async () => {
    const first = await recordPaiement(db, creditId, { date: '2026-09-10', montantMillimes: 300 * DT });
    await recordPaiement(db, creditId, { date: '2026-09-12', montantMillimes: 400 * DT });

    await expect(updatePaiement(db, first, { date: '2026-09-10', montantMillimes: 1_300_001 })).rejects.toMatchObject(
      domainError(`Ce paiement (${formatDinars(1_300_001)}) dépasse le reste à payer (${formatDinars(1300 * DT)}).`),
    );

    expect((await read()).credit).toMatchObject({ montantPayeMillimes: 700 * DT, statut: 'partiel' });
    expect((await read()).paiements.map((p) => p.montantMillimes)).toEqual([300 * DT, 400 * DT]);
  });

  it('refuses a correction to zero, and one of a payment deleted meanwhile', async () => {
    const first = await recordPaiement(db, creditId, { date: '2026-09-10', montantMillimes: 300 * DT });

    await expect(updatePaiement(db, first, { date: '2026-09-10', montantMillimes: 0 })).rejects.toMatchObject(
      domainError('Le montant du paiement doit être supérieur à zéro.'),
    );
    await deletePaiement(db, first);
    await expect(updatePaiement(db, first, { date: '2026-09-10', montantMillimes: 100 })).rejects.toMatchObject(
      domainError("Ce paiement n'existe plus : il a été supprimé entre-temps."),
    );
  });
});

describe('reading credits', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await createMigratedTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('says where a linked credit comes from: the site of the sale, the product of the purchase', async () => {
    const site = await createSite(db, 'Mehrine');
    await createVente(db, site, {
      date: '2026-08-22',
      montantMillimes: 500 * DT,
      montantCreditMillimes: 500 * DT,
      clientNom: 'Kefi',
      dateEcheance: '2026-09-01',
    });
    await createApprovisionnement(db, {
      source: 'externe',
      date: '2026-09-10',
      produit: 'Mazout',
      valeurMillimes: 700 * DT,
      montantCreditMillimes: 700 * DT,
      fournisseurNom: 'Agil',
      dateEcheance: '2026-09-15',
    });

    expect((await listCredits(db)).map((c) => [c.contrepartieNom, c.origine, c.sourceSiteId, c.sourceAppro])).toEqual([
      ['Kefi', 'Mehrine', site, null],
      ['Agil', 'Mazout', null, 'externe'],
    ]);
  });

  it('lists standalone credits with the others, settled ones last when they are shown', async () => {
    const site = await createSite(db, 'Mehrine');
    await createVente(db, site, {
      date: '2026-08-22',
      montantMillimes: 500 * DT,
      montantCreditMillimes: 500 * DT,
      clientNom: 'Chokri',
      dateEcheance: '2026-09-20',
    });
    const paye = await createStandaloneCredit(db, {
      type: 'client',
      nom: 'Kefi',
      montantMillimes: 100 * DT,
      motif: 'avance',
      date: '2026-08-01',
      dateEcheance: '2026-09-01',
    });
    await recordPaiement(db, paye, { date: '2026-09-01', montantMillimes: 100 * DT });
    await createStandaloneCredit(db, {
      type: 'fournisseur',
      nom: 'Ali',
      montantMillimes: 100 * DT,
      motif: 'location',
      date: '2026-09-01',
      dateEcheance: '2026-10-15',
    });

    expect((await listCredits(db, { includeSoldes: true })).map((c) => c.contrepartieNom)).toEqual(['Chokri', 'Ali', 'Kefi']);
    expect((await listCredits(db)).map((c) => c.contrepartieNom)).toEqual(['Chokri', 'Ali']);
  });
});
