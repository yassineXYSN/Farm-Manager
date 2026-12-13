import type { LigneStock } from '../../db/importStock';
import { normalizeLabel } from '../../db/seed/rubriques';
import { dateDeSerieExcel, dateDeTexte } from '../../utils/dates';
import { nombreEnMilli, parseQuantite } from '../../utils/quantite';
import type { ClasseurLu, FeuilleLue, ValeurCellule } from '../../utils/xlsxLecture';

// What his stock workbook means: a "Mouvements" sheet with a header row
// "Date | Site | Produit | Mouvement | Quantité | Note" in its first rows, one
// movement per row (Entree / Sortie). Its "Note" column carries the unit (l,
// kg…) of the product; anything else written there is a real note. The
// "Stock actuel" sheet is ignored on purpose: it is a formula over the
// movements (and wrong for some sites), the app computes the stock itself.
// Pure: the tests run it on his real workbook.

/** How far down the header is looked for. */
const LIGNES_ENTETE = 40;

type Role = 'date' | 'site' | 'produit' | 'mouvement' | 'quantite' | 'note';

const ROLES: [Role, RegExp][] = [
  ['date', /^date$/],
  ['site', /^(site|lieu|depot)/],
  ['produit', /^(produit|article)/],
  ['mouvement', /^(mouvement|sens)/],
  ['quantite', /^(quantite|qte)/],
  ['note', /^(note|unite|remarque|observation)/],
];

const UNITE = /^(mg|g|kg|t|tonnes?|ml|cl|l|litres?|u|unites?|pieces?|pcs|sacs?|boites?|bidons?|bouteilles?)$/;

export interface LigneIgnoree {
  ligneExcel: number;
  texte: string;
  raison: string;
}

export interface StockLu {
  lignes: LigneStock[];
  /** Rows with text but nothing the app can record, shown in the preview. */
  ignorees: LigneIgnoree[];
  /** Things to check, shown in the preview. */
  remarques: string[];
}

const texteDe = (valeur: ValeurCellule | undefined) =>
  valeur === undefined || typeof valeur === 'boolean' ? '' : String(valeur).replace(/\s+/g, ' ').trim();

function dateDe(valeur: ValeurCellule | undefined, date1904: boolean): string | null {
  if (typeof valeur === 'number') {
    return dateDeSerieExcel(valeur, date1904);
  }
  return typeof valeur === 'string' ? dateDeTexte(valeur) : null;
}

/** Thousandths from a cell: a number, or text typed with a comma or a point. */
function quantiteDe(valeur: ValeurCellule | undefined): { milli: number } | { raison: string } {
  const lue =
    typeof valeur === 'number' ? nombreEnMilli(valeur) : typeof valeur === 'string' ? parseQuantite(valeur.replace(/^\s*\+/, '')) : null;
  if (lue === null) {
    return { raison: /^\s*-/.test(String(valeur ?? '')) || (typeof valeur === 'number' && valeur < 0) ? 'quantité négative' : 'quantité illisible' };
  }
  return lue === 0 ? { raison: 'quantité nulle' } : { milli: lue };
}

type Entete = { ligne: number; colonnes: Partial<Record<Role, number>> };

function trouverEntete(feuille: FeuilleLue): Entete | null {
  for (const [ligne, cellules] of feuille.lignes) {
    if (ligne > LIGNES_ENTETE) {
      break;
    }
    const colonnes: Partial<Record<Role, number>> = {};
    for (const [colonne, valeur] of cellules) {
      const role = ROLES.find(([, motif]) => motif.test(normalizeLabel(texteDe(valeur))))?.[0];
      if (role && colonnes[role] === undefined) {
        colonnes[role] = colonne;
      }
    }
    if (colonnes.date !== undefined && colonnes.produit !== undefined && colonnes.mouvement !== undefined && colonnes.quantite !== undefined) {
      return { ligne, colonnes };
    }
  }
  return null;
}

/** Every sheet that has the movements table, read into one list. Null when none has it. */
export function lireStock(classeur: ClasseurLu): StockLu | null {
  const lu: StockLu = { lignes: [], ignorees: [], remarques: [] };
  let trouve = false;
  for (const feuille of classeur.feuilles) {
    const entete = trouverEntete(feuille);
    if (!entete) {
      continue;
    }
    trouve = true;
    const { colonnes } = entete;
    if (colonnes.site === undefined) {
      lu.remarques.push(`Feuille « ${feuille.nom} » sans colonne Site : tout va dans le site « Principal ».`);
    }
    const lignes = [...feuille.lignes].filter(([ligne]) => ligne > entete.ligne).sort(([a], [b]) => a - b);
    for (const [ligneExcel, cellules] of lignes) {
      const cell = (role: Role) => (colonnes[role] === undefined ? undefined : cellules.get(colonnes[role]!));
      const produit = texteDe(cell('produit'));
      const site = colonnes.site === undefined ? 'Principal' : texteDe(cell('site'));
      const mouvement = normalizeLabel(texteDe(cell('mouvement')));
      const note = texteDe(cell('note'));
      const date = dateDe(cell('date'), classeur.date1904);
      const quantite = quantiteDe(cell('quantite'));
      const texte = [produit, site].filter(Boolean).join(' — ') || '(ligne sans produit)';
      const ignorer = (raison: string) => lu.ignorees.push({ ligneExcel, texte, raison });

      const sens = mouvement.startsWith('entree') ? 'entree' : mouvement.startsWith('sortie') ? 'sortie' : null;
      if (!produit) {
        ignorer('produit manquant');
      } else if (!site) {
        ignorer('site manquant');
      } else if (!sens) {
        ignorer(mouvement ? `mouvement « ${mouvement} » inconnu (Entree ou Sortie)` : 'mouvement manquant');
      } else if (!date) {
        ignorer('date manquante ou illisible');
      } else if ('raison' in quantite) {
        ignorer(quantite.raison);
      } else {
        const estUnite = UNITE.test(normalizeLabel(note));
        lu.lignes.push({
          ligneExcel,
          date,
          site,
          produit,
          sens,
          quantiteMilli: quantite.milli,
          unite: estUnite ? note.toLowerCase() : null,
          note: note && !estUnite ? note : null,
        });
      }
    }
  }
  if (!trouve) {
    return null;
  }

  // One product counted in two units cannot be added up: say which, keep the first.
  const unites = new Map<string, { produit: string; unites: string[] }>();
  for (const ligne of lu.lignes) {
    const entree = unites.get(normalizeLabel(ligne.produit)) ?? { produit: ligne.produit, unites: [] };
    if (ligne.unite && !entree.unites.includes(ligne.unite)) {
      entree.unites.push(ligne.unite);
    }
    unites.set(normalizeLabel(ligne.produit), entree);
  }
  for (const { produit, unites: liste } of unites.values()) {
    if (liste.length > 1) {
      lu.remarques.push(`« ${produit} » est compté en ${liste.join(' et ')} : l'unité ${liste[0]} est gardée, vérifiez ses quantités.`);
    }
  }
  return lu;
}
