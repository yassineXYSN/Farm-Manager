import type { Vente, VenteInput } from '../../db/ventes';
import { readAmount } from '../../utils/amountInput';
import { millimesToInput } from '../../utils/currency';

// The sale form's state and its conversion to what the repository takes,
// kept free of React so every rule is unit-tested.

export type ModePaiement = 'comptant' | 'credit';

/** What the form holds: amounts exactly as typed. */
export interface VenteFormState {
  date: string;
  /** Full value of what was sold. */
  montant: string;
  mode: ModePaiement;
  /** Part not paid on the day (À crédit only). */
  montantCredit: string;
  clientNom: string;
  dateEcheance: string | null;
  note: string;
}

export interface VenteFormErrors {
  montant?: string;
  montantCredit?: string;
  clientNom?: string;
}

export type VenteFormResult = { ok: true; input: VenteInput } | { ok: false; errors: VenteFormErrors };

export function emptyVenteForm(date: string): VenteFormState {
  return { date, montant: '', mode: 'comptant', montantCredit: '', clientNom: '', dateEcheance: null, note: '' };
}

export function fromVente(vente: Vente): VenteFormState {
  const surCredit = vente.montantCreditMillimes > 0;
  return {
    date: vente.date,
    montant: millimesToInput(vente.montantMillimes),
    mode: surCredit ? 'credit' : 'comptant',
    montantCredit: surCredit ? millimesToInput(vente.montantCreditMillimes) : '',
    clientNom: vente.clientNom ?? '',
    dateEcheance: vente.creditDateEcheance,
    note: vente.note ?? '',
  };
}

/** Every problem at once, each under its field. */
export function toVenteInput(state: VenteFormState): VenteFormResult {
  const errors: VenteFormErrors = {};
  const montant = readAmount(state.montant);
  if (!montant.ok) {
    errors.montant = montant.error;
  }
  let montantCreditMillimes = 0;
  if (state.mode === 'credit') {
    const credit = readAmount(state.montantCredit, {
      missing: 'Indiquez le montant à crédit.',
      zero: 'Le montant à crédit doit être supérieur à zéro.',
    });
    if (!credit.ok) {
      errors.montantCredit = credit.error;
    } else if (montant.ok && credit.millimes > montant.millimes) {
      errors.montantCredit = 'Le montant à crédit ne peut pas dépasser le montant de la vente.';
    } else {
      montantCreditMillimes = credit.millimes;
    }
    if (!state.clientNom.trim()) {
      errors.clientNom = 'Indiquez le client qui achète à crédit.';
    }
  }
  if (!montant.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  const credit = state.mode === 'credit';
  return {
    ok: true,
    input: {
      date: state.date,
      montantMillimes: montant.millimes,
      // "Comptant" means fully paid: whatever was typed in the credit fields is dropped.
      montantCreditMillimes: credit ? montantCreditMillimes : 0,
      clientNom: credit ? state.clientNom.trim() : null,
      dateEcheance: credit ? state.dateEcheance : null,
      note: state.note.trim() || null,
    },
  };
}

/** After "Enregistrer et ajouter une autre": same day and same Comptant / À crédit. */
export function nextVenteAfterSave(state: VenteFormState): VenteFormState {
  return { ...emptyVenteForm(state.date), mode: state.mode };
}
