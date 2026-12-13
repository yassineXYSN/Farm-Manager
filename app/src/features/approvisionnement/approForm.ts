import type { ApprovisionnementInput, ApprovisionnementLigne, SourceAppro } from '../../db/approvisionnement';
import { readAmount } from '../../utils/amountInput';
import { millimesToInput } from '../../utils/currency';

// The purchase form's state and its conversion to what the repository takes,
// kept free of React so every rule is unit-tested.

/** The one line every achat form shows (R27). */
export const ACHAT_A_CREDIT = 'Un achat est toujours à crédit : il apparaît dans Crédits, « Nous devons ».';

/** The two ledgers, in his words: 'interne' = de notre société, 'externe' = hors société. */
export const SOURCES: { value: SourceAppro; label: string }[] = [
  { value: 'interne', label: 'De notre société' },
  { value: 'externe', label: 'Hors société' },
];

/**
 * What the form holds: amounts and the quantity exactly as typed. An achat is
 * always entirely à crédit (R27): no payment mode, no caisse; its supplier is
 * owed the valeur, in Crédits.
 */
export interface ApproFormState {
  source: SourceAppro;
  date: string;
  produit: string;
  quantite: string;
  unite: string;
  valeur: string;
  numBonLivraison: string;
  fournisseurNom: string;
  dateEcheance: string | null;
  photoUri: string | null;
  /** Not shown; kept from the scan (Phase 6) so an edit does not lose it. */
  ocrRawText: string | null;
  note: string;
  /** R31: the caisse it is linked to, a label only (no money moves). */
  caisseId: number | null;
}

export interface ApproFormErrors {
  produit?: string;
  quantite?: string;
  valeur?: string;
  fournisseurNom?: string;
}

export type ApproFormResult = { ok: true; input: ApprovisionnementInput } | { ok: false; errors: ApproFormErrors };

export function emptyApproForm(source: SourceAppro, date: string): ApproFormState {
  return {
    source,
    date,
    produit: '',
    quantite: '',
    unite: '',
    valeur: '',
    numBonLivraison: '',
    fournisseurNom: '',
    dateEcheance: null,
    photoUri: null,
    ocrRawText: null,
    note: '',
    caisseId: null,
  };
}

/** 2.5 → "2,5": a quantity written the French way. */
export const formatQuantite = (quantite: number) => String(quantite).replace('.', ',');

export function fromAppro(achat: ApprovisionnementLigne): ApproFormState {
  return {
    source: achat.source,
    date: achat.date,
    produit: achat.produit,
    quantite: achat.quantite === null ? '' : formatQuantite(achat.quantite),
    unite: achat.unite ?? '',
    valeur: millimesToInput(achat.valeurMillimes),
    numBonLivraison: achat.numBonLivraison ?? '',
    fournisseurNom: achat.fournisseurNom ?? '',
    dateEcheance: achat.creditDateEcheance,
    photoUri: achat.photoUri,
    ocrRawText: achat.ocrRawText,
    note: achat.note ?? '',
    caisseId: achat.caisseId,
  };
}

/** An achat paid cash before R27: it stays without credit, so its supplier may stay unknown. */
export const estAchatComptant = (achat: ApprovisionnementLigne | null) => achat !== null && achat.montantCreditMillimes === 0;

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

/**
 * Every problem at once, each under its field. The supplier is required:
 * he is owed the purchase (R27), except on an old achat paid cash
 * (`fournisseurFacultatif`).
 */
export function toApproInput(state: ApproFormState, { fournisseurFacultatif = false } = {}): ApproFormResult {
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
  if (!fournisseurFacultatif && !state.fournisseurNom.trim()) {
    errors.fournisseurNom = 'Indiquez le fournisseur : un achat est toujours à crédit.';
  }
  if (!valeur.ok || !quantite.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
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
      fournisseurNom: optional(state.fournisseurNom),
      dateEcheance: state.dateEcheance,
      photoUri: state.photoUri,
      ocrRawText: state.ocrRawText,
      note: optional(state.note),
      caisseId: state.caisseId,
    },
  };
}

/** After "Enregistrer et en ajouter un autre": same side and day, the rest cleared. */
export function nextApproAfterSave(state: ApproFormState): ApproFormState {
  return emptyApproForm(state.source, state.date);
}
