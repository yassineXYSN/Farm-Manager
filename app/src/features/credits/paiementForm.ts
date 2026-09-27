import type { Paiement, PaiementInput } from '../../db/credits';
import { readAmount } from '../../utils/amountInput';
import { formatDinars, millimesToInput } from '../../utils/currency';

// The payment form's state and its conversion, kept free of React.

export interface PaiementFormState {
  date: string;
  montant: string;
  note: string;
}

export type PaiementFormResult = { ok: true; input: PaiementInput } | { ok: false; errors: { montant?: string } };

export function emptyPaiementForm(date: string): PaiementFormState {
  return { date, montant: '', note: '' };
}

export function fromPaiement(paiement: Paiement): PaiementFormState {
  return { date: paiement.date, montant: millimesToInput(paiement.montantMillimes), note: paiement.note ?? '' };
}

/**
 * `resteMillimes` = the most this payment can be: what is still owed, plus
 * the payment's own amount when it is being corrected.
 */
export function toPaiementInput(state: PaiementFormState, resteMillimes: number): PaiementFormResult {
  const montant = readAmount(state.montant);
  if (!montant.ok) {
    return { ok: false, errors: { montant: montant.error } };
  }
  if (montant.millimes > resteMillimes) {
    return { ok: false, errors: { montant: `Ce paiement dépasse le reste à payer (${formatDinars(resteMillimes)}).` } };
  }
  return { ok: true, input: { date: state.date, montantMillimes: montant.millimes, note: state.note.trim() || null } };
}
