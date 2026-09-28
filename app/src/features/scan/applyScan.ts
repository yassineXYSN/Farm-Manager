import { millimesToInput } from '../../utils/currency';
import type { ChampsLus } from '../../utils/ocr/types';
import type { ApproFormState } from '../approvisionnement/approForm';
import type { ScanResultat } from './lecture';

// How a scan pre-fills the purchase form. A scan never overwrites what the
// farmer typed: it fills a field only if the field still holds what the form
// started with, or what the previous scan put there.

export type ChampScanne = 'date' | 'valeur' | 'numBonLivraison' | 'fournisseurNom';
/** What the scan read, as the form fields hold it. */
export type ValeursLues = Partial<Record<ChampScanne, string>>;

const CHAMPS: ChampScanne[] = ['date', 'valeur', 'numBonLivraison', 'fournisseurNom'];

const NOMS: Record<ChampScanne, string> = {
  date: 'la date',
  valeur: 'la valeur',
  numBonLivraison: 'le n° de bon de livraison',
  fournisseurNom: 'le fournisseur',
};

export function valeursDuScan(champs: ChampsLus): ValeursLues {
  const lus: ValeursLues = {};
  if (champs.date) {
    lus.date = champs.date.valeur;
  }
  if (champs.montantMillimes) {
    lus.valeur = millimesToInput(champs.montantMillimes.valeur);
  }
  if (champs.numBonLivraison) {
    lus.numBonLivraison = champs.numBonLivraison.valeur;
  }
  if (champs.fournisseur) {
    lus.fournisseurNom = champs.fournisseur.valeur;
  }
  return lus;
}

/**
 * The form after a scan. `baseline` is what the form started with,
 * `precedent` what the previous scan read (empty for the first one).
 */
export function appliquerScan(
  form: ApproFormState,
  baseline: ApproFormState,
  precedent: ValeursLues,
  scan: ScanResultat,
): { form: ApproFormState; lus: ValeursLues } {
  const lus = valeursDuScan(scan.champs);
  const next: ApproFormState = { ...form, photoUri: scan.documentUri, ocrRawText: scan.texte || null };
  for (const champ of CHAMPS) {
    const current = form[champ];
    const untouched = current === baseline[champ] || (precedent[champ] !== undefined && current === precedent[champ]);
    if (!untouched) {
      continue;
    }
    // A guess of the previous document that this one does not confirm goes back to the start value.
    next[champ] = lus[champ] ?? baseline[champ];
  }
  return { form: next, lus };
}

/**
 * Under a field: "Lu sur la facture" while it holds what was read, or what
 * was read, to use instead, when it holds something else.
 */
export function etatChamp(
  form: ApproFormState,
  lus: ValeursLues,
  champ: ChampScanne,
): { lu: true } | { lu: false; suggestion: string } | null {
  const lu = lus[champ];
  if (lu === undefined) {
    return null;
  }
  return form[champ] === lu ? { lu: true } : { lu: false, suggestion: lu };
}

/** The fields the scan could not read, in his words ("la date", "le fournisseur"…). */
export function champsNonLus(lus: ValeursLues): string[] {
  return CHAMPS.filter((champ) => lus[champ] === undefined).map((champ) => NOMS[champ]);
}
