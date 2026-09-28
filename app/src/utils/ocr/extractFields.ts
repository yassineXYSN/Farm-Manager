import { daysBetween } from '../dates';
import { datesDansLigne } from './dates';
import { montantsDansLigne, type MontantTrouve } from './montants';
import { fixDigits, fold } from './normalize';
import type { ChampLu, ChampsLus, OcrDocument, OcrFrame, OcrLine } from './types';

// Heuristics from OCR text to the purchase form's fields. Every result is a
// guess the farmer checks on the review form; nothing here is ever saved on
// its own. Keywords are matched on folded text (upper case, no accents), in
// French and English. Hermes-safe: no lookbehind, no Unicode classes.

export interface ExtractOptions {
  /** The phone's today, 'YYYY-MM-DD': dates far from it are misreadings. */
  today: string;
  /** Suppliers already in the app: one named on the document wins. */
  fournisseursConnus?: string[];
}

interface Ligne extends OcrLine {
  index: number;
  folded: string;
  montants: MontantTrouve[];
  dates: string[];
}

/** A word or phrase from `alternatives`, not glued to other letters or digits. */
const words = (alternatives: string) => new RegExp(`(?:^|[^A-Z0-9])(?:${alternatives})(?=$|[^A-Z0-9])`);

// --- Shared line tests --------------------------------------------------------

const CONTACT_WORDS = words('TEL|TELEPHONE|FAX|GSM|MOB|MOBILE|PHONE|E-?MAIL|MAIL|WWW|SITE WEB|HTTPS?');
const CONTACT = { test: (text: string) => CONTACT_WORDS.test(text) || /@|\. ?(?:COM|TN|FR|NET|ORG)(?=$|[^A-Z])/.test(text) };
const LEGAL_IDS = words(
  'MF|M\\.F|MATRICULE|IDENTIFIANT|CODE TVA|RC|R\\.C|REGISTRE|RIB|IBAN|BIC|SWIFT|CCB|CCP|TAX ID|GSTIN|CRN|REG NR|VAT NUMBER|BUSINESS ID',
);
const CLIENT_LABEL = words(
  "CLIENT|DOIT|DESTINATAIRE|LIVRE A|ADRESSE DE LIVRAISON|BILL TO|SOLD TO|SHIP TO|CUSTOMER|ACHETEUR|MR|MME|MONSIEUR|MADAME|A L'ATTENTION DE|M\\.",
);
/** At the start of a line only: "from" is too common a word elsewhere. */
const SELLER_LABEL = /^[^A-Z]*(?:FOURNISSEUR|VENDEUR|EMETTEUR|SELLER|VENDOR|SUPPLIER|BILL FROM|FROM)(?=$|[^A-Z0-9])/;

// --- Montant ------------------------------------------------------------------

/** Labels of the amount he pays, strongest first. */
const MONTANT_TIERS = [
  words('NET A PAYER|NET A PAYE|NET PAYE|NET A REGLER|MONTANT A PAYER|TOTAL A PAYER|A PAYER|TOTAL TO PAY|AMOUNT TO PAY'),
  words('TTC|T\\.T\\.C|TOUTES TAXES COMPRISES|GRAND TOTAL|TOTAL GENERAL|AMOUNT DUE|TOTAL DUE|INCLUDING TAX|INCL\\.? TAX|INCL\\.? VAT'),
  words('TOTAL|TOTAUX|MONTANT|SOMME|AMOUNT'),
];
/** A line about a tax, if it is not the total with taxes included. */
const TAX = words('TVA|T\\.V\\.A|VAT|TAX|TAXE|TAXES');
const TAX_INCLUDED = words('TTC|T\\.T\\.C|INCL|INCL\\.|INCLUDING|COMPRIS|COMPRISES');
/** Lines whose amounts are never the total. */
const NOT_TOTAL = words(
  [
    'HT|H\\.T|HORS TAXES?|TIMBRE|REMISE|RABAIS|DISCOUNT|FODEC|ESCOMPTE',
    'SOUS-TOTAL|SOUS TOTAL|SUBTOTAL|SUB-TOTAL|SUB TOTAL',
    'P\\.U|PU|P\\.U\\.|PRIX UNITAIRE|UNITAIRE|UNIT PRICE|RATE|QTE|QTY|QUANTITE|QUANTITY|POIDS|WEIGHT',
    'BALANCE|PAID|DEJA PAYE|ACOMPTE|AVANCE|RESTE|RENDU|MONNAIE|ESPECES?|CASH|CHANGE',
    'BASE|TAUX|SOLDE|ENCOURS|CUMUL|ARTICLES?|ITEMS?|NOMBRE|CODE',
  ].join('|'),
);

const isNotTotal = (ligne: Ligne) =>
  NOT_TOTAL.test(ligne.folded) ||
  CONTACT.test(ligne.folded) ||
  LEGAL_IDS.test(ligne.folded) ||
  (TAX.test(ligne.folded) && !TAX_INCLUDED.test(ligne.folded));

// --- Date ---------------------------------------------------------------------

const DATE_LABEL = words("DATE|LE|FACTURE DU|FACTUREE LE|INVOICE DATE|DATE OF ISSUE|DATED|ISSUED|EMISE LE");
/** Dates that are never the purchase's: a due date, a validity… */
const DATE_NEVER = words('ECHEANCE|ECH|DUE|VALIDITE|VALABLE|EXPIRATION|EXPIRE|LIMITE|NAISSANCE|AVANT LE|PAYABLE');
/** Other dates on an invoice: only if no labelled date exists. */
const DATE_OTHER = words('LIVRAISON|DELIVERY|PERIODE|PERIOD|COMMANDE|ORDER|BL|B\\.L');

// --- N° bon de livraison --------------------------------------------------------

/** "BL" may be glued to its number ("BL4471"). */
const BL_LABEL = /(?:^|[^A-Z0-9])(?:BONS? DE LIVRAISON|BON LIVRAISON|BORDEREAU DE LIVRAISON|B\.L\.?|B\/L|BL)(?=$|[^A-Z])/;
const BL_DOCUMENT = words('BON DE LIVRAISON|BON LIVRAISON|BORDEREAU DE LIVRAISON');
const INVOICE_DOCUMENT = words('FACTURE|INVOICE');
const NUMERO = /(?:^|[^A-Z0-9])(?:N[°º*]|NO|NUM|NUMERO|NR)(?=$|[^A-Z])[\s.:#°]*([A-Z0-9][A-Z0-9/-]*)/;
const CONNECTORS = /^[\s:#.°*-]*(?:(?:N[°º*]?|NO|NUM|NUMERO|NR|REF|DU|DE)(?=$|[^A-Z])[\s:#.°*-]*)*/;

// --- Fournisseur --------------------------------------------------------------

const BOILERPLATE = words(
  [
    'FACTURE|INVOICE|RECEIPT|RECU|TICKET|DEVIS|BON DE COMMANDE|BON DE LIVRAISON|BORDEREAU|AVOIR',
    'ORIGINAL|DUPLICATA|COPIE|PAGE|DATE|TOTAL|TEMPLATE|MERCI|THANK YOU|SIGNATURE|CACHET',
    'DESIGNATION|DESCRIPTION|QTE|QTY|PRIX|PRICE',
  ].join('|'),
);
const ADDRESS = words(
  'RUE|AVENUE|AV|BD|BOULEVARD|ROUTE|RTE|KM|BP|B\\.P|CITE|ZONE|Z\\.I|ZI|IMMEUBLE|IMM|APPT|ETAGE|ADRESSE|ADDRESS|STREET|CITY|STATE|ZIP|POSTAL|PLOT',
);
const POSTCODE = /(?:^|[^0-9])\d{4,6} [A-Z]{3,}/;
const COMPANY = words(
  'STE|SOCIETE|ETS|ETABLISSEMENTS?|ENTREPRISE|STATION|GROUPE|CIE|SARL|SUARL|S\\.A\\.R\\.L|SA|S\\.A|SNC|INC|LTD|LLC|PVT|GMBH|CORP|COMPANY',
);
/** A legal form after which a merged line ("Seller Pvt Ltd Client Pvt Ltd") is cut. */
const LEGAL_FORM_END = /(?:^|[^A-Z0-9])(?:SARL|SUARL|S\.A\.R\.L\.?|SNC|PVT\.? LTD\.?|LTD\.?|LLC|INC\.?|GMBH)(?=$|[^A-Z0-9])/;
/** Words that say nothing about which supplier it is. */
const GENERIC_NAME_WORDS = new Set(
  'STE SOCIETE STATION SARL SUARL SA SNC ETS ETABLISSEMENT ETABLISSEMENTS ENTREPRISE GROUPE GROUP CIE ET DE DU DES LA LE LES EL AGRI AGRICOLE SERVICE SERVICES COMMERCE COMMERCIAL DISTRIBUTION TUNISIE TUNIS INC LTD LLC PVT COMPANY'.split(
    ' ',
  ),
);

// --- Geometry -----------------------------------------------------------------

const bottom = (frame: OcrFrame) => frame.top + frame.height;

/** Same row: vertical overlap of at least half the smaller line (a skewed photo still lines up). */
function sameRow(a: OcrFrame, b: OcrFrame): boolean {
  const overlap = Math.min(bottom(a), bottom(b)) - Math.max(a.top, b.top);
  return overlap >= 0.5 * Math.min(a.height, b.height);
}

/** The lines to the right of a label on its row, left to right. */
function rowAfter(lignes: Ligne[], label: Ligne): Ligne[] {
  const frame = label.frame;
  if (!frame) {
    return [];
  }
  return lignes
    .filter(
      (other) =>
        other !== label &&
        other.page === label.page &&
        other.frame !== undefined &&
        sameRow(frame, other.frame) &&
        other.frame.left >= frame.left + frame.width * 0.5,
    )
    .sort((a, b) => (a.frame as OcrFrame).left - (b.frame as OcrFrame).left);
}

/**
 * The line right under a label, in its column (a value printed below its
 * title), at most `maxGap` label heights lower.
 */
function lineBelow(lignes: Ligne[], label: Ligne, maxGap = 1.2): Ligne | undefined {
  const frame = label.frame;
  if (!frame) {
    return undefined;
  }
  return lignes
    .filter((other) => {
      const box = other.frame;
      return (
        other !== label &&
        other.page === label.page &&
        box !== undefined &&
        box.top >= frame.top + frame.height * 0.5 &&
        box.top - bottom(frame) <= frame.height * maxGap &&
        box.left < frame.left + frame.width &&
        box.left + box.width > frame.left
      );
    })
    .sort((a, b) => (a.frame as OcrFrame).top - (b.frame as OcrFrame).top)[0];
}

/** The next line of plain text (no boxes), if on the same page. */
function nextLine(lignes: Ligne[], label: Ligne): Ligne | undefined {
  const next = lignes[label.index + 1];
  return next && next.page === label.page ? next : undefined;
}

const lettersIn = (text: string) => (text.match(/[A-Z]/g) ?? []).length;

/** A line that holds only amounts (and currencies): a value printed apart from its label. */
function onlyAmounts(ligne: Ligne): boolean {
  if (ligne.montants.length === 0) {
    return false;
  }
  let rest = ligne.folded;
  for (const montant of ligne.montants) {
    rest = rest.replace(montant.texte, ' ');
  }
  return lettersIn(rest.replace(/DT|TND|DNT|EUR|USD|INR|D\b/g, ' ')) === 0;
}

function onlyDates(ligne: Ligne): boolean {
  return ligne.dates.length > 0 && lettersIn(ligne.folded) <= 12 && datesDansLigne(ligne.folded).length > 0;
}

/**
 * Plain text loses the boxes: a column of labels followed by a column of
 * values of the same length ("Total HT / TVA / Net à payer" then three
 * amounts) is paired back line by line.
 */
function pairedValueLines(lignes: Ligne[]): Map<number, Ligne> {
  const pairs = new Map<number, Ligne>();
  let i = 0;
  while (i < lignes.length) {
    const labelsStart = i;
    while (i < lignes.length && lignes[i].montants.length === 0 && lettersIn(lignes[i].folded) > 0) {
      i += 1;
    }
    const valuesStart = i;
    while (i < lignes.length && onlyAmounts(lignes[i])) {
      i += 1;
    }
    const labels = valuesStart - labelsStart;
    const values = i - valuesStart;
    if (labels > 0 && values > 0) {
      // Equal columns pair one to one; otherwise only the last label takes the first value.
      const count = labels === values ? labels : 1;
      for (let k = 0; k < count; k += 1) {
        const label = labels === values ? labelsStart + k : valuesStart - 1;
        pairs.set(label, lignes[valuesStart + k]);
      }
    }
    if (i === labelsStart) {
      i += 1;
    }
  }
  return pairs;
}

/**
 * What a label points to: its own line, else every value on its row, else
 * the value under it (boxes) or paired with it (plain text). A value printed
 * apart from its label is read with `readApart`, which can be stricter.
 */
function valuesFor<T>(
  lignes: Ligne[],
  label: Ligne,
  read: (ligne: Ligne) => T[],
  isValueLine: (ligne: Ligne) => boolean,
  paired: Map<number, Ligne>,
  readApart: (ligne: Ligne) => T[] = read,
): { values: T[]; ligne: Ligne }[] {
  const own = read(label);
  if (own.length > 0) {
    return [{ values: own, ligne: label }];
  }
  const apart = (ligne: Ligne | undefined) =>
    ligne && isValueLine(ligne) ? [{ values: readApart(ligne), ligne }].filter((f) => f.values.length > 0) : [];
  if (label.frame) {
    const row = rowAfter(lignes, label)
      .map((ligne) => ({ values: readApart(ligne), ligne }))
      .filter((found) => found.values.length > 0);
    return row.length > 0 ? row : apart(lineBelow(lignes, label));
  }
  return apart(paired.get(label.index) ?? nextLine(lignes, label));
}

const shown = (label: Ligne, value: Ligne) => (label === value ? label.text : `${label.text} ${value.text}`);

// --- Fields -------------------------------------------------------------------

function findMontant(lignes: Ligne[], paired: Map<number, Ligne>): ChampLu<number> | undefined {
  const isMoney = (montant: MontantTrouve) => montant.decimales || montant.devise;
  const readAmounts = (ligne: Ligne) => ligne.montants.filter((montant) => montant.millimes > 0);
  // A bare integer printed away from its label is a quantity or a code more often than a total.
  const readMoney = (ligne: Ligne) => readAmounts(ligne).filter(isMoney);
  const byTier = MONTANT_TIERS.map((tier) => {
    const candidates: { montant: MontantTrouve; ligne: string }[] = [];
    for (const label of lignes) {
      if (!tier.test(label.folded) || isNotTotal(label)) {
        continue;
      }
      for (const found of valuesFor(lignes, label, readAmounts, onlyAmounts, paired, readMoney)) {
        for (const montant of found.values) {
          candidates.push({ montant, ligne: shown(label, found.ligne) });
        }
      }
    }
    return candidates;
  });
  // Written as money beats a bare integer ("TOTAL 1250", on its label's
  // line), in the strongest tier that has it; then the largest (the total
  // with everything in it).
  for (const keep of [isMoney, () => true]) {
    for (const candidates of byTier) {
      const best = candidates.filter(({ montant }) => keep(montant)).sort((a, b) => b.montant.millimes - a.montant.millimes)[0];
      if (best) {
        return { valeur: best.montant.millimes, ligne: best.ligne };
      }
    }
  }
  return largestMoney(lignes);
}

/** No total label read: the largest amount written as money, away from taxes, quantities and phones. */
function largestMoney(lignes: Ligne[]): ChampLu<number> | undefined {
  let best: { millimes: number; ligne: string } | undefined;
  for (const ligne of lignes) {
    if (isNotTotal(ligne)) {
      continue;
    }
    for (const montant of ligne.montants) {
      // "1 $" read in a smudge is noise: a bare integer counts from 10 upwards.
      const money = montant.decimales || (montant.devise && montant.millimes >= 10_000);
      if (money && montant.millimes > (best?.millimes ?? 0)) {
        best = { millimes: montant.millimes, ligne: ligne.text };
      }
    }
  }
  return best && { valeur: best.millimes, ligne: best.ligne };
}

function plausible(iso: string, today: string): boolean {
  // Within two years back, at most a day ahead (a phone clock a little off).
  return daysBetween(iso, today) <= 731 && daysBetween(today, iso) <= 1;
}

function findDate(lignes: Ligne[], today: string, paired: Map<number, Ligne>): ChampLu<string> | undefined {
  const readDates = (ligne: Ligne) => ligne.dates.filter((iso) => plausible(iso, today));
  // Dates next to "échéance", "due"… are never the purchase's date, wherever they are printed.
  const never = new Set<Ligne>();
  for (const label of lignes) {
    if (DATE_NEVER.test(label.folded)) {
      never.add(label);
      for (const found of valuesFor(lignes, label, (ligne) => ligne.dates, onlyDates, paired)) {
        never.add(found.ligne);
      }
    }
  }
  for (const label of lignes) {
    if (never.has(label) || !DATE_LABEL.test(label.folded) || DATE_OTHER.test(label.folded)) {
      continue;
    }
    const [found] = valuesFor(lignes, label, readDates, onlyDates, paired).filter((f) => !never.has(f.ligne));
    if (found) {
      return { valeur: found.values[0], ligne: shown(label, found.ligne) };
    }
  }
  for (const ligne of lignes) {
    const [iso] = never.has(ligne) ? [] : readDates(ligne);
    if (iso) {
      return { valeur: iso, ligne: ligne.text };
    }
  }
  return undefined;
}

/** The first token with a digit in `text`, once "N°", "Réf", ":"… are skipped. */
function numberToken(text: string): string | undefined {
  const rest = text.replace(CONNECTORS, '');
  const match = /^([A-Z0-9][A-Z0-9/-]*)/.exec(rest);
  const token = match?.[1].replace(/[/-]+$/, '');
  if (!token || !/\d/.test(token) || token.length > 20 || datesDansLigne(token).length > 0) {
    return undefined;
  }
  // "12/09" or "2026-09" is a date cut short, not a number.
  return /^\d{1,2}[/-]\d{1,2}$/.test(token) ? undefined : token;
}

function findNumBonLivraison(lignes: Ligne[], paired: Map<number, Ligne>): ChampLu<string> | undefined {
  for (const label of lignes) {
    const match = BL_LABEL.exec(label.folded);
    if (!match) {
      continue;
    }
    const own = numberToken(label.folded.slice(match.index + match[0].length));
    if (own) {
      return { valeur: own, ligne: label.text };
    }
    // The number printed apart: on the label's row, under it, or on the next line of plain text.
    const around = label.frame
      ? [rowAfter(lignes, label)[0], lineBelow(lignes, label)]
      : [paired.get(label.index) ?? nextLine(lignes, label)];
    for (const ligne of around) {
      const token = ligne && lettersIn(ligne.folded) <= 6 ? numberToken(ligne.folded) : undefined;
      if (ligne && token) {
        return { valeur: token, ligne: shown(label, ligne) };
      }
    }
  }
  // A bon de livraison's own number: its first "N°", as long as it is not an invoice.
  const isBonDeLivraison = lignes.some((l) => BL_DOCUMENT.test(l.folded));
  const isInvoice = lignes.some((l) => INVOICE_DOCUMENT.test(l.folded));
  if (isBonDeLivraison && !isInvoice) {
    for (const ligne of lignes) {
      if (CONTACT.test(ligne.folded) || LEGAL_IDS.test(ligne.folded) || CLIENT_LABEL.test(ligne.folded)) {
        continue;
      }
      const match = NUMERO.exec(ligne.folded);
      const token = match ? numberToken(match[1]) : undefined;
      if (token) {
        return { valeur: token, ligne: ligne.text };
      }
    }
  }
  return undefined;
}

/** "we) Your Company Name" → "Your Company Name"; spaces and stray punctuation trimmed. */
function cleanName(text: string): string {
  return text
    .replace(/^\S{1,3}[)|>\]]\s+/, '')
    .replace(/^[^A-Za-z0-9À-ÿ]+/, '')
    .replace(/[^A-Za-z0-9À-ÿ.)]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A line that merged two columns ("Seller Pvt Ltd Client Pvt Ltd") is cut after the first legal form. */
function cutAfterLegalForm(text: string): string {
  const folded = fold(text);
  const match = LEGAL_FORM_END.exec(folded);
  if (!match) {
    return text;
  }
  const end = match.index + match[0].length;
  if (folded.slice(end).trim().length === 0) {
    return text;
  }
  // fold() only changes case, accents and spaces: count words to cut the original.
  const wordsKept = folded.slice(0, end).trim().split(' ').length;
  return text.trim().split(/\s+/).slice(0, wordsKept).join(' ');
}

const tokens = (text: string) =>
  fold(text)
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

function findKnownFournisseur(lignes: Ligne[], connus: string[]): ChampLu<string> | undefined {
  const lineTokens = lignes.map((ligne) => ({ ligne, words: new Set(tokens(ligne.text)), joined: ` ${tokens(ligne.text).join(' ')} ` }));
  let best: { nom: string; score: number; ligne: string } | undefined;
  for (const nom of connus) {
    const nameWords = tokens(nom);
    if (nameWords.join('').length < 3) {
      continue;
    }
    const distinctive = nameWords.filter((word) => word.length >= 4 && !GENERIC_NAME_WORDS.has(word));
    for (const { ligne, words: seen, joined } of lineTokens) {
      const whole = joined.includes(` ${nameWords.join(' ')} `);
      const byWords = distinctive.length > 0 && distinctive.every((word) => seen.has(word));
      if (whole || byWords) {
        const score = (whole ? 100 : 0) + distinctive.length * 10 + nameWords.length;
        if (!best || score > best.score) {
          best = { nom, score, ligne: ligne.text };
        }
      }
    }
  }
  return best && { valeur: best.nom, ligne: best.ligne };
}

/** How far under "Fournisseur :" or "Client :" its name may be printed, in label heights. */
const NAME_GAP = 2.5;
/** "Currency: USD", "Payment terms: …", "Doit :": a field of the document, not a letterhead. */
const LABEL_VALUE = /^[^:]{1,30}:(?:\s*$|\s*\S)/;

function isNameLike(ligne: Ligne): boolean {
  const text = ligne.folded;
  const letters = lettersIn(text);
  const digits = (text.match(/\d/g) ?? []).length;
  return letters >= 3 && letters / text.length >= 0.5 && digits / text.length < 0.3 && text.length <= 60;
}

function findLetterhead(lignes: Ligne[]): ChampLu<string> | undefined {
  const page = lignes.filter((ligne) => ligne.page === 0);
  const framed = page.filter((ligne) => ligne.frame);
  const pageHeight = Math.max(0, ...framed.map((ligne) => bottom(ligne.frame as OcrFrame)));
  const heights = framed.map((ligne) => (ligne.frame as OcrFrame).height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] || 1;

  // A supplier label ("Fournisseur :", "Seller:", "From") names it, on its line or the next.
  for (const label of page) {
    if (!SELLER_LABEL.test(label.folded)) {
      continue;
    }
    const rest = cleanName(label.text.slice(Math.min(label.text.length, label.text.indexOf(':') + 1 || label.text.length)));
    const after = rest && !CLIENT_LABEL.test(fold(rest)) && lettersIn(fold(rest)) >= 3 ? rest : undefined;
    const next = label.frame ? lineBelow(lignes, label, NAME_GAP) : nextLine(lignes, label);
    const named = after ?? (next && isNameLike(next) ? next.text : undefined);
    if (named) {
      return { valeur: cleanName(cutAfterLegalForm(named)), ligne: label.text };
    }
  }

  // Otherwise the letterhead: the largest text near the top of the first page.
  const clientBlocks = new Set<number>();
  const afterClient = new Set<number>();
  for (const ligne of page) {
    if (CLIENT_LABEL.test(ligne.folded)) {
      clientBlocks.add(ligne.block);
      if (ligne.frame) {
        // The client's name printed under its label, in a block of its own.
        const below = lineBelow(lignes, ligne, NAME_GAP);
        if (below) {
          clientBlocks.add(below.block);
        }
      } else {
        [1, 2, 3].forEach((k) => afterClient.add(ligne.index + k));
      }
    }
  }
  const candidates = page.filter((ligne, rank) => {
    const high = ligne.frame ? ligne.frame.top <= pageHeight * 0.35 : rank < 8;
    return (
      high &&
      isNameLike(ligne) &&
      !clientBlocks.has(ligne.block) &&
      !afterClient.has(ligne.index) &&
      !BOILERPLATE.test(ligne.folded) &&
      !CONTACT.test(ligne.folded) &&
      !LEGAL_IDS.test(ligne.folded) &&
      !ADDRESS.test(ligne.folded) &&
      !POSTCODE.test(ligne.folded) &&
      !CLIENT_LABEL.test(ligne.folded) &&
      !LABEL_VALUE.test(ligne.text) &&
      ligne.dates.length === 0 &&
      !ligne.montants.some((montant) => montant.decimales)
    );
  });
  let best: { ligne: Ligne; score: number } | undefined;
  for (const [rank, ligne] of candidates.entries()) {
    const size = ligne.frame ? (ligne.frame.height / medianHeight) * 10 : 0;
    const high = ligne.frame && pageHeight > 0 ? (1 - ligne.frame.top / pageHeight) * 5 : 0;
    const score = size + high + (COMPANY.test(ligne.folded) ? 15 : 0) - rank;
    if (!best || score > best.score) {
      best = { ligne, score };
    }
  }
  if (!best) {
    return undefined;
  }
  const valeur = cleanName(cutAfterLegalForm(best.ligne.text));
  return valeur ? { valeur, ligne: best.ligne.text } : undefined;
}

/** Date, valeur, n° de bon de livraison and fournisseur guessed from an OCR'd document. */
export function extractFields(doc: OcrDocument, { today, fournisseursConnus = [] }: ExtractOptions): ChampsLus {
  const lignes: Ligne[] = doc.lines.map((line, index) => {
    const folded = fold(fixDigits(line.text));
    return {
      ...line,
      index,
      folded,
      montants: montantsDansLigne(folded),
      dates: datesDansLigne(folded).map((date) => date.iso),
    };
  });
  const paired = pairedValueLines(lignes);
  const champs: ChampsLus = {};
  const date = findDate(lignes, today, paired);
  const montant = findMontant(lignes, paired);
  const numBonLivraison = findNumBonLivraison(lignes, paired);
  const fournisseur = findKnownFournisseur(lignes, fournisseursConnus) ?? findLetterhead(lignes);
  if (date) {
    champs.date = date;
  }
  if (montant) {
    champs.montantMillimes = montant;
  }
  if (numBonLivraison) {
    champs.numBonLivraison = numBonLivraison;
  }
  if (fournisseur) {
    champs.fournisseur = fournisseur;
  }
  return champs;
}
