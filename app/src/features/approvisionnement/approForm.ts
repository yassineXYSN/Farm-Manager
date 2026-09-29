import type { ApprovisionnementInput, ApprovisionnementLigne, SourceAppro } from '../../db/approvisionnement';
import { readAmount } from '../../utils/amountInput';
import { millimesToInput } from '../../utils/currency';

// The purchase form's state and its conversion to what the repository takes,
// kept free of React so every rule is unit-tested.

export type ModePaiement = 'comptant' | 'credit';

/** The two ledgers, in his words: 'interne' = de notre société, 'externe' = hors société. */
export const SOURCES: { value: SourceAppro; label: string }[] = [
  { value: 'interne', label: 'De notre société' },
  { value: 'externe', label: 'Hors société' },
];

/** What the form holds: amounts and the quantity exactly as typed. */
export interface ApproFormState {
  source: SourceAppro;
  date: string;
  produit: string;
  quantite: string;
  unite: string;
  valeur: string;
  numBonLivraison: string;
  fournisseurNom: string;
  mode: ModePaiement;
  /** Part not paid on delivery (À crédit only). */
  montantCredit: string;
  dateEcheance: string | null;
  photoUri: string | null;
  /** Not shown; kept from the scan (Phase 6) so an edit does not lose it. */
  ocrRawText: string | null;
  note: string;
  /** De notre société: the caisse it was paid from, where its value becomes a dépense. */
  caisseId: number | null;
  /** That dépense's rubrique; null = found from the product. */
  rubriqueId: number | null;
}

export interface ApproFormErrors {
  produit?: string;
  quantite?: string;
  valeur?: string;
  montantCredit?: string;
  fournisseurNom?: string;
}

export type ApproFormResult = { ok: true; input: ApprovisionnementInput } | { ok: false; errors: ApproFormErrors };

export function emptyApproForm(source: SourceAppro, date: string, caisseId: number | null = null): ApproFormState {
  return {
    source,
    date,
    produit: '',
    quantite: '',
    unite: '',
    valeur: '',
    numBonLivraison: '',
    fournisseurNom: '',
    mode: 'comptant',
    montantCredit: '',
    dateEcheance: null,
    photoUri: null,
    ocrRawText: null,
    note: '',
    caisseId,
    rubriqueId: null,
  };
}

/** 2.5 → "2,5": a quantity written the French way. */
export const formatQuantite = (quantite: number) => String(quantite).replace('.', ',');

export function fromAppro(achat: ApprovisionnementLigne): ApproFormState {
  const surCredit = achat.montantCreditMillimes > 0;
  return {
    source: achat.source,
    date: achat.date,
    produit: achat.produit,
    quantite: achat.quantite === null ? '' : formatQuantite(achat.quantite),
    unite: achat.unite ?? '',
    valeur: millimesToInput(achat.valeurMillimes),
    numBonLivraison: achat.numBonLivraison ?? '',
    fournisseurNom: achat.fournisseurNom ?? '',
    mode: surCredit ? 'credit' : 'comptant',
    montantCredit: surCredit ? millimesToInput(achat.montantCreditMillimes) : '',
    dateEcheance: achat.creditDateEcheance,
    photoUri: achat.photoUri,
    ocrRawText: achat.ocrRawText,
    note: achat.note ?? '',
    caisseId: achat.caisseId,
    rubriqueId: achat.caisseId === null ? null : achat.depenseRubriqueId,
  };
}

type QuantiteReading = { ok: true; quantite: number | null } | { ok: false; error: string };

/** Optional; "20", "2,5" or "2.5". */
function readQuantite(typed: string): QuantiteReading {
  const text = typed.replace(/\s/g, '');
  if (!text) {
    return { ok: true, quantite: null };
  }
  if (!/^\d+([.,]\d+)?$/.test(text)) {
    return { ok: false, error: 'Quantité invalide (exemple : 20 ou 2,5).' };
  }
  const quantite = Number(text.replace(',', '.'));
  if (quantite === 0) {
    return { ok: false, error: 'La quantité doit être supérieure à zéro.' };
  }
  return { ok: true, quantite };
}

const optional = (value: string) => value.trim() || null;

/** Every problem at once, each under its field. */
export function toApproInput(state: ApproFormState): ApproFormResult {
  const errors: ApproFormErrors = {};
  const produit = state.produit.trim();
  if (!produit) {
    errors.produit = 'Indiquez ce qui a été acheté.';
  }
  const quantite = readQuantite(state.quantite);
  if (!quantite.ok) {
    errors.quantite = quantite.error;
  }
  const valeur = readAmount(state.valeur, {
    missing: 'Indiquez la valeur.',
    zero: 'La valeur doit être supérieure à zéro.',
  });
  if (!valeur.ok) {
    errors.valeur = valeur.error;
  }
  let montantCreditMillimes = 0;
  if (state.mode === 'credit') {
    const credit = readAmount(state.montantCredit, {
      missing: 'Indiquez le montant à crédit.',
      zero: 'Le montant à crédit doit être supérieur à zéro.',
    });
    if (!credit.ok) {
      errors.montantCredit = credit.error;
    } else if (valeur.ok && credit.millimes > valeur.millimes) {
      errors.montantCredit = 'Le montant à crédit ne peut pas dépasser la valeur.';
    } else {
      montantCreditMillimes = credit.millimes;
    }
    if (!state.fournisseurNom.trim()) {
      errors.fournisseurNom = 'Indiquez le fournisseur qui fait crédit.';
    }
  }
  if (!valeur.ok || !quantite.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  const credit = state.mode === 'credit';
  return {
    ok: true,
    input: {
      source: state.source,
      date: state.date,
      produit,
      quantite: quantite.quantite,
      // A unit means nothing without a quantity.
      unite: quantite.quantite === null ? null : optional(state.unite),
      valeurMillimes: valeur.millimes,
      numBonLivraison: optional(state.numBonLivraison),
      // A supplier can be named for a cash purchase too; it is required only on credit.
      fournisseurNom: optional(state.fournisseurNom),
      montantCreditMillimes: credit ? montantCreditMillimes : 0,
      dateEcheance: credit ? state.dateEcheance : null,
      photoUri: state.photoUri,
      ocrRawText: state.ocrRawText,
      note: optional(state.note),
      // Only a purchase de notre société is paid from one of his caisses.
      caisseId: state.source === 'interne' ? state.caisseId : null,
      rubriqueId: state.source === 'interne' && state.caisseId !== null ? state.rubriqueId : null,
    },
  };
}

/** After "Enregistrer et ajouter une autre": same side, day, caisse and Comptant / À crédit. */
export function nextApproAfterSave(state: ApproFormState): ApproFormState {
  return { ...emptyApproForm(state.source, state.date, state.caisseId), mode: state.mode };
}
