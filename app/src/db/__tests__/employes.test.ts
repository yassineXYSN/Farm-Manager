import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createCaisse, deleteCaisse, getCaisse } from '../caisses';
import {
  createEmploye,
  createVersement,
  deleteEmploye,
  deleteVersement,
  getDerniereCaisseVersement,
  getEmploye,
  getVersement,
  listEmployes,
  listPointagesDuJour,
  listPointagesMois,
  listVersements,
  pointerTous,
  setPointage,
  updateEmploye,
  updateVersement,
} from '../employes';
import { DomainError } from '../errors';
import { deleteRubrique, listRubriques } from '../rubriques';
import { deleteTransaction, listTransactions, updateTransaction } from '../transactions';

const DT = 1000;

describe('employés', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createMigratedTestDb();
  });
  afterEach(() => db.close());

  it('earns his day rate per journée, half of it per demi-journée', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', poste: 'Ouvrier', salaireJourMillimes: 35 * DT });
    await setPointage(db, ali, '2026-10-05', 2);
    await setPointage(db, ali, '2026-10-06', 2);
    await setPointage(db, ali, '2026-10-07', 1);

    expect(await getEmploye(db, ali)).toMatchObject({ demiJournees: 5, gagneMillimes: 87_500, verseMillimes: 0, resteMillimes: 87_500 });
    expect(await listPointagesMois(db, ali, '2026-10')).toEqual([
      { date: '2026-10-05', demi: 2, tauxMillimes: 35_000 },
      { date: '2026-10-06', demi: 2, tauxMillimes: 35_000 },
      { date: '2026-10-07', demi: 1, tauxMillimes: 35_000 },
    ]);
    expect(await listPointagesMois(db, ali, '2026-09')).toEqual([]);
  });

  it('removes the pointage when the employee is marked absent, and records a day once', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 30 * DT });
    await setPointage(db, ali, '2026-10-05', 2);
    await setPointage(db, ali, '2026-10-05', 1);
    expect((await getEmploye(db, ali))?.gagneMillimes).toBe(15_000);
    await setPointage(db, ali, '2026-10-05', 0);
    expect(await listPointagesMois(db, ali, '2026-10')).toEqual([]);
  });

  it('keeps the rate a day was recorded at when the day rate changes', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 30 * DT });
    await setPointage(db, ali, '2026-10-05', 2);
    await updateEmploye(db, ali, { nom: 'Ali', salaireJourMillimes: 40 * DT });
    await setPointage(db, ali, '2026-10-06', 2);
    // Changing the 5th again keeps its rate too.
    await setPointage(db, ali, '2026-10-05', 1);
    expect((await getEmploye(db, ali))?.gagneMillimes).toBe(15_000 + 40_000);
  });

  it('rounds half a millime once, over the whole sum', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 33_333 });
    await setPointage(db, ali, '2026-10-05', 1);
    await setPointage(db, ali, '2026-10-06', 1);
    await setPointage(db, ali, '2026-10-07', 1);
    // 3 × 33 333 / 2 = 49 999,5
    expect((await getEmploye(db, ali))?.gagneMillimes).toBe(50_000);
  });

  it('subtracts salaires and avances: what he is owed, or what he already had in advance', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    await createVersement(db, ali, { date: '2026-10-01', type: 'avance', montantMillimes: 50 * DT });
    expect((await getEmploye(db, ali))?.resteMillimes).toBe(-50_000);
    await setPointage(db, ali, '2026-10-05', 2);
    await setPointage(db, ali, '2026-10-06', 2);
    const paye = await createVersement(db, ali, { date: '2026-10-10', type: 'salaire', montantMillimes: 10 * DT, note: 'acompte' });
    expect(await getEmploye(db, ali)).toMatchObject({ gagneMillimes: 70_000, verseMillimes: 60_000, resteMillimes: 10_000, nbVersements: 2 });
    await updateVersement(db, paye, { date: '2026-10-10', type: 'salaire', montantMillimes: 20 * DT });
    expect((await listVersements(db, ali)).map((v) => [v.type, v.montantMillimes, v.note])).toEqual([
      ['salaire', 20_000, null],
      ['avance', 50_000, null],
    ]);
    await expect(createVersement(db, ali, { date: '2026-10-10', type: 'salaire', montantMillimes: 0 })).rejects.toThrow(DomainError);
  });

  it('lists the day for every active employee, and a full day for those not recorded yet', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 30 * DT });
    const bechir = await createEmploye(db, { nom: 'Béchir', salaireJourMillimes: 40 * DT });
    await createEmploye(db, { nom: 'Chedly', salaireJourMillimes: 30 * DT, actif: false });
    await setPointage(db, ali, '2026-10-05', 1);

    expect(await pointerTous(db, '2026-10-05')).toBe(1);
    expect((await listPointagesDuJour(db, '2026-10-05')).map((p) => [p.nom, p.demi])).toEqual([
      ['Ali', 1],
      ['Béchir', 2],
    ]);
    expect((await getEmploye(db, bechir))?.gagneMillimes).toBe(40_000);
    expect((await listPointagesDuJour(db, '2026-10-06')).map((p) => p.demi)).toEqual([0, 0]);
  });

  it('keeps a past day of an employee who has left, lists active employees first, and refuses a name twice', async () => {
    const chedly = await createEmploye(db, { nom: 'Chedly', salaireJourMillimes: 30 * DT });
    await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 30 * DT });
    await setPointage(db, chedly, '2026-10-05', 2);
    await updateEmploye(db, chedly, { nom: 'Chedly', salaireJourMillimes: 30 * DT, actif: false });

    expect((await listEmployes(db)).map((e) => [e.nom, e.actif])).toEqual([
      ['Ali', true],
      ['Chedly', false],
    ]);
    expect((await listPointagesDuJour(db, '2026-10-05')).map((p) => p.nom)).toEqual(['Ali', 'Chedly']);
    expect((await listPointagesDuJour(db, '2026-10-06')).map((p) => p.nom)).toEqual(['Ali']);
    await expect(createEmploye(db, { nom: ' ali ', salaireJourMillimes: 0 })).rejects.toThrow('existe déjà');
  });

  it('deletes an employee with his pointages and versements', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 30 * DT });
    await setPointage(db, ali, '2026-10-05', 2);
    await createVersement(db, ali, { date: '2026-10-10', type: 'salaire', montantMillimes: 10 * DT });
    await deleteEmploye(db, ali);
    expect(await listEmployes(db)).toEqual([]);
    expect(await db.getFirstAsync('SELECT id FROM pointages', [])).toBeNull();
    expect(await db.getFirstAsync('SELECT id FROM versements_employe', [])).toBeNull();
  });
});

describe('a payment paid from a caisse', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createMigratedTestDb();
  });
  afterEach(() => db.close());

  const paie = (employeId: number, caisseId: number | null, montantMillimes = 150 * DT, date = '2026-10-10', type: 'salaire' | 'avance' = 'salaire') =>
    createVersement(db, employeId, { date, type, montantMillimes, note: 'en espèces', caisseId });

  it('is also a dépense in that caisse, under Manœuvre, and the solde follows', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    const caisse = await createCaisse(db, { nom: 'Vigne' });
    const id = await paie(ali, caisse);

    const [depense] = await listTransactions(db, caisse);
    expect(depense).toMatchObject({
      date: '2026-10-10',
      designation: 'Salaire — Ali',
      rubriqueNom: 'Manœuvre',
      entreeMillimes: 0,
      depenseMillimes: 150_000,
      note: 'en espèces',
      versementId: id,
      versementEmployeId: ali,
      soldeMillimes: -150_000,
    });
    expect(await getVersement(db, id)).toMatchObject({ caisseId: caisse, caisseNom: 'Vigne' });
    expect((await getCaisse(db, caisse))?.soldeMillimes).toBe(-150_000);
    expect(await getDerniereCaisseVersement(db)).toBe(caisse);
  });

  it('writes nothing in a caisse when it was not paid from one', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    const caisse = await createCaisse(db, { nom: 'Vigne' });
    await paie(ali, null);
    expect(await listTransactions(db, caisse)).toEqual([]);
    expect(await getDerniereCaisseVersement(db)).toBeNull();
  });

  it('follows the payment when it is edited, moved to another caisse or taken out of every caisse', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    const vigne = await createCaisse(db, { nom: 'Vigne' });
    const cereales = await createCaisse(db, { nom: 'Céréales' });
    const id = await paie(ali, vigne);

    await updateVersement(db, id, { date: '2026-10-12', type: 'avance', montantMillimes: 90 * DT, note: null, caisseId: vigne });
    expect(await listTransactions(db, vigne)).toMatchObject([{ date: '2026-10-12', designation: 'Avance — Ali', depenseMillimes: 90_000, note: null }]);

    await updateVersement(db, id, { date: '2026-10-12', type: 'avance', montantMillimes: 90 * DT, caisseId: cereales });
    expect(await listTransactions(db, vigne)).toEqual([]);
    expect(await listTransactions(db, cereales)).toHaveLength(1);

    await updateVersement(db, id, { date: '2026-10-12', type: 'avance', montantMillimes: 90 * DT, caisseId: null });
    expect(await listTransactions(db, cereales)).toEqual([]);
    expect((await getEmploye(db, ali))?.verseMillimes).toBe(90_000);
    // Paid from a caisse again later: one dépense, never two.
    await updateVersement(db, id, { date: '2026-10-12', type: 'avance', montantMillimes: 90 * DT, caisseId: cereales });
    expect(await listTransactions(db, cereales)).toHaveLength(1);
  });

  it('is removed with the payment, and with the employee', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    const bechir = await createEmploye(db, { nom: 'Béchir', salaireJourMillimes: 40 * DT });
    const caisse = await createCaisse(db, { nom: 'Vigne' });
    const unPaiement = await paie(ali, caisse);
    await paie(bechir, caisse);
    await paie(bechir, caisse, 20 * DT, '2026-10-11', 'avance');

    await deleteVersement(db, unPaiement);
    expect((await listTransactions(db, caisse)).map((t) => t.designation)).toEqual(['Salaire — Béchir', 'Avance — Béchir']);
    await deleteEmploye(db, bechir);
    expect(await listTransactions(db, caisse)).toEqual([]);
  });

  it('carries the new name of the employee', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    const caisse = await createCaisse(db, { nom: 'Vigne' });
    await paie(ali, caisse);
    await updateEmploye(db, ali, { nom: 'Ali Ben Salah', salaireJourMillimes: 35 * DT });
    expect((await listTransactions(db, caisse))[0].designation).toBe('Salaire — Ali Ben Salah');
  });

  it('cannot be edited or deleted from the caisse, only through the payment', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    const caisse = await createCaisse(db, { nom: 'Vigne' });
    await paie(ali, caisse);
    const [depense] = await listTransactions(db, caisse);
    await expect(updateTransaction(db, depense.id, { date: '2026-10-10', designation: 'x', depenseMillimes: 1 })).rejects.toThrow('paiement à un employé');
    await expect(deleteTransaction(db, depense.id)).rejects.toThrow('paiement à un employé');
  });

  it('stays in Employés, without a caisse, when the caisse is deleted', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    const caisse = await createCaisse(db, { nom: 'Vigne' });
    const id = await paie(ali, caisse);
    await deleteCaisse(db, caisse);
    expect(await getVersement(db, id)).toMatchObject({ montantMillimes: 150_000, caisseId: null, caisseNom: null });
    expect(await db.getFirstAsync('SELECT id FROM transactions', [])).toBeNull();
    expect(await getDerniereCaisseVersement(db)).toBeNull();
  });

  it('uses his Manœuvre rubrique, and makes one when he deleted it', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    const caisse = await createCaisse(db, { nom: 'Vigne' });
    const manoeuvre = (await listRubriques(db)).find((r) => r.nom === 'Manœuvre')!;
    await paie(ali, caisse);
    await paie(ali, caisse, 10 * DT, '2026-10-11');
    expect((await listTransactions(db, caisse)).map((t) => t.rubriqueId)).toEqual([manoeuvre.id, manoeuvre.id]);

    await deleteRubrique(db, manoeuvre.id);
    await paie(ali, caisse, 10 * DT, '2026-10-12');
    await paie(ali, caisse, 10 * DT, '2026-10-13');
    const [, , derniere, encore] = await listTransactions(db, caisse);
    expect(derniere.rubriqueNom).toBe('Manœuvre');
    expect(derniere.rubriqueId).not.toBe(manoeuvre.id);
    expect(encore.rubriqueId).toBe(derniere.rubriqueId);
  });

  it('refuses a caisse that no longer exists', async () => {
    const ali = await createEmploye(db, { nom: 'Ali', salaireJourMillimes: 35 * DT });
    await expect(paie(ali, 999)).rejects.toThrow("Cette caisse n'existe plus");
    expect(await db.getFirstAsync('SELECT id FROM versements_employe', [])).toBeNull();
  });
});
