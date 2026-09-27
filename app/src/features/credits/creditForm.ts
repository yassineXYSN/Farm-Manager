import type { Credit, CreditType, StandaloneCreditInput } from '../../db/credits';
import { readAmount } from '../../utils/amountInput';
import { millimesToInput } from '../../utils/currency';

// The standalone credit form's state and its conversion to what the
// repository takes, kept free of React so every rule is unit-tested.

const SIDE_LABELS: Record<CreditType, string> = { client: 'On nous doit', fournisseur: 'Nous devons' };

/** The two sides of a credit, in his words (decision R9). */
export const sideLabel = (type: CreditType) => SIDE_LABELS[type];

/** A standalone debt can be owed by a buyer, but also a worker or a neighbour. */
export const nomLabel = (type: CreditType) => (type === 'client' ? 'Client / personne' : 'Fournisseur');

/** What the form holds: the amount exactly as typed. */
export interface CreditFormState {
  type: CreditType;
  nom: string;
  montant: string;
  motif: string;
  date: string;
  dateEcheance: string | null;
}

export interface CreditFormErrors {
  nom?: string;
  montant?: string;
  motif?: string;
}

export type CreditFormResult = { ok: true; input: StandaloneCreditInput } | { ok: false; errors: CreditFormErrors };

export function emptyCreditForm(date: string): CreditFormState {
  return { type: 'client', nom: '', montant: '', motif: '', date, dateEcheance: null };
}

export function fromCredit(credit: Credit): CreditFormState {
  return {
    type: credit.type,
    nom: credit.contrepartieNom,
    montant: millimesToInput(credit.montantTotalMillimes),
    motif: credit.motif ?? '',
    date: credit.dateCreation,
    dateEcheance: credit.dateEcheance,
  };
}

/** Every problem at once, each under its field. */
export function toStandaloneCreditInput(state: CreditFormState): CreditFormResult {
  const errors: CreditFormErrors = {};
  const nom = state.nom.trim();
  if (!nom) {
    errors.nom = state.type === 'client' ? 'Indiquez le nom de la personne.' : 'Indiquez le fournisseur.';
  }
  const montant = readAmount(state.montant);
  if (!montant.ok) {
    errors.montant = montant.error;
  }
  const motif = state.motif.trim();
  if (!motif) {
    errors.motif = 'Indiquez le motif.';
  }
  if (!montant.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    input: {
      type: state.type,
      nom,
      montantMillimes: montant.millimes,
      motif,
      date: state.date,
      dateEcheance: state.dateEcheance,
    },
  };
}
