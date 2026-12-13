import type { VenteInput } from '../../db/ventes';
import { readAmount } from '../../utils/amountInput';
import { parseDinars } from '../../utils/currency';

// The quick sale (home-screen widget "+ Vente"): as few fields as can be,
// every rule here and unit-tested. On credit, he types what was paid today,
// the way he says it ("il a payé 500, il doit le reste"): the credit is the
// rest. (The caisse and achat widgets share their normal forms' rules.)

export type ModeRapide = 'comptant' | 'credit';

/** "Payé aujourd'hui": empty = nothing paid, all on credit. */
function lirePaye(paye: string, total: number): { ok: true; credit: number } | { ok: false; error: string } {
  if (!paye.trim()) {
    return { ok: true, credit: total };
  }
  const millimes = parseDinars(paye);
  if (millimes === null) {
    return { ok: false, error: 'Montant invalide (exemple : 500 ou 500,250).' };
  }
  if (millimes >= total) {
    return { ok: false, error: 'Tout est payé : choisissez « Comptant ».' };
  }
  return { ok: true, credit: total - millimes };
}

// --- Vente ---

export interface VenteRapide {
  montant: string;
  mode: ModeRapide;
  paye: string;
  clientNom: string;
  date: string;
}

export interface VenteRapideErrors {
  site?: string;
  montant?: string;
  paye?: string;
  clientNom?: string;
}

export type VenteRapideResult = { ok: true; siteId: number; input: VenteInput } | { ok: false; errors: VenteRapideErrors };

export function toVenteRapide(siteId: number | null, state: VenteRapide): VenteRapideResult {
  const errors: VenteRapideErrors = {};
  if (siteId === null) {
    errors.site = 'Choisissez le site.';
  }
  const montant = readAmount(state.montant);
  if (!montant.ok) {
    errors.montant = montant.error;
  }
  let credit = 0;
  if (state.mode === 'credit') {
    if (!state.clientNom.trim()) {
      errors.clientNom = 'Indiquez le client qui doit le reste.';
    }
    if (montant.ok) {
      const paye = lirePaye(state.paye, montant.millimes);
      if (paye.ok) {
        credit = paye.credit;
      } else {
        errors.paye = paye.error;
      }
    }
  }
  if (siteId === null || !montant.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    siteId,
    input: {
      date: state.date,
      montantMillimes: montant.millimes,
      montantCreditMillimes: credit,
      clientNom: credit > 0 ? state.clientNom.trim() : null,
      dateEcheance: null,
      note: null,
    },
  };
}
