import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createApprovisionnement } from '../approvisionnement';
import { deletePaiement, getCredit, listCredits, recordPaiement } from '../credits';
import { DomainError } from '../errors';
import { createSite, createVente } from '../ventes';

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
