import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createCaisse } from '../caisses';
import { DomainError } from '../errors';
import { listRubriques, renameRubrique } from '../rubriques';
import {
  createTransaction,
  deleteTransaction,
  getLastEntryKind,
  getTransaction,
  listApporteurs,
  listTransactions,
  updateTransaction,
  type TransactionInput,
} from '../transactions';

const DT = 1000; // millimes per dinar, for readable fixtures

describe('transactions and the running solde', () => {
  let db: TestDb;
  let cereales: number;
  let rubrique: Record<string, number>;

  const add = (input: TransactionInput, caisseId = cereales) => createTransaction(db, caisseId, input);
  const soldes = async (caisseId = cereales) =>
    (await listTransactions(db, caisseId)).map((row) => [row.designation, row.soldeMillimes / DT]);

  beforeEach(async () => {
    db = await createMigratedTestDb();
    cereales = await createCaisse(db, { nom: 'Céréales' });
    rubrique = Object.fromEntries((await listRubriques(db)).map((r) => [r.nom, r.id]));
  });

  afterEach(() => {
    db.close();
  });

  it('matches the soldes his céréales sheet computed for its first rows', async () => {
    // reference/caisse 2025 - 2026.xlsx, céréales rows 8–12; blank dates carry the day above
    await add({ date: '2025-10-06', designation: 'réparation puit', rubriqueId: rubrique['Divers'], depenseMillimes: 950 * DT });
    await add({ date: '2025-10-07', designation: 'location lot technicien', rubriqueId: rubrique['Location'], depenseMillimes: 31_000 * DT });
    await add({ date: '2025-10-07', designation: 'mazout', rubriqueId: rubrique['Mazout'], depenseMillimes: 2770 * DT });
    await add({ date: '2025-10-09', designation: 'mohcen masrouf', rubriqueId: rubrique['Manœuvre'], depenseMillimes: 50 * DT });
    await add({ date: '2025-10-09', designation: 'reparation roue', rubriqueId: rubrique['Réparation et entretien'], depenseMillimes: 75 * DT });

    expect(await soldes()).toEqual([
      ['réparation puit', -950],
      ['location lot technicien', -31_950],
      ['mazout', -34_720],
      ['mohcen masrouf', -34_770],
      ['reparation roue', -34_845],
    ]);
  });

  it('adds entrées and subtracts dépenses', async () => {
    await add({ date: '2025-10-06', designation: 'alimentation caisse', entreeMillimes: 950_500 });
    await add({ date: '2025-10-07', designation: 'mazout', depenseMillimes: 250 });

    expect((await listTransactions(db, cereales)).map((row) => row.soldeMillimes)).toEqual([950_500, 950_250]);
  });

  it('files a back-dated entry at its date and shifts every later solde', async () => {
    await add({ date: '2025-10-01', designation: 'a', depenseMillimes: 100 * DT });
    await add({ date: '2025-10-10', designation: 'c', depenseMillimes: 300 * DT });

    await add({ date: '2025-10-05', designation: 'b', depenseMillimes: 200 * DT });

    expect(await soldes()).toEqual([
      ['a', -100],
      ['b', -300],
      ['c', -600],
    ]);
  });

  it('keeps same-day entries in the order they were typed', async () => {
    await add({ date: '2025-10-07', designation: 'first', depenseMillimes: 1 * DT });
    await add({ date: '2025-10-07', designation: 'second', depenseMillimes: 2 * DT });
    await add({ date: '2025-10-07', designation: 'third', depenseMillimes: 3 * DT });

    expect((await soldes()).map(([designation]) => designation)).toEqual(['first', 'second', 'third']);
  });

  it('recalculates every later solde when an amount is edited', async () => {
    await add({ date: '2025-10-01', designation: 'a', depenseMillimes: 100 * DT });
    const b = await add({ date: '2025-10-02', designation: 'b', depenseMillimes: 200 * DT });
    await add({ date: '2025-10-03', designation: 'c', depenseMillimes: 300 * DT });

    await updateTransaction(db, b, { date: '2025-10-02', designation: 'b', depenseMillimes: 50 * DT });

    expect(await soldes()).toEqual([
      ['a', -100],
      ['b', -150],
      ['c', -450],
    ]);
  });

  it('moves an entry and recalculates when its date is edited', async () => {
    const a = await add({ date: '2025-10-01', designation: 'a', depenseMillimes: 100 * DT });
    await add({ date: '2025-10-02', designation: 'b', entreeMillimes: 1000 * DT });

    await updateTransaction(db, a, { date: '2025-10-03', designation: 'a', depenseMillimes: 100 * DT });

    expect(await soldes()).toEqual([
      ['b', 1000],
      ['a', 900],
    ]);
  });

  it('recalculates every later solde when an entry is deleted', async () => {
    await add({ date: '2025-10-01', designation: 'a', depenseMillimes: 100 * DT });
    const b = await add({ date: '2025-10-02', designation: 'b', depenseMillimes: 200 * DT });
    await add({ date: '2025-10-03', designation: 'c', depenseMillimes: 300 * DT });

    await deleteTransaction(db, b);

    expect(await soldes()).toEqual([
      ['a', -100],
      ['c', -400],
    ]);
  });

  it('keeps the true solde on each row when the list is filtered', async () => {
    await add({ date: '2025-10-01', designation: 'mazout 1', rubriqueId: rubrique['Mazout'], depenseMillimes: 100 * DT });
    await add({ date: '2025-10-02', designation: 'ouvriers', rubriqueId: rubrique['Manœuvre'], depenseMillimes: 200 * DT });
    await add({ date: '2025-10-03', designation: 'mazout 2', rubriqueId: rubrique['Mazout'], depenseMillimes: 300 * DT });
    await add({ date: '2025-10-04', designation: 'mazout 3', rubriqueId: rubrique['Mazout'], depenseMillimes: 400 * DT });

    const byRubrique = await listTransactions(db, cereales, { rubriqueId: rubrique['Mazout'] });
    const byDates = await listTransactions(db, cereales, { from: '2025-10-02', to: '2025-10-03' });

    expect(byRubrique.map((row) => [row.designation, row.soldeMillimes / DT])).toEqual([
      ['mazout 1', -100],
      ['mazout 2', -600],
      ['mazout 3', -1000],
    ]);
    expect(byDates.map((row) => [row.designation, row.soldeMillimes / DT])).toEqual([
      ['ouvriers', -300],
      ['mazout 2', -600],
    ]);
  });

  it('never mixes the entries of two caisses', async () => {
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    await add({ date: '2025-10-01', designation: 'céréales', depenseMillimes: 100 * DT });
    await add({ date: '2025-10-01', designation: 'vignes', depenseMillimes: 999 * DT }, vignes);

    expect(await soldes()).toEqual([['céréales', -100]]);
  });

  it('shows the current name of a rubrique after it is renamed', async () => {
    await add({ date: '2025-10-01', designation: 'x', rubriqueId: rubrique['Mazout'], depenseMillimes: 1 });

    await renameRubrique(db, rubrique['Mazout'], 'Gasoil');

    expect((await listTransactions(db, cereales))[0].rubriqueNom).toBe('Gasoil');
  });

  it('refuses an entry that is both an entrée and a dépense', async () => {
    await expect(
      add({ date: '2025-10-01', designation: 'x', entreeMillimes: 1, depenseMillimes: 1 }),
    ).rejects.toThrow(DomainError);
  });

  it('refuses amounts that are not whole millimes, i.e. dinars passed by mistake', async () => {
    await expect(add({ date: '2025-10-01', designation: 'x', depenseMillimes: 12.5 })).rejects.toThrow(/millimes/);
  });

  it('refuses a malformed date', async () => {
    await expect(add({ date: '07/10/2025', designation: 'x', depenseMillimes: 1 })).rejects.toThrow(/date/);
  });

  it('stores who put the money in and suggests the names already used', async () => {
    await add({ date: '2025-12-19', designation: 'reçu de Amine', entreeMillimes: 20_000 * DT, apporteur: 'Amine' });
    await add({ date: '2025-12-20', designation: 'subvention', entreeMillimes: 1 * DT, apporteur: ' association ' });
    await add({ date: '2025-12-21', designation: 'reçu de Amine', entreeMillimes: 1 * DT, apporteur: 'Amine' });
    await add({ date: '2025-12-22', designation: 'mazout', depenseMillimes: 1 * DT, apporteur: '' });

    expect((await listTransactions(db, cereales))[0].apporteur).toBe('Amine');
    expect(await listApporteurs(db)).toEqual(['Amine', 'association']);
  });

  it('filters the entries without a rubrique, keeping their true solde', async () => {
    await add({ date: '2026-01-01', designation: 'avec', rubriqueId: rubrique['Mazout'], depenseMillimes: 1 * DT });
    await add({ date: '2026-01-02', designation: 'sans', depenseMillimes: 2 * DT });

    const sans = await listTransactions(db, cereales, { rubriqueId: null });

    expect(sans.map((row) => [row.designation, row.soldeMillimes / DT])).toEqual([['sans', -3]]);
    expect(await listTransactions(db, cereales, { rubriqueId: undefined })).toHaveLength(2);
  });

  it('reads one entry back for editing', async () => {
    const id = await add({
      date: '2026-01-01',
      designation: 'gasoil',
      rubriqueId: rubrique['Mazout'],
      depenseMillimes: 1500,
      note: 'bidon',
      photoUri: 'file:///docs/photos/p.jpg',
    });

    expect(await getTransaction(db, id)).toEqual({
      id,
      caisseId: cereales,
      date: '2026-01-01',
      designation: 'gasoil',
      rubriqueId: rubrique['Mazout'],
      rubriqueNom: 'Mazout',
      entreeMillimes: 0,
      depenseMillimes: 1500,
      apporteur: null,
      note: 'bidon',
      photoUri: 'file:///docs/photos/p.jpg',
      approvisionnementId: null,
    });
    expect(await getTransaction(db, 999)).toBeNull();
  });

  it('tells the kind of the last entry typed, whatever its date, ignoring memo lines', async () => {
    expect(await getLastEntryKind(db, cereales)).toBeNull();

    await add({ date: '2026-05-01', designation: 'alimentation', entreeMillimes: 1 * DT });
    expect(await getLastEntryKind(db, cereales)).toBe('entree');

    await add({ date: '2026-01-01', designation: 'antidatée', depenseMillimes: 1 * DT });
    await add({ date: '2026-06-01', designation: 'mémo' });
    expect(await getLastEntryKind(db, cereales)).toBe('depense');
  });

  it('returns the photo of a deleted entry so its file can be removed', async () => {
    const id = await add({ date: '2026-01-01', designation: 'x', depenseMillimes: 1, photoUri: 'file:///docs/photos/p.jpg' });

    expect(await deleteTransaction(db, id)).toBe('file:///docs/photos/p.jpg');
    expect(await deleteTransaction(db, id)).toBeNull();
  });

  it('refuses to update an entry deleted in the meantime', async () => {
    const id = await add({ date: '2026-01-01', designation: 'x', depenseMillimes: 1 });
    await deleteTransaction(db, id);

    await expect(updateTransaction(db, id, { date: '2026-01-01', designation: 'y', depenseMillimes: 2 })).rejects.toThrow(
      DomainError,
    );
  });
});
