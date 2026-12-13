import type { Rubrique } from '../../../db/rubriques';
import type { Transaction } from '../../../db/transactions';
import {
  dropMissingRubrique,
  dropMissingRubriqueFilter,
  emptyTransactionForm,
  fromTransaction,
  isFilterActive,
  nextAfterSave,
  rubriquesPour,
  sumTransactions,
  switchType,
  toTransactionInput,
} from '../transactionForm';

const base = emptyTransactionForm('depense', '2026-09-27');

describe('toTransactionInput', () => {
  it.each([
    ['1500', 1_500_000],
    ['1 500,250', 1_500_250],
    ['1.500', 1_500],
    ['1500,5', 1_500_500],
    [' 12 ', 12_000],
  ])('reads "%s" as %i millimes', (montant, millimes) => {
    expect(toTransactionInput({ ...base, montant })).toEqual({
      ok: true,
      input: expect.objectContaining({ depenseMillimes: millimes, entreeMillimes: 0 }),
    });
  });

  it.each([
    ['', 'Indiquez le montant.'],
    ['   ', 'Indiquez le montant.'],
    ['abc', 'Montant invalide (exemple : 1 500,250).'],
    ['-5', 'Montant invalide (exemple : 1 500,250).'],
    ['1,2345', 'Montant invalide (exemple : 1 500,250).'],
    ['0', 'Le montant doit être supérieur à zéro.'],
    ['0,000', 'Le montant doit être supérieur à zéro.'],
  ])('refuses "%s"', (montant, message) => {
    expect(toTransactionInput({ ...base, montant })).toEqual({ ok: false, errors: { montant: message } });
  });

  it('puts an entrée in entreeMillimes and keeps its apporteur', () => {
    expect(toTransactionInput({ ...base, type: 'entree', montant: '100', apporteur: ' Amine ' })).toEqual({
      ok: true,
      input: expect.objectContaining({ entreeMillimes: 100_000, depenseMillimes: 0, apporteur: 'Amine' }),
    });
  });

  it('drops the apporteur of a dépense', () => {
    const result = toTransactionInput({ ...base, montant: '100', apporteur: 'Amine' });

    expect(result.ok && result.input.apporteur).toBeNull();
  });

  it('passes date, désignation, rubrique, note and photo through, trimmed', () => {
    expect(
      toTransactionInput({
        ...base,
        montant: '1',
        designation: ' Gasoil ',
        rubriqueId: 7,
        note: ' ',
        photoUri: 'file:///x.jpg',
      }),
    ).toEqual({
      ok: true,
      input: {
        date: '2026-09-27',
        designation: 'Gasoil',
        rubriqueId: 7,
        entreeMillimes: 0,
        depenseMillimes: 1000,
        apporteur: null,
        note: null,
        photoUri: 'file:///x.jpg',
      },
    });
  });
});

describe('fromTransaction', () => {
  it('round-trips an entry being edited', () => {
    const entry: Transaction = {
      id: 1,
      caisseId: 1,
      date: '2026-01-02',
      designation: 'd',
      rubriqueId: 3,
      rubriqueNom: 'Mazout',
      entreeMillimes: 0,
      depenseMillimes: 1_500_250,
      apporteur: null,
      note: null,
      photoUri: 'file:///docs/photos/p.jpg',
      approvisionnementId: null,
      versementId: null,
      versementEmployeId: null,
    };

    const state = fromTransaction(entry);

    expect(state).toEqual({
      type: 'depense',
      montant: '1500,25',
      date: '2026-01-02',
      designation: 'd',
      rubriqueId: 3,
      apporteur: '',
      note: '',
      photoUri: 'file:///docs/photos/p.jpg',
    });
    expect(toTransactionInput(state)).toEqual({ ok: true, input: expect.objectContaining({ depenseMillimes: 1_500_250 }) });
  });

  it('reads an entrée as an entrée', () => {
    const state = fromTransaction({
      id: 1,
      caisseId: 1,
      date: '2026-01-02',
      designation: '',
      rubriqueId: null,
      rubriqueNom: null,
      entreeMillimes: 2_000_500,
      depenseMillimes: 0,
      apporteur: 'Amine',
      note: 'chèque',
      photoUri: null,
      approvisionnementId: null,
      versementId: null,
      versementEmployeId: null,
    });

    expect(state).toMatchObject({ type: 'entree', montant: '2000,5', apporteur: 'Amine', note: 'chèque' });
  });
});

describe('rubriques and the entry type', () => {
  const rubriques: Rubrique[] = [
    { id: 1, nom: 'Mazout', sens: 'depense', caisseId: null },
    { id: 2, nom: 'Alimentation caisse', sens: 'entree', caisseId: null },
    { id: 3, nom: 'Divers', sens: 'les_deux', caisseId: null },
  ];

  it('offers the rubriques of the right side, two-way ones included', () => {
    expect(rubriquesPour(rubriques, 'depense').map((r) => r.id)).toEqual([1, 3]);
    expect(rubriquesPour(rubriques, 'entree').map((r) => r.id)).toEqual([2, 3]);
  });

  it('clears a rubrique that does not fit the new type', () => {
    expect(switchType({ ...base, type: 'entree', rubriqueId: 2 }, 'depense', rubriques)).toMatchObject({
      type: 'depense',
      rubriqueId: null,
    });
  });

  it('forgets a rubrique deleted or merged away while the form was open', () => {
    // "Gérer les rubriques" can remove the selected one mid-entry; saving its
    // id would fail on the foreign key with a technical error.
    expect(dropMissingRubrique({ ...base, rubriqueId: 99 }, rubriques)).toMatchObject({ rubriqueId: null });
  });

  it('keeps a rubrique that still exists, and no rubrique as it is', () => {
    const withMazout = { ...base, rubriqueId: 1 };
    expect(dropMissingRubrique(withMazout, rubriques)).toBe(withMazout);
    expect(dropMissingRubrique(base, rubriques)).toBe(base);
  });

  it('keeps a two-way rubrique when switching', () => {
    expect(switchType({ ...base, rubriqueId: 3 }, 'entree', rubriques)).toMatchObject({ type: 'entree', rubriqueId: 3 });
  });
});

it('keeps the type and date for the next entry and clears the rest', () => {
  const filled = {
    ...base,
    type: 'entree' as const,
    date: '2026-01-05',
    montant: '5',
    designation: 'x',
    rubriqueId: 2,
    apporteur: 'A',
    note: 'n',
    photoUri: 'file:///x',
  };

  expect(nextAfterSave(filled)).toEqual(emptyTransactionForm('entree', '2026-01-05'));
});

describe('dropMissingRubriqueFilter', () => {
  const rubriques: Rubrique[] = [{ id: 1, nom: 'Mazout', sens: 'depense', caisseId: null }];

  it('goes back to every rubrique when the filtered one was deleted or merged away', () => {
    expect(dropMissingRubriqueFilter({ rubriqueId: 9, from: '2026-01-01' }, rubriques)).toEqual({
      rubriqueId: undefined,
      from: '2026-01-01',
    });
  });

  it('keeps a rubrique that still exists, "sans rubrique" and no filter as they are', () => {
    const mazout = { rubriqueId: 1 };
    const sans = { rubriqueId: null };
    const none = {};
    expect(dropMissingRubriqueFilter(mazout, rubriques)).toBe(mazout);
    expect(dropMissingRubriqueFilter(sans, rubriques)).toBe(sans);
    expect(dropMissingRubriqueFilter(none, rubriques)).toBe(none);
  });
});

describe('isFilterActive', () => {
  it('is off with no criterion', () => {
    expect(isFilterActive({})).toBe(false);
    expect(isFilterActive({ rubriqueId: undefined, from: undefined, to: undefined })).toBe(false);
  });

  it('is on for "sans rubrique", a rubrique or a date bound', () => {
    expect(isFilterActive({ rubriqueId: null })).toBe(true);
    expect(isFilterActive({ rubriqueId: 4 })).toBe(true);
    expect(isFilterActive({ from: '2026-01-01' })).toBe(true);
    expect(isFilterActive({ to: '2026-01-31' })).toBe(true);
  });
});

it('sums the entrées and dépenses of the rows shown', () => {
  expect(
    sumTransactions([
      { entreeMillimes: 5000, depenseMillimes: 0 },
      { entreeMillimes: 0, depenseMillimes: 3000 },
      { entreeMillimes: 0, depenseMillimes: 250 },
    ]),
  ).toEqual({ entreesMillimes: 5000, depensesMillimes: 3250 });
});
