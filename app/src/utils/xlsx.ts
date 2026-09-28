import { strToU8, zipSync } from 'fflate';

// A small SpreadsheetML (.xlsx) writer: what the caisse export needs, no more
// — shared strings, styles, formulas with their computed value, column
// widths, print setup. Pure JavaScript (fflate for the zip), so it runs under
// Hermes on the phone and in Jest alike. Numbers arrive as decimal strings
// (utils/currency.ts), never as floats computed here.

export type Bordure = 'thin' | 'medium' | 'double';

export interface Style {
  gras?: boolean;
  italique?: boolean;
  /** Points; 12 by default, as the body of his sheets. */
  taille?: number;
  /** A fill colour, 'RRGGBB'. */
  fond?: string;
  /** A text colour, 'RRGGBB'. */
  couleur?: string;
  bordures?: { gauche?: Bordure; droite?: Bordure; haut?: Bordure; bas?: Bordure };
  /** dinars = #,##0.000 (his sheets' format); date = dd/mm/yyyy. */
  format?: 'dinars' | 'date';
  alignement?: 'gauche' | 'centre' | 'droite';
}

export type Valeur =
  | { texte: string }
  /** A decimal written with a dot: "1200.5". */
  | { nombre: string }
  /** A spreadsheet date serial (utils/dates.ts serieExcel). */
  | { date: number }
  /** A formula (no leading "=") and the value it computes, shown by viewers that do not calculate. */
  | { formule: string; resultat: string };

export interface Cellule {
  valeur?: Valeur;
  style?: Style;
}

export interface LigneFeuille {
  /** From column A; undefined = an empty cell. */
  cellules: (Cellule | undefined)[];
  /** Points. */
  hauteur?: number;
}

export interface Feuille {
  nom: string;
  /** Column widths in characters, from column A; 0 or missing = Excel's default. */
  largeurs: number[];
  /** From row 1; undefined = an empty row. */
  lignes: (LigneFeuille | undefined)[];
  impression?: {
    /** First and last row (1-based) repeated at the top of each printed page. */
    lignesTitres?: [number, number];
    paysage?: boolean;
  };
}

const POLICE = 'Times New Roman';
const TAILLE = 12;
const FORMATS = { dinars: { id: 164, code: '#,##0.000' }, date: { id: 165, code: 'dd/mm/yyyy' } } as const;
const ALIGNEMENTS = { gauche: 'left', centre: 'center', droite: 'right' } as const;
const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** 0 → "A", 25 → "Z", 26 → "AA". */
export function colonne(index: number): string {
  let nom = '';
  for (let reste = index + 1; reste > 0; reste = Math.floor((reste - 1) / 26)) {
    nom = String.fromCharCode(65 + ((reste - 1) % 26)) + nom;
  }
  return nom;
}

/** Drops what XML 1.0 cannot hold: control characters and half surrogate pairs. */
function nettoyer(texte: string): string {
  let propre = '';
  for (let i = 0; i < texte.length; i += 1) {
    const code = texte.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const suivant = texte.charCodeAt(i + 1);
      if (suivant >= 0xdc00 && suivant <= 0xdfff) {
        propre += texte[i] + texte[i + 1];
        i += 1;
      }
      continue;
    }
    if ((code >= 0xdc00 && code <= 0xdfff) || code === 0xfffe || code === 0xffff) {
      continue;
    }
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      continue;
    }
    propre += texte[i];
  }
  return propre;
}

const echapper = (texte: string) =>
  nettoyer(texte).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const INTERDITS = /[\\/?*[\]:]/g;
const RESERVES = new Set(['history']);
const MAX_NOM = 31;

/** The longest start of `texte` within `max` UTF-16 units, never splitting a surrogate pair. */
function couper(texte: string, max: number): string {
  let resultat = '';
  for (const caractere of texte) {
    if (resultat.length + caractere.length > max) {
      break;
    }
    resultat += caractere;
  }
  return resultat;
}

/** Excel-legal, unique sheet names (≤ 31 characters, none of \ / ? * [ ] :, never blank). */
export function nomsFeuilles(noms: string[]): string[] {
  const pris = new Set(RESERVES);
  return noms.map((nom) => {
    const propre = nettoyer(nom).replace(INTERDITS, '-').trim().replace(/^'+|'+$/g, '').trim() || 'Caisse';
    let candidat = couper(propre, MAX_NOM).trim();
    for (let n = 2; pris.has(candidat.toLowerCase()); n += 1) {
      const suffixe = ` (${n})`;
      candidat = `${couper(propre, MAX_NOM - suffixe.length).trim()}${suffixe}`;
    }
    pris.add(candidat.toLowerCase());
    return candidat;
  });
}

/** Deduplicates styles into the fonts, fills, borders and cell formats of styles.xml. */
class Styles {
  private polices = [`<font><sz val="${TAILLE}"/><name val="${POLICE}"/></font>`];
  private fonds = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private bordures = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  private formats = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];

  private static indice(liste: string[], xml: string): number {
    const trouve = liste.indexOf(xml);
    if (trouve >= 0) {
      return trouve;
    }
    liste.push(xml);
    return liste.length - 1;
  }

  indice(style: Style | undefined): number {
    if (!style) {
      return 0;
    }
    const couleur = style.couleur ? `<color rgb="FF${style.couleur}"/>` : '';
    const police = Styles.indice(
      this.polices,
      `<font>${style.gras ? '<b/>' : ''}${style.italique ? '<i/>' : ''}<sz val="${style.taille ?? TAILLE}"/>${couleur}<name val="${POLICE}"/></font>`,
    );
    const fond = style.fond
      ? Styles.indice(this.fonds, `<fill><patternFill patternType="solid"><fgColor rgb="FF${style.fond}"/><bgColor indexed="64"/></patternFill></fill>`)
      : 0;
    const cote = (balise: string, bordure: Bordure | undefined) =>
      bordure ? `<${balise} style="${bordure}"><color auto="1"/></${balise}>` : `<${balise}/>`;
    const b = style.bordures ?? {};
    const bordure = Styles.indice(
      this.bordures,
      `<border>${cote('left', b.gauche)}${cote('right', b.droite)}${cote('top', b.haut)}${cote('bottom', b.bas)}<diagonal/></border>`,
    );
    const format = style.format ? FORMATS[style.format].id : 0;
    const alignement = style.alignement ? `<alignment horizontal="${ALIGNEMENTS[style.alignement]}" vertical="center"/>` : '';
    const attributs = [
      `numFmtId="${format}" fontId="${police}" fillId="${fond}" borderId="${bordure}" xfId="0"`,
      format ? ' applyNumberFormat="1"' : '',
      police ? ' applyFont="1"' : '',
      fond ? ' applyFill="1"' : '',
      bordure ? ' applyBorder="1"' : '',
      alignement ? ' applyAlignment="1"' : '',
    ].join('');
    return Styles.indice(this.formats, alignement ? `<xf ${attributs}>${alignement}</xf>` : `<xf ${attributs}/>`);
  }

  xml(): string {
    const liste = (balise: string, elements: string[]) => `<${balise} count="${elements.length}">${elements.join('')}</${balise}>`;
    return (
      `${XML_DECL}<styleSheet xmlns="${NS_MAIN}">` +
      liste(
        'numFmts',
        Object.values(FORMATS).map((f) => `<numFmt numFmtId="${f.id}" formatCode="${echapper(f.code)}"/>`),
      ) +
      liste('fonts', this.polices) +
      liste('fills', this.fonds) +
      liste('borders', this.bordures) +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      liste('cellXfs', this.formats) +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    );
  }
}

class Chaines {
  private indices = new Map<string, number>();
  private liste: string[] = [];
  references = 0;

  indice(texte: string): number {
    this.references += 1;
    const propre = nettoyer(texte);
    const existant = this.indices.get(propre);
    if (existant !== undefined) {
      return existant;
    }
    this.indices.set(propre, this.liste.length);
    this.liste.push(propre);
    return this.liste.length - 1;
  }

  xml(): string {
    const elements = this.liste.map((texte) => {
      const preserve = /^\s|\s$|\n/.test(texte) ? ' xml:space="preserve"' : '';
      return `<si><t${preserve}>${echapper(texte)}</t></si>`;
    });
    return `${XML_DECL}<sst xmlns="${NS_MAIN}" count="${this.references}" uniqueCount="${this.liste.length}">${elements.join('')}</sst>`;
  }
}

function celluleXml(ref: string, cellule: Cellule, styles: Styles, chaines: Chaines): string {
  const s = styles.indice(cellule.style);
  const attribut = s ? ` s="${s}"` : '';
  const valeur = cellule.valeur;
  if (!valeur) {
    return `<c r="${ref}"${attribut}/>`;
  }
  if ('texte' in valeur) {
    return `<c r="${ref}"${attribut} t="s"><v>${chaines.indice(valeur.texte)}</v></c>`;
  }
  if ('nombre' in valeur) {
    return `<c r="${ref}"${attribut}><v>${valeur.nombre}</v></c>`;
  }
  if ('date' in valeur) {
    return `<c r="${ref}"${attribut}><v>${valeur.date}</v></c>`;
  }
  return `<c r="${ref}"${attribut}><f>${echapper(valeur.formule)}</f><v>${valeur.resultat}</v></c>`;
}

function feuilleXml(feuille: Feuille, styles: Styles, chaines: Chaines): string {
  let derniereColonne = 0;
  const lignes = feuille.lignes.map((ligne, index) => {
    if (!ligne) {
      return '';
    }
    const cellules = ligne.cellules
      .map((cellule, col) => {
        if (!cellule) {
          return '';
        }
        derniereColonne = Math.max(derniereColonne, col);
        return celluleXml(`${colonne(col)}${index + 1}`, cellule, styles, chaines);
      })
      .join('');
    const hauteur = ligne.hauteur ? ` ht="${ligne.hauteur}" customHeight="1"` : '';
    return `<row r="${index + 1}"${hauteur}>${cellules}</row>`;
  });
  const colonnes = feuille.largeurs
    .map((largeur, index) => (largeur > 0 ? `<col min="${index + 1}" max="${index + 1}" width="${largeur}" customWidth="1"/>` : ''))
    .join('');
  const orientation = feuille.impression?.paysage ? 'landscape' : 'portrait';
  return (
    `${XML_DECL}<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">` +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
    `<dimension ref="A1:${colonne(derniereColonne)}${Math.max(1, feuille.lignes.length)}"/>` +
    '<sheetViews><sheetView workbookViewId="0"/></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="15.75"/>' +
    (colonnes ? `<cols>${colonnes}</cols>` : '') +
    `<sheetData>${lignes.join('')}</sheetData>` +
    '<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
    `<pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="0"/>` +
    '</worksheet>'
  );
}

/** A workbook (.xlsx bytes) of the given sheets, in order. Sheet names must already be legal (nomsFeuilles). */
export function ecrireClasseur(feuilles: Feuille[], { cree }: { cree: Date }): Uint8Array {
  const styles = new Styles();
  const chaines = new Chaines();
  const parts: Record<string, string> = {};
  feuilles.forEach((feuille, index) => {
    parts[`xl/worksheets/sheet${index + 1}.xml`] = feuilleXml(feuille, styles, chaines);
  });

  const titres = feuilles
    .map((feuille, index) => {
      const lignes = feuille.impression?.lignesTitres;
      return lignes
        ? `<definedName name="_xlnm.Print_Titles" localSheetId="${index}">${echapper(`'${feuille.nom.replace(/'/g, "''")}'`)}!$${lignes[0]}:$${lignes[1]}</definedName>`
        : '';
    })
    .join('');
  parts['xl/workbook.xml'] =
    `${XML_DECL}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">` +
    '<bookViews><workbookView/></bookViews>' +
    `<sheets>${feuilles.map((feuille, index) => `<sheet name="${echapper(feuille.nom)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets>` +
    (titres ? `<definedNames>${titres}</definedNames>` : '') +
    // Excel recalculates every formula on opening; viewers that do not calculate show the stored values.
    '<calcPr calcId="191029" fullCalcOnLoad="1"/>' +
    '</workbook>';

  const n = feuilles.length;
  parts['xl/_rels/workbook.xml.rels'] =
    `${XML_DECL}<Relationships xmlns="${NS_PKG_REL}">` +
    feuilles
      .map((_, index) => `<Relationship Id="rId${index + 1}" Type="${NS_REL}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`)
      .join('') +
    `<Relationship Id="rId${n + 1}" Type="${NS_REL}/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId${n + 2}" Type="${NS_REL}/sharedStrings" Target="sharedStrings.xml"/>` +
    '</Relationships>';
  parts['xl/styles.xml'] = styles.xml();
  parts['xl/sharedStrings.xml'] = chaines.xml();

  const date = `${cree.toISOString().slice(0, 19)}Z`;
  parts['docProps/core.xml'] =
    `${XML_DECL}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<dc:creator>Gestion Ferme</dc:creator>' +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${date}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${date}</dcterms:modified>` +
    '</cp:coreProperties>';
  parts['_rels/.rels'] =
    `${XML_DECL}<Relationships xmlns="${NS_PKG_REL}">` +
    `<Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/>` +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>';
  const type = (part: string, contentType: string) =>
    `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-${contentType}"/>`;
  parts['[Content_Types].xml'] =
    `${XML_DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    type('xl/workbook.xml', 'officedocument.spreadsheetml.sheet.main+xml') +
    feuilles.map((_, index) => type(`xl/worksheets/sheet${index + 1}.xml`, 'officedocument.spreadsheetml.worksheet+xml')).join('') +
    type('xl/styles.xml', 'officedocument.spreadsheetml.styles+xml') +
    type('xl/sharedStrings.xml', 'officedocument.spreadsheetml.sharedStrings+xml') +
    type('docProps/core.xml', 'package.core-properties+xml') +
    '</Types>';

  // A fixed date in the zip entries: the same workbook always gives the same bytes.
  const mtime = new Date(Date.UTC(cree.getUTCFullYear(), cree.getUTCMonth(), cree.getUTCDate()));
  const fichiers: Record<string, [Uint8Array, { mtime: Date }]> = {};
  // [Content_Types].xml first, as spreadsheet applications write it.
  for (const nom of ['[Content_Types].xml', ...Object.keys(parts).filter((part) => part !== '[Content_Types].xml')]) {
    fichiers[nom] = [strToU8(parts[nom]), { mtime }];
  }
  return zipSync(fichiers, { level: 6 });
}
