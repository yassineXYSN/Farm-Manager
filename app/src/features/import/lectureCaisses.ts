import type { LigneImport } from '../../db/importCaisses';
import { normalizeLabel } from '../../db/seed/rubriques';
import { nombreEnMillimes, parseDinars } from '../../utils/currency';
import { dateDeSerieExcel, dateDeTexte } from '../../utils/dates';
import type { ClasseurLu, FeuilleLue, ValeurCellule } from '../../utils/xlsxLecture';

// What his caisse sheets mean (ARCHITECTURE.md → "Reference workbooks"): a
// header row "Date | Désignation | Rubrique | Entrée | Dépenses | Solde"
// anywhere in the first rows (row 7, or row 11 in columns D–J for SGR), one
// operation per row down to the "Total" row, an empty Date meaning "same day
// as above". An unlabelled column between Rubrique and Entrée says who put
// the money in (his Caisse sheet); unlabelled columns after Solde are notes.
// The app's own Excel export (Apporteur and Note labelled) reads back the
// same way. Pure: the tests run it on his real workbook.

/** How far down the header is looked for. */
const LIGNES_ENTETE = 40;

type Role = 'date' | 'designation' | 'rubrique' | 'apporteur' | 'entree' | 'depense' | 'solde' | 'note';

const ROLES: [Role, RegExp][] = [
  ['date', /^date$/],
  ['designation', /^(designation|libelle)/],
  ['rubrique', /^(rubrique|categorie)/],
  ['apporteur', /^apporteur/],
  ['entree', /^(entree|recette)/],
  ['depense', /^depense/],
  ['solde', /^solde/],
  ['note', /^(note|remarque|observation|origine)/],
];

export interface LigneIgnoree {
  ligneExcel: number;
  texte: string;
  raison: string;
}

export interface FeuilleCaisse {
  nom: string;
  lignes: LigneImport[];
  /** Rows with text but nothing the app can record, shown in the preview. */
  ignorees: LigneIgnoree[];
  /** The Solde column on the last row, as Excel computed it; null if absent. */
  soldeExcelMillimes: number | null;
  totalEntreesMillimes: number;
  totalDepensesMillimes: number;
  /** Things done to fit the app, shown in the preview. */
  remarques: string[];
}

export interface CaissesLues {
  feuilles: FeuilleCaisse[];
  /** Sheets without a Date / Désignation / Entrée or Dépenses table. */
  autres: string[];
}

const texteDe = (valeur: ValeurCellule | undefined) =>
  valeur === undefined || typeof valeur === 'boolean' ? '' : String(valeur).replace(/\s+/g, ' ').trim();

/** "association" → "Association": his sheet typed "amine" and "Amine" for the same person. */
const majuscule = (texte: string) => (texte ? texte[0].toLocaleUpperCase('fr') + texte.slice(1) : texte);

type Montant = { ok: true; millimes: number } | { ok: false };

function montantDe(valeur: ValeurCellule | undefined): Montant {
  if (valeur === undefined || valeur === '') {
    return { ok: true, millimes: 0 };
  }
  if (typeof valeur === 'number') {
    const millimes = nombreEnMillimes(valeur);
    return millimes === null ? { ok: false } : { ok: true, millimes };
  }
  if (typeof valeur === 'string') {
    const negatif = /^\s*-/.test(valeur);
    const millimes = parseDinars(valeur.replace(/^\s*-/, '').replace(/\s*(DT|TND|dinars?)\s*$/i, ''));
    return millimes === null ? { ok: false } : { ok: true, millimes: negatif ? -millimes : millimes };
  }
  return { ok: false };
}

function dateDe(valeur: ValeurCellule | undefined, date1904: boolean): string | null {
  if (typeof valeur === 'number') {
    return dateDeSerieExcel(valeur, date1904);
  }
  return typeof valeur === 'string' ? dateDeTexte(valeur) : null;
}

interface Entete {
  ligne: number;
  colonnes: Partial<Record<Role, number>>;
  /** Unlabelled columns after Solde. */
  notes: number[];
}

function trouverEntete(feuille: FeuilleLue): Entete | null {
  for (const [ligne, cellules] of feuille.lignes) {
    if (ligne > LIGNES_ENTETE) {
      break;
    }
    const colonnes: Partial<Record<Role, number>> = {};
    for (const [colonne, valeur] of cellules) {
      const libelle = normalizeLabel(texteDe(valeur));
      const role = ROLES.find(([, motif]) => motif.test(libelle))?.[0];
      if (role && colonnes[role] === undefined) {
        colonnes[role] = colonne;
      }
    }
    if (colonnes.date !== undefined && colonnes.designation !== undefined && (colonnes.entree ?? colonnes.depense) !== undefined) {
      return { ligne, colonnes, notes: [] };
    }
  }
  return null;
}

/** Fills the unlabelled columns his sheets use, from what the data rows hold. */
function completerColonnes(feuille: FeuilleLue, entete: Entete, fin: number) {
  const { colonnes } = entete;
  const nommees = new Set(Object.values(colonnes));
  const utilisees = new Set<number>();
  for (const [ligne, cellules] of feuille.lignes) {
    if (ligne > entete.ligne && ligne < fin) {
      cellules.forEach((_, colonne) => utilisees.add(colonne));
    }
  }
  const entree = colonnes.entree ?? colonnes.depense ?? 0;
  if (colonnes.apporteur === undefined && colonnes.rubrique !== undefined) {
    colonnes.apporteur = [...utilisees].sort((a, b) => a - b).find((c) => c > colonnes.rubrique! && c < entree && !nommees.has(c));
  }
  const derniere = Math.max(...[colonnes.solde, colonnes.depense, colonnes.entree].filter((c): c is number => c !== undefined));
  entete.notes = [...utilisees].filter((c) => c > derniere && !nommees.has(c)).sort((a, b) => a - b);
  if (colonnes.note !== undefined) {
    entete.notes.unshift(colonnes.note);
  }
}

/** Where the operations stop: the "Total" row, else the end of the sheet. */
function ligneTotal(feuille: FeuilleLue, entete: Entete): number {
  for (const [ligne, cellules] of feuille.lignes) {
    if (ligne <= entete.ligne) {
      continue;
    }
    const libelles = [entete.colonnes.designation, entete.colonnes.date].map((c) => normalizeLabel(texteDe(cellules.get(c ?? 0))));
    if (libelles.some((libelle) => /^total\b/.test(libelle))) {
      return ligne;
    }
  }
  return Number.POSITIVE_INFINITY;
}

function lireFeuilleCaisse(feuille: FeuilleLue, entete: Entete, date1904: boolean): FeuilleCaisse | null {
  const fin = ligneTotal(feuille, entete);
  completerColonnes(feuille, entete, fin);
  const { colonnes } = entete;
  const lignes: LigneImport[] = [];
  const ignorees: LigneIgnoree[] = [];
  const remarques: string[] = [];
  let date: string | null = null;
  /** Rows before the first date: they take it once it is known. */
  const sansDate: LigneImport[] = [];
  let soldeExcelMillimes: number | null = null;
  let nbInverses = 0;
  let nbDeux = 0;
  let nbMemos = 0;

  const lignesTriees = [...feuille.lignes].filter(([ligne]) => ligne > entete.ligne && ligne < fin).sort(([a], [b]) => a - b);
  for (const [ligneExcel, cellules] of lignesTriees) {
    const cell = (role: Role) => (colonnes[role] === undefined ? undefined : cellules.get(colonnes[role]!));
    const designation = texteDe(cell('designation'));
    const rubrique = texteDe(cell('rubrique'));
    const apporteur = majuscule(texteDe(cell('apporteur')));
    const note = entete.notes.map((c) => texteDe(cellules.get(c))).filter(Boolean).join(' · ');
    const entree = montantDe(cell('entree'));
    const depense = montantDe(cell('depense'));
    const dateLue = dateDe(cell('date'), date1904);
    const solde = montantDe(cell('solde'));
    const texte = [designation, rubrique].filter(Boolean).join(' — ');

    if (!entree.ok || !depense.ok) {
      ignorees.push({ ligneExcel, texte: texte || '(sans désignation)', raison: 'montant illisible' });
      continue;
    }
    const memo = entree.millimes === 0 && depense.millimes === 0;
    if (memo && !texte) {
      // A template row carrying only its Solde formula.
      continue;
    }
    if (dateLue) {
      date = dateLue;
    } else if (texteDe(cell('date'))) {
      remarques.push(`Ligne ${ligneExcel} : date « ${texteDe(cell('date'))} » illisible, remplacée par celle de la ligne du dessus.`);
    }
    if (solde.ok && cell('solde') !== undefined) {
      soldeExcelMillimes = solde.millimes;
    }
    // A negative amount is money going the other way: the solde stays the same.
    let entreeMillimes = entree.millimes;
    let depenseMillimes = depense.millimes;
    if (entreeMillimes < 0 || depenseMillimes < 0) {
      nbInverses += 1;
      [entreeMillimes, depenseMillimes] = [
        Math.max(entreeMillimes, 0) + Math.max(-depenseMillimes, 0),
        Math.max(depenseMillimes, 0) + Math.max(-entreeMillimes, 0),
      ];
    }
    if (memo) {
      nbMemos += 1;
    }
    // A line with no amount ("achat beton — annulé", "maçon 2000 d et reste 700")
    // is kept as a memo line: its rubrique text goes to the note, never a new rubrique.
    const commun = {
      ligneExcel,
      date: date ?? '',
      designation: memo ? designation || rubrique : designation,
      rubrique: memo ? null : rubrique || null,
      apporteur: apporteur || null,
      note: (memo && designation ? [rubrique, note] : [note]).filter(Boolean).join(' · ') || null,
    };
    // An operation is an entrée or a dépense: a row with both becomes two.
    const nouvelles: LigneImport[] =
      entreeMillimes > 0 && depenseMillimes > 0
        ? [
            { ...commun, entreeMillimes, depenseMillimes: 0 },
            { ...commun, entreeMillimes: 0, depenseMillimes },
          ]
        : [{ ...commun, entreeMillimes, depenseMillimes }];
    if (nouvelles.length === 2) {
      nbDeux += 1;
    }
    for (const ligne of nouvelles) {
      lignes.push(ligne);
      if (date === null) {
        sansDate.push(ligne);
      }
    }
  }

  if (lignes.length === 0) {
    return null;
  }
  const premiereDate = lignes.find((ligne) => ligne.date)?.date;
  if (!premiereDate) {
    return null;
  }
  for (const ligne of sansDate) {
    ligne.date = premiereDate;
  }
  if (sansDate.length > 0) {
    remarques.push(`${sansDate.length} ligne(s) du début sans date : datées du premier jour trouvé plus bas.`);
  }
  if (nbMemos > 0) {
    remarques.push(`${nbMemos} ligne(s) sans montant : gardées comme notes, elles ne changent pas le solde.`);
  }
  if (nbInverses > 0) {
    remarques.push(`${nbInverses} montant(s) négatif(s) : comptés de l'autre côté (entrée ↔ dépense), le solde reste le même.`);
  }
  if (nbDeux > 0) {
    remarques.push(`${nbDeux} ligne(s) avec une entrée et une dépense : chacune devient deux opérations.`);
  }
  let totalEntreesMillimes = 0;
  let totalDepensesMillimes = 0;
  for (const ligne of lignes) {
    totalEntreesMillimes += ligne.entreeMillimes;
    totalDepensesMillimes += ligne.depenseMillimes;
  }
  return {
    nom: feuille.nom.trim(),
    lignes,
    ignorees,
    soldeExcelMillimes,
    totalEntreesMillimes,
    totalDepensesMillimes,
    remarques,
  };
}

/** Every sheet laid out like a caisse, in the workbook's order. */
export function lireCaisses(classeur: ClasseurLu): CaissesLues {
  const feuilles: FeuilleCaisse[] = [];
  const autres: string[] = [];
  for (const feuille of classeur.feuilles) {
    const entete = trouverEntete(feuille);
    const lue = entete ? lireFeuilleCaisse(feuille, entete, classeur.date1904) : null;
    if (lue) {
      feuilles.push(lue);
    } else {
      autres.push(feuille.nom);
    }
  }
  return { feuilles, autres };
}
