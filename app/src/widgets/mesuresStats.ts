import { formatDinars } from '../utils/currency';

// The sums of the « Chiffres » widget (WidgetStats.tsx). A widget cannot
// measure its text, so the sizes are worked out here from the widget's size in
// dp and the width of the faces (Barlow Condensed ExtraBold: a digit or letter
// is at most 0.46 em, a space or comma 0.2 em; measured, then rounded up).

const NBSP = ' ';

/** Padding of the card, the gap between its two columns and between its two rows (dp). */
export const PAD_H = 12;
export const PAD_V = 8;
export const ECART = 8;
export const ECART_LIGNES = 4;

const TAILLE_PIED = 10;
const TAILLE_PETIT_MAX = 11;
const TAILLE_PETIT_MIN = 9;
/** Smallest figure that is still readable at arm's length, and the largest that suits a card. */
const FIGURE_MIN = 14;
const FIGURE_MAX = 30;
/** Under this size a figure is shortened (« 12,5 k DT ») rather than shrunk further. */
const FIGURE_COMPLETE_MIN = 18;
/** Height of a line of text, in times its size: the faces' ascent + descent, with a little air. */
const LIGNE = 1.25;
const LARGEUR_PAR_DEFAUT = 280;
const HAUTEUR_PAR_DEFAUT = 130;
/** The footer is kept only while the figures can stay at least this large with it. */
const FIGURE_AVEC_PIED_MIN = 16;

const largeur = (texte: string, taille: number, lettre: number, separateur: number) =>
  [...texte].reduce((somme, c) => somme + (/[\s,.]/.test(c) ? separateur : lettre), 0) * taille;

export const largeurFigure = (texte: string, taille: number) => largeur(texte, taille, 0.5, 0.23);
const largeurPetit = (texte: string, taille: number) => largeur(texte, taille, 0.6, 0.25);

/**
 * « 12 345 250 → 12,3 k DT », « 2 500 000 000 → 2,5 M DT »: one decimal, the
 * unit always written. Under 1 000 DT there is nothing to shorten.
 */
export function montantCourt(millimes: number): string {
  const dinars = Math.abs(millimes) / 1000;
  if (dinars < 1000) {
    return formatDinars(millimes);
  }
  const milliers = Math.round(dinars / 100) / 10;
  const [valeur, unite] = milliers < 1000 ? [milliers, 'k'] : [Math.round(dinars / 100_000) / 10, 'M'];
  return `${millimes < 0 ? '−' : ''}${String(valeur).replace('.', ',')}${NBSP}${unite}${NBSP}DT`;
}

export interface MiseEnPage {
  /** Width of each of the two columns. */
  largeurTuile: number;
  /** Size of the four figures (the same for all, so the grid reads as one). */
  taille: number;
  /** Size of the labels, the « dont N en retard » lines and the footer. */
  taillePetit: number;
  /** The four amounts as written: in full, or shortened when they do not fit. */
  textes: string[];
  avecPied: boolean;
}

/**
 * Sizes for a card of `largeur` × `hauteur` dp holding four amounts (two rows
 * of two). `lignesRetard` = how many of the two rows carry a « dont N en
 * retard » line. An amount is shortened only when it does not fit in full at
 * 18; the figures never get smaller than 14.
 */
export function miseEnPage(montants: number[], largeurCarte: number, hauteurCarte: number, lignesRetard: number): MiseEnPage {
  const largeurTotale = largeurCarte > 0 ? largeurCarte : LARGEUR_PAR_DEFAUT;
  const hauteur = hauteurCarte > 0 ? hauteurCarte : HAUTEUR_PAR_DEFAUT;
  const largeurTuile = Math.floor((largeurTotale - 2 * PAD_H - ECART) / 2);

  let taillePetit = TAILLE_PETIT_MAX;
  while (taillePetit > TAILLE_PETIT_MIN && largeurPetit('dont 99 en retard', taillePetit) > largeurTuile) {
    taillePetit--;
  }
  const sansPied = 2 * PAD_V + ECART_LIGNES + (2 + lignesRetard) * taillePetit * LIGNE;
  const pied = TAILLE_PIED * LIGNE + 2;
  // Two rows of (label + figure) share what is left of the card's height.
  const taillePour = (fixe: number) => Math.floor((hauteur - fixe) / (2 * LIGNE));
  const avecPied = taillePour(sansPied + pied) >= FIGURE_AVEC_PIED_MIN;
  const taillePlafond = Math.min(FIGURE_MAX, Math.max(FIGURE_MIN, taillePour(sansPied + (avecPied ? pied : 0))));

  const complets = montants.map((m) => formatDinars(m));
  const tient = (texte: string, taille: number) => largeurFigure(texte, taille) <= largeurTuile;
  const plancher = Math.min(FIGURE_COMPLETE_MIN, taillePlafond);
  const resultat = (taille: number, textes: string[]): MiseEnPage => ({ largeurTuile, taille, taillePetit, textes, avecPied });

  for (let taille = taillePlafond; taille >= plancher; taille--) {
    if (complets.every((texte) => tient(texte, taille))) {
      return resultat(taille, complets);
    }
  }
  const choisis = complets.map((texte, i) => (tient(texte, plancher) ? texte : montantCourt(montants[i])));
  for (let taille = taillePlafond; taille > FIGURE_MIN; taille--) {
    if (choisis.every((texte) => tient(texte, taille))) {
      return resultat(taille, choisis);
    }
  }
  return resultat(FIGURE_MIN, choisis);
}
