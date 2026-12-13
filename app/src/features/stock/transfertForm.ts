import type { TransfertInput } from '../../db/transfert';
import { parseQuantite } from '../../utils/quantite';

// The transfer form's state is flat strings and numbers (see utils/forms.ts):
// the quantity stays text until "Transférer" turns it into thousandths.

export interface TransfertFormState {
  produitId: number | null;
  siteSourceId: number | null;
  siteDestId: number | null;
  quantite: string;
  date: string;
  note: string;
}

export interface TransfertFormErrors {
  produit?: string;
  source?: string;
  dest?: string;
  quantite?: string;
}

export function emptyTransfertForm(produitId: number | null, siteSourceId: number | null, date: string): TransfertFormState {
  return { produitId, siteSourceId, siteDestId: null, quantite: '', date, note: '' };
}

/** `reste`: thousandths left at the source site, to stop a transfer of more than is there. */
export function toTransfertInput(
  form: TransfertFormState,
  reste: number,
  resteTexte: string,
): { ok: true; input: TransfertInput } | { ok: false; errors: TransfertFormErrors } {
  const errors: TransfertFormErrors = {};
  const quantiteMilli = parseQuantite(form.quantite);
  if (form.produitId === null) {
    errors.produit = 'Choisissez le produit.';
  }
  if (form.siteSourceId === null) {
    errors.source = 'Choisissez le site de départ.';
  }
  if (form.siteDestId === null) {
    errors.dest = "Choisissez le site d'arrivée.";
  } else if (form.siteDestId === form.siteSourceId) {
    errors.dest = 'Choisissez un autre site que celui de départ.';
  }
  if (quantiteMilli === null || quantiteMilli === 0) {
    errors.quantite = 'Entrez une quantité supérieure à zéro. Ex. : 12 ou 2,5';
  } else if (quantiteMilli > reste) {
    errors.quantite = `Il n'y en a pas autant sur ce site (maximum ${resteTexte}).`;
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    input: {
      produitId: form.produitId as number,
      siteSourceId: form.siteSourceId as number,
      siteDestId: form.siteDestId as number,
      date: form.date,
      quantiteMilli: quantiteMilli as number,
      note: form.note,
    },
  };
}
