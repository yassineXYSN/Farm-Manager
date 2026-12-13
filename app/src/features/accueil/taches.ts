import type { MaterialCommunityIcons } from '@expo/vector-icons';

import type { AccueilStock } from '../../db/accueil';
import type { Credit } from '../../db/credits';
import { plural } from '../../db/validate';
import { colors } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { daysBetween } from '../../utils/dates';
import { formatQuantite } from '../../utils/quantite';

// "À faire": only what is late, due soon or wrong, most urgent first. Standing
// balances (what employees are owed, total credits) are not tasks: they live
// in their own rows, so this list stays short enough to be read, and empty
// when nothing needs him.

/** A due date this many days away or fewer is "bientôt". */
export const JOURS_BIENTOT = 7;
/** A backup older than this many days is worth a reminder. */
export const JOURS_SAUVEGARDE = 7;

export type Cible = { ecran: 'CreditDetail'; creditId: number } | { ecran: 'ProduitDetail'; produitId: number } | { ecran: 'Parametres' };

export interface Tache {
  cle: string;
  ton: 'danger' | 'warning';
  icone: keyof typeof MaterialCommunityIcons.glyphMap;
  titre: string;
  detail: string;
  /** The amount or quantity on the right, already written, and its color. */
  valeur?: { texte: string; couleur: string };
  ouvrir: Cible;
}

interface Entree {
  today: string;
  /** Open credits; null when they could not be read. */
  credits: Credit[] | null;
  negatifs: AccueilStock['negatifs'] | null;
  /**
   * The day of the latest exported backup (null = never); undefined when not
   * known, or when there is nothing yet worth backing up.
   */
  sauvegarde?: string | null;
}

const cote = (credit: Credit) => (credit.type === 'client' ? 'On nous doit' : 'Nous devons');

/** When a credit is due, `jours` days from today: "en retard de 3 jours", "échéance demain"… */
export function echeance(jours: number): string {
  if (jours < 0) return `en retard de ${plural(-jours, 'jour')}`;
  if (jours === 0) return "échéance aujourd'hui";
  if (jours === 1) return 'échéance demain';
  return `échéance dans ${jours} jours`;
}

export function taches({ today, credits, negatifs, sauvegarde }: Entree): Tache[] {
  const liste: (Tache & { ordre: number })[] = [];

  for (const credit of credits ?? []) {
    if (!credit.dateEcheance) continue;
    const jours = daysBetween(today, credit.dateEcheance);
    if (jours > JOURS_BIENTOT) continue;
    const retard = jours < 0;
    liste.push({
      cle: `credit-${credit.id}`,
      ton: retard ? 'danger' : 'warning',
      icone: retard ? 'alert-circle' : 'calendar-clock',
      titre: credit.contrepartieNom,
      detail: `${cote(credit)} · ${echeance(jours)}`,
      valeur: { texte: formatDinars(credit.resteMillimes), couleur: credit.type === 'client' ? colors.success : colors.danger },
      ouvrir: { ecran: 'CreditDetail', creditId: credit.id },
      // The latest first among the late ones, the soonest first among those to come.
      ordre: retard ? 1000 + jours : 2000 + jours,
    });
  }

  for (const produit of negatifs ?? []) {
    liste.push({
      cle: `stock-${produit.id}`,
      ton: 'warning',
      icone: 'warehouse',
      titre: produit.nom,
      detail: 'Stock négatif : une entrée manque ?',
      valeur: { texte: formatQuantite(produit.totalMilli, produit.unite), couleur: colors.danger },
      ouvrir: { ecran: 'ProduitDetail', produitId: produit.id },
      ordre: 3000,
    });
  }

  if (sauvegarde === null) {
    liste.push({
      cle: 'sauvegarde',
      ton: 'danger',
      icone: 'content-save-alert-outline',
      titre: 'Aucune sauvegarde',
      detail: 'Tout est sur ce téléphone : faites-en une',
      ouvrir: { ecran: 'Parametres' },
      ordre: 1500,
    });
  } else if (sauvegarde !== undefined) {
    const jours = daysBetween(sauvegarde, today);
    if (jours > JOURS_SAUVEGARDE) {
      liste.push({
        cle: 'sauvegarde',
        ton: 'warning',
        icone: 'content-save-alert-outline',
        titre: 'Faire une sauvegarde',
        detail: `La dernière date d'il y a ${jours} jours`,
        ouvrir: { ecran: 'Parametres' },
        ordre: 3500,
      });
    }
  }

  return liste.sort((a, b) => a.ordre - b.ordre).map(({ ordre: _ordre, ...tache }) => tache);
}
