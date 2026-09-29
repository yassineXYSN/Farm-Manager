import type { ApprovisionnementInput, SourceAppro } from '../../db/approvisionnement';
import type { TransactionInput } from '../../db/transactions';
import type { VenteInput } from '../../db/ventes';
import { readAmount } from '../../utils/amountInput';
import { parseDinars } from '../../utils/currency';

// The three quick-add forms (home-screen widgets): as few fields as can be,
// every rule here and unit-tested. On credit, he types what was paid today,
// the way he says it ("il a payé 500, il doit le reste"): the credit is the
// rest.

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

// --- Caisse ---

export interface OperationRapide {
  type: 'entree' | 'depense';
  montant: string;
  designation: string;
  rubriqueId: number | null;
  date: string;
}

export type OperationResult =
  | { ok: true; caisseId: number; input: TransactionInput }
  | { ok: false; errors: { caisse?: string; montant?: string } };

export function toOperationRapide(caisseId: number | null, state: OperationRapide): OperationResult {
  const montant = readAmount(state.montant);
  const errors: { caisse?: string; montant?: string } = {};
  if (caisseId === null) {
    errors.caisse = 'Choisissez la caisse.';
  }
  if (!montant.ok) {
    errors.montant = montant.error;
  }
  if (caisseId === null || !montant.ok) {
    return { ok: false, errors };
  }
  const entree = state.type === 'entree';
  return {
    ok: true,
    caisseId,
    input: {
      date: state.date,
      designation: state.designation.trim(),
      rubriqueId: state.rubriqueId,
      entreeMillimes: entree ? montant.millimes : 0,
      depenseMillimes: entree ? 0 : montant.millimes,
    },
  };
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

// --- Achat ---

export interface AchatRapide {
  source: SourceAppro;
  produit: string;
  valeur: string;
  mode: ModeRapide;
  paye: string;
  fournisseurNom: string;
  numBonLivraison: string;
  caisseId: number | null;
  rubriqueId: number | null;
  date: string;
}

export interface AchatRapideErrors {
  produit?: string;
  valeur?: string;
  paye?: string;
  fournisseurNom?: string;
}

export type AchatRapideResult = { ok: true; input: ApprovisionnementInput } | { ok: false; errors: AchatRapideErrors };

export function toAchatRapide(state: AchatRapide): AchatRapideResult {
  const errors: AchatRapideErrors = {};
  const produit = state.produit.trim();
  if (!produit) {
    errors.produit = 'Indiquez ce qui a été acheté.';
  }
  const valeur = readAmount(state.valeur, { missing: 'Indiquez la valeur.', zero: 'La valeur doit être supérieure à zéro.' });
  if (!valeur.ok) {
    errors.valeur = valeur.error;
  }
  let credit = 0;
  if (state.mode === 'credit') {
    if (!state.fournisseurNom.trim()) {
      errors.fournisseurNom = 'Indiquez le fournisseur qui fait crédit.';
    }
    if (valeur.ok) {
      const paye = lirePaye(state.paye, valeur.millimes);
      if (paye.ok) {
        credit = paye.credit;
      } else {
        errors.paye = paye.error;
      }
    }
  }
  if (!valeur.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  const interne = state.source === 'interne';
  return {
    ok: true,
    input: {
      source: state.source,
      date: state.date,
      produit,
      valeurMillimes: valeur.millimes,
      numBonLivraison: state.numBonLivraison.trim() || null,
      fournisseurNom: state.fournisseurNom.trim() || null,
      montantCreditMillimes: credit,
      dateEcheance: null,
      caisseId: interne ? state.caisseId : null,
      rubriqueId: interne && state.caisseId !== null ? state.rubriqueId : null,
    },
  };
}
