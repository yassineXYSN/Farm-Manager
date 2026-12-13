import type { SourceAppro } from '../../db/approvisionnement';
import type { LigneAppro } from '../../db/importAppro';
import { normalizeLabel } from '../../db/seed/rubriques';
import { nombreEnMillimes } from '../../utils/currency';
import { dateDeSerieExcel, dateDeTexte } from '../../utils/dates';
import type { ClasseurLu, FeuilleLue, ValeurCellule } from '../../utils/xlsxLecture';

// What an approvisionnement workbook means (the app's own export, or the
// template "approvisionnement.xlsx"): a sheet per source — "Appro interne"
// (de notre société) and "Appro externe" (hors société) — with a header row
// "Date | Article / Produit acheté | Valeur (DT) | Fournisseur / Source |
// N° Bon de Livraison". Pure.

const LIGNES_ENTETE = 40;

type Role = 'date' | 'produit' | 'valeur' | 'fournisseur' | 'bl';

const ROLES: [Role, RegExp][] = [
  ['date', /^date$/],
  ['produit', /^(article|produit)/],
  ['valeur', /^valeur/],
  ['fournisseur', /^fournisseur/],
  ['bl', /livraison|^bl$/],
];

export interface LigneIgnoree {
  ligneExcel: number;
  texte: string;
  raison: string;
}

export interface ApproLu {
  lignes: LigneAppro[];
  /** Rows with text but nothing the app can record, shown in the preview. */
  ignorees: LigneIgnoree[];
}

const texteDe = (valeur: ValeurCellule | undefined) =>
  valeur === undefined || typeof valeur === 'boolean' ? '' : String(valeur).replace(/\s+/g, ' ').trim();

const sourceDe = (nomFeuille: string): SourceAppro => (/externe|hors/.test(normalizeLabel(nomFeuille)) ? 'externe' : 'interne');

function dateDe(valeur: ValeurCellule | undefined, date1904: boolean): string | null {
  if (typeof valeur === 'number') {
    return dateDeSerieExcel(valeur, date1904);
  }
  return typeof valeur === 'string' ? dateDeTexte(valeur) : null;
}

function valeurDe(valeur: ValeurCellule | undefined): number | null {
  if (typeof valeur === 'number') {
    return nombreEnMillimes(valeur);
  }
  return typeof valeur === 'string' ? nombreEnMillimes(Number(valeur.replace(/\s/g, '').replace(',', '.'))) : null;
}

function trouverEntete(feuille: FeuilleLue): { ligne: number; colonnes: Partial<Record<Role, number>> } | null {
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
    if (colonnes.date !== undefined && colonnes.produit !== undefined && colonnes.valeur !== undefined) {
      return { ligne, colonnes };
    }
  }
  return null;
}

/** Every sheet that has the purchases table, read into one list. Null when none has it. */
export function lireAppro(classeur: ClasseurLu): ApproLu | null {
  const lu: ApproLu = { lignes: [], ignorees: [] };
  let trouve = false;
  for (const feuille of classeur.feuilles) {
    const entete = trouverEntete(feuille);
    if (!entete) {
      continue;
    }
    trouve = true;
    const { colonnes } = entete;
    const source = sourceDe(feuille.nom);
    const lignes = [...feuille.lignes].filter(([ligne]) => ligne > entete.ligne).sort(([a], [b]) => a - b);
    for (const [ligneExcel, cellules] of lignes) {
      const cell = (role: Role) => (colonnes[role] === undefined ? undefined : cellules.get(colonnes[role]!));
      const produit = texteDe(cell('produit'));
      const date = dateDe(cell('date'), classeur.date1904);
      const valeurMillimes = valeurDe(cell('valeur'));
      const ignorer = (raison: string) =>
        lu.ignorees.push({ ligneExcel, texte: `${feuille.nom} — ${produit || '(ligne sans article)'}`, raison });
      if (!produit && !date) {
        // A total or a stray number under the table: not a purchase, nothing to warn about.
        continue;
      }
      if (!produit) {
        ignorer('article manquant');
      } else if (!date) {
        ignorer('date manquante ou illisible');
      } else if (valeurMillimes === null || valeurMillimes <= 0) {
        ignorer('valeur manquante ou illisible');
      } else {
        lu.lignes.push({
          ligneExcel,
          source,
          date,
          produit,
          valeurMillimes,
          fournisseur: texteDe(cell('fournisseur')) || null,
          numBonLivraison: texteDe(cell('bl')) || null,
        });
      }
    }
  }
  return trouve ? lu : null;
}
