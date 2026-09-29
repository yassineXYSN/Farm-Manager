import { strFromU8, unzipSync, type Unzipped } from 'fflate';

import { DomainError } from '../db/errors';

// Reads the cells of an .xlsx workbook: every sheet, every cell's value as
// Excel last saved it (a formula's cached result, not the formula). Pure
// JavaScript (fflate for the zip), so it runs under Hermes on the phone and
// in Jest; the Excel import (features/import) makes sense of the cells.
// Styles, merged cells and dates-as-formats are ignored: a date is the
// number Excel stores, and the importer knows which column holds dates.

export type ValeurCellule = string | number | boolean;

export interface FeuilleLue {
  nom: string;
  /** Row number (1 = first) → column number (1 = A) → value; empty cells are absent. */
  lignes: Map<number, Map<number, ValeurCellule>>;
}

export interface ClasseurLu {
  feuilles: FeuilleLue[];
  /** Dates counted from 1904 (old Mac Excel) instead of 1900. */
  date1904: boolean;
}

const PAS_UN_CLASSEUR = "Ce fichier n'est pas un classeur Excel (.xlsx).";
const ANCIEN_FORMAT =
  "Ce fichier est au format Excel ancien (.xls). Ouvrez-le dans Excel et enregistrez-le au format .xlsx, puis réessayez.";

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** XML text → plain text: entities, then Excel's own _x000D_ escapes. */
export function decoderXml(texte: string): string {
  return texte
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entite, code: string) => {
      if (code[0] === '#') {
        return String.fromCodePoint(code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
      }
      return ENTITES[code] ?? entite;
    })
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

const attribut = (attributs: string, nom: string) => new RegExp(`\\b${nom}="([^"]*)"`).exec(attributs)?.[1];

/** "AB12" → { colonne: 28, ligne: 12 }. */
export function reference(ref: string): { colonne: number; ligne: number } | null {
  const match = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref);
  if (!match) {
    return null;
  }
  let colonne = 0;
  for (const lettre of match[1].toUpperCase()) {
    colonne = colonne * 26 + (lettre.charCodeAt(0) - 64);
  }
  return { colonne, ligne: Number(match[2]) };
}

/** The text of one <si> (or <is>): its runs joined, phonetic hints left out. */
function texteRiche(xml: string): string {
  const sansPhonetique = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let texte = '';
  for (const match of sansPhonetique.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
    texte += match[1];
  }
  return decoderXml(texte);
}

function lireChainesPartagees(fichiers: Unzipped): string[] {
  const xml = fichiers['xl/sharedStrings.xml'];
  if (!xml) {
    return [];
  }
  return [...strFromU8(xml).matchAll(/<si>([\s\S]*?)<\/si>|<si\s*\/>/g)].map((match) => texteRiche(match[1] ?? ''));
}

function lireFeuille(xml: string, chaines: string[]): Map<number, Map<number, ValeurCellule>> {
  const lignes = new Map<number, Map<number, ValeurCellule>>();
  const donnees = /<sheetData>([\s\S]*?)<\/sheetData>/.exec(xml)?.[1] ?? '';
  let numeroLigne = 0;
  for (const rangee of donnees.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    numeroLigne = Number(attribut(rangee[1], 'r') ?? numeroLigne + 1);
    const cellules = new Map<number, ValeurCellule>();
    let numeroColonne = 0;
    for (const cellule of (rangee[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attribut(cellule[1], 'r');
      numeroColonne = (ref && reference(ref)?.colonne) || numeroColonne + 1;
      const contenu = cellule[2] ?? '';
      const type = attribut(cellule[1], 't') ?? 'n';
      const brut = /<v>([\s\S]*?)<\/v>/.exec(contenu)?.[1];
      let valeur: ValeurCellule | undefined;
      if (type === 'inlineStr') {
        valeur = texteRiche(/<is>([\s\S]*?)<\/is>/.exec(contenu)?.[1] ?? '');
      } else if (brut === undefined) {
        valeur = undefined;
      } else if (type === 's') {
        valeur = chaines[Number(brut)];
      } else if (type === 'str') {
        valeur = decoderXml(brut);
      } else if (type === 'b') {
        valeur = brut === '1';
      } else if (type === 'e') {
        valeur = undefined; // #REF!, #DIV/0!…: no value
      } else {
        const nombre = Number(brut);
        valeur = Number.isFinite(nombre) ? nombre : undefined;
      }
      if (valeur !== undefined && valeur !== '') {
        cellules.set(numeroColonne, valeur);
      }
    }
    if (cellules.size > 0) {
      lignes.set(numeroLigne, cellules);
    }
  }
  return lignes;
}

/** "worksheets/sheet1.xml" or "/xl/worksheets/sheet1.xml" → "xl/worksheets/sheet1.xml". */
const cheminDansXl = (cible: string) => (cible.startsWith('/') ? cible.slice(1) : `xl/${cible}`);

/** Every sheet of an .xlsx file, in the workbook's order. Throws a DomainError in French. */
export function lireClasseur(octets: Uint8Array): ClasseurLu {
  if (octets[0] === 0xd0 && octets[1] === 0xcf && octets[2] === 0x11 && octets[3] === 0xe0) {
    throw new DomainError(ANCIEN_FORMAT);
  }
  let fichiers: Unzipped;
  try {
    fichiers = unzipSync(octets, { filter: (fichier) => fichier.name.endsWith('.xml') || fichier.name.endsWith('.rels') });
  } catch {
    throw new DomainError(PAS_UN_CLASSEUR);
  }
  const classeur = fichiers['xl/workbook.xml'];
  const liens = fichiers['xl/_rels/workbook.xml.rels'];
  if (!classeur || !liens) {
    throw new DomainError(PAS_UN_CLASSEUR);
  }
  const xmlClasseur = strFromU8(classeur);
  const cibles = new Map<string, string>();
  for (const lien of strFromU8(liens).matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = attribut(lien[1], 'Id');
    const cible = attribut(lien[1], 'Target');
    if (id && cible) {
      cibles.set(id, cheminDansXl(decoderXml(cible)));
    }
  }
  const chaines = lireChainesPartagees(fichiers);
  const feuilles: FeuilleLue[] = [];
  for (const feuille of xmlClasseur.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const nom = decoderXml(attribut(feuille[1], 'name') ?? '');
    const chemin = cibles.get(attribut(feuille[1], 'r:id') ?? '');
    const xml = chemin ? fichiers[chemin] : undefined;
    if (xml) {
      feuilles.push({ nom, lignes: lireFeuille(strFromU8(xml), chaines) });
    }
  }
  const pr = /<workbookPr\b([^>]*?)\/?>/.exec(xmlClasseur)?.[1] ?? '';
  const date1904 = ['1', 'true'].includes(attribut(pr, 'date1904') ?? '');
  return { feuilles, date1904 };
}
