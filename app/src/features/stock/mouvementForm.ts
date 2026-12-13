import type { Mouvement, MouvementInput, SensStock } from '../../db/stock';
import { parseQuantite, quantiteEnInput } from '../../utils/quantite';

// The movement form's state is flat strings and numbers (see utils/forms.ts):
// the quantity stays text until "Enregistrer" turns it into thousandths.

export interface MouvementFormState {
  sens: SensStock;
  quantite: string;
  siteId: number | null;
  date: string;
  note: string;
}

export interface MouvementFormErrors {
  quantite?: string;
  site?: string;
}

export function emptyMouvementForm(sens: SensStock, siteId: number | null, date: string): MouvementFormState {
  return { sens, quantite: '', siteId, date, note: '' };
}

export const fromMouvement = (m: Mouvement): MouvementFormState => ({
  sens: m.sens,
  quantite: quantiteEnInput(m.quantiteMilli),
  siteId: m.siteId,
  date: m.date,
  note: m.note ?? '',
});

export function toMouvementInput(
  form: MouvementFormState,
  produitId: number,
): { ok: true; input: MouvementInput } | { ok: false; errors: MouvementFormErrors } {
  const errors: MouvementFormErrors = {};
  const quantiteMilli = parseQuantite(form.quantite);
  if (quantiteMilli === null || quantiteMilli === 0) {
    errors.quantite = 'Entrez une quantité supérieure à zéro. Ex. : 12 ou 2,5';
  }
  if (form.siteId === null) {
    errors.site = 'Choisissez le site.';
  }
  if (errors.quantite || errors.site) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    input: {
      produitId,
      siteId: form.siteId as number,
      date: form.date,
      sens: form.sens,
      quantiteMilli: quantiteMilli as number,
      note: form.note,
    },
  };
}
