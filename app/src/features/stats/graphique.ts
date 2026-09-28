import { graduations, type Graduations } from '../../utils/currency';
import { formatMoisCourt } from '../../utils/dates';

// What the month chart draws, kept free of React so the layout is tested:
// which series, which bars, which labels, which scale.

export interface SerieMois {
  nom: string;
  couleur: string;
  /** One value per month, in the months' order. */
  valeursMillimes: number[];
}

/** One bar, in the shape react-native-gifted-charts takes. */
export interface Barre {
  value: number;
  frontColor: string;
  /** Gap after this bar: small inside a month's pair, wider between months. */
  spacing: number;
  /** On a month's first bar only: the label spans the month's bars. */
  label?: string;
  labelWidth?: number;
}

export interface Graphique {
  barres: Barre[];
  /** The series actually drawn (those with something in them), for the legend. */
  series: SerieMois[];
  barWidth: number;
  graduations: Graduations;
  /** Width of the value axis, for its longest label. */
  largeurAxe: number;
}

const BARRE_SEULE = 24;
const BARRE_PAIRE = 16;
const ECART_PAIRE = 2;
const ECART_MOIS = 20;
// Roughly the width of one digit at the axis font size, and the padding around them.
const LARGEUR_CHIFFRE = 7;
const MARGE_AXE = 8;

/**
 * The month, and under it the year on the first month, each January and the
 * last month — the chart opens scrolled to the end, which must say its year.
 */
function libelle(mois: string, index: number, nombre: number): string {
  const annee = index === 0 || index === nombre - 1 || mois.endsWith('-01') ? mois.slice(0, 4) : '';
  return `${formatMoisCourt(mois)}\n${annee}`;
}

/** null when there is nothing to draw: no month, or only zeros. */
export function graphiqueMois(mois: string[], series: SerieMois[]): Graphique | null {
  const visibles = series.filter((serie) => serie.valeursMillimes.some((valeur) => valeur > 0));
  if (mois.length === 0 || visibles.length === 0) {
    return null;
  }
  const barWidth = visibles.length > 1 ? BARRE_PAIRE : BARRE_SEULE;
  const barres = mois.flatMap((m, index) =>
    visibles.map((serie, rang): Barre => {
      const barre: Barre = {
        value: serie.valeursMillimes[index],
        frontColor: serie.couleur,
        spacing: rang === visibles.length - 1 ? ECART_MOIS : ECART_PAIRE,
      };
      // The label box is labelWidth + spacing wide, centred on the month's bars.
      return rang === 0 ? { ...barre, label: libelle(m, index, mois.length), labelWidth: barWidth * visibles.length } : barre;
    }),
  );
  const echelle = graduations(Math.max(...visibles.flatMap((serie) => serie.valeursMillimes)));
  const plusLong = Math.max(...echelle.libelles.map((texte) => texte.length));
  return {
    barres,
    series: visibles,
    barWidth,
    graduations: echelle,
    largeurAxe: Math.max(24, plusLong * LARGEUR_CHIFFRE + MARGE_AXE),
  };
}
