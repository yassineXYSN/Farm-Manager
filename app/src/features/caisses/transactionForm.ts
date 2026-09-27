import type { Rubrique } from '../../db/rubriques';
import type { Transaction, TransactionFilter, TransactionInput } from '../../db/transactions';
import { readAmount } from '../../utils/amountInput';
import { millimesToInput } from '../../utils/currency';

// The entry form's state and its conversion to what the repository takes,
// kept free of React so every rule is unit-tested.

export type TypeOperation = 'entree' | 'depense';

/** What the form holds: the amount exactly as typed, text fields as typed. */
export interface TransactionFormState {
  type: TypeOperation;
  montant: string;
  date: string;
  designation: string;
  rubriqueId: number | null;
  apporteur: string;
  note: string;
  photoUri: string | null;
}

export type TransactionFormResult =
  | { ok: true; input: TransactionInput }
  | { ok: false; errors: { montant?: string } };

export function emptyTransactionForm(type: TypeOperation, date: string): TransactionFormState {
  return { type, montant: '', date, designation: '', rubriqueId: null, apporteur: '', note: '', photoUri: null };
}

export function fromTransaction(entry: Transaction): TransactionFormState {
  const type: TypeOperation = entry.entreeMillimes > 0 ? 'entree' : 'depense';
  return {
    type,
    montant: millimesToInput(type === 'entree' ? entry.entreeMillimes : entry.depenseMillimes),
    date: entry.date,
    designation: entry.designation,
    rubriqueId: entry.rubriqueId,
    apporteur: entry.apporteur ?? '',
    note: entry.note ?? '',
    photoUri: entry.photoUri,
  };
}

const optional = (value: string) => value.trim() || null;

export function toTransactionInput(state: TransactionFormState): TransactionFormResult {
  const montant = readAmount(state.montant);
  if (!montant.ok) {
    return { ok: false, errors: { montant: montant.error } };
  }
  const millimes = montant.millimes;
  const entree = state.type === 'entree';
  return {
    ok: true,
    input: {
      date: state.date,
      designation: state.designation.trim(),
      rubriqueId: state.rubriqueId,
      entreeMillimes: entree ? millimes : 0,
      depenseMillimes: entree ? 0 : millimes,
      // Who put the money in only means something for an entrée.
      apporteur: entree ? optional(state.apporteur) : null,
      note: optional(state.note),
      photoUri: state.photoUri,
    },
  };
}

/** The rubriques offered for this type of entry; two-way ones fit both. */
export function rubriquesPour(rubriques: Rubrique[], type: TypeOperation): Rubrique[] {
  return rubriques.filter((rubrique) => rubrique.sens === type || rubrique.sens === 'les_deux');
}

/** Changes the type, clearing a rubrique that does not fit it any more. */
export function switchType(state: TransactionFormState, type: TypeOperation, rubriques: Rubrique[]): TransactionFormState {
  const fits = state.rubriqueId === null || rubriquesPour(rubriques, type).some((r) => r.id === state.rubriqueId);
  return { ...state, type, rubriqueId: fits ? state.rubriqueId : null };
}

/**
 * Clears the rubrique if it no longer exists: "Gérer les rubriques" can
 * delete or merge away the selected one while the form is open.
 */
export function dropMissingRubrique(state: TransactionFormState, rubriques: Rubrique[]): TransactionFormState {
  if (state.rubriqueId === null || rubriques.some((rubrique) => rubrique.id === state.rubriqueId)) {
    return state;
  }
  return { ...state, rubriqueId: null };
}

/** After "Enregistrer et ajouter une autre": same type and day, the rest cleared. */
export function nextAfterSave(state: TransactionFormState): TransactionFormState {
  return emptyTransactionForm(state.type, state.date);
}

/**
 * Goes back to every rubrique when the filtered one no longer exists (deleted
 * or merged away from the Rubriques screen); "sans rubrique" is kept.
 */
export function dropMissingRubriqueFilter(filter: TransactionFilter, rubriques: Rubrique[]): TransactionFilter {
  const { rubriqueId } = filter;
  if (rubriqueId === undefined || rubriqueId === null || rubriques.some((rubrique) => rubrique.id === rubriqueId)) {
    return filter;
  }
  return { ...filter, rubriqueId: undefined };
}

export function isFilterActive(filter: TransactionFilter): boolean {
  return filter.rubriqueId !== undefined || Boolean(filter.from) || Boolean(filter.to);
}

export function sumTransactions(rows: { entreeMillimes: number; depenseMillimes: number }[]) {
  return rows.reduce(
    (totals, row) => ({
      entreesMillimes: totals.entreesMillimes + row.entreeMillimes,
      depensesMillimes: totals.depensesMillimes + row.depenseMillimes,
    }),
    { entreesMillimes: 0, depensesMillimes: 0 },
  );
}
