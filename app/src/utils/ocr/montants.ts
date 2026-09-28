import { retirerDates } from './dates';
import { fixDigits } from './normalize';

// Amounts as invoices write them. Tunisian dinars have 3 decimals (millimes)
// and both "," and "." are used for them ("1 250,000", "1.250,000",
// "1,250.000", "110.250"), as utils/currency.ts already accepts. Amounts come
// out in whole millimes, like every amount in the app.

export interface MontantTrouve {
  millimes: number;
  /** Written with decimals ("110,250", "12,50"), unlike a phone number or a code. */
  decimales: boolean;
  /** Next to a currency: DT, TND, D, €, $, INR… */
  devise: boolean;
  /** The number as read on the line. */
  texte: string;
}

const MILLIMES_PER_UNIT = 1000;

/** Currencies where "1,250" or "1.250" means one thousand two hundred and fifty. */
const THOUSANDS_CURRENCIES = new Set(['€', '$', 'EUR', 'USD', 'INR', '₹', 'RS', 'GBP', '£']);
const CURRENCIES = new Set([...THOUSANDS_CURRENCIES, 'DT', 'D.T', 'D', 'TND', 'DNT', 'DINAR', 'DINARS']);

type Lecture = { millimes: number; decimales: boolean };

function parseMontant(token: string, devise?: string): Lecture | null {
  const pieces = token.trim().match(/\d+|[^\d]+/g);
  if (!pieces || !/^\d/.test(pieces[0]) || !/\d$/.test(pieces[pieces.length - 1])) {
    return null;
  }
  const groups: string[] = [];
  const seps: string[] = [];
  for (const piece of pieces) {
    if (/^\d/.test(piece)) {
      groups.push(piece);
    } else if (/^ +$/.test(piece)) {
      seps.push(' ');
    } else if (piece.length === 1 && ".,'".includes(piece)) {
      seps.push(piece);
    } else {
      return null;
    }
  }
  const last = groups.length - 1;
  const lastSep = seps[last - 1];
  const punctuation = seps.filter((sep) => sep === '.' || sep === ',');
  const thousandsFirst = devise !== undefined && THOUSANDS_CURRENCIES.has(devise);

  // Which separator, if any, starts the decimals: the last one when it is a
  // "." or "," different from the others, or the only one.
  let decimalAt = -1;
  if (lastSep === '.' || lastSep === ',') {
    const others = punctuation.slice(0, -1);
    if (others.length === 0) {
      const onlySeparator = seps.length === 1;
      decimalAt = onlySeparator && groups[last].length === 3 && thousandsFirst ? -1 : last;
    } else if (others.some((sep) => sep !== lastSep)) {
      decimalAt = last;
    } else {
      // "1.250.000": one separator repeated — the last group is the millimes,
      // except in currencies that group thousands with it ("1,844,673").
      decimalAt = thousandsFirst ? -1 : last;
    }
  }

  const whole = decimalAt === -1 ? groups : groups.slice(0, decimalAt);
  const fraction = decimalAt === -1 ? '' : groups[decimalAt];
  if (fraction.length > 3 || (decimalAt !== -1 && fraction.length === 0)) {
    return null;
  }
  // Every thousands separator is followed by exactly 3 digits.
  if (whole.length > 1 && (whole[0].length > 3 || whole.slice(1).some((group) => group.length !== 3))) {
    return null;
  }
  const millimes = Number(whole.join('')) * MILLIMES_PER_UNIT + Number(fraction.padEnd(3, '0'));
  return Number.isSafeInteger(millimes) ? { millimes, decimales: fraction.length > 0 } : null;
}

/** One amount as written ("1 250,000", "12.500", "$7,331.25" without the $), in millimes; null if it is not one. */
export function readMontant(token: string, { devise }: { devise?: string } = {}): number | null {
  return parseMontant(token, devise)?.millimes ?? null;
}

// Thousands grouped by one repeated separator, then maybe decimals; or plain digits, then maybe decimals.
const NUMBER = /\d{1,3}([ '.,])\d{3}(?:\1\d{3})*(?:[.,]\d{1,3})?|\d+(?:[.,]\d{1,3})?/g;
const TIME = /\b\d{1,2}[:H]\d{2}(?::\d{2})?\b/gi;

const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9';
const isLetter = (char: string | undefined) => char !== undefined && /[A-Za-z]/.test(char);

function blank(text: string, pattern: RegExp): string {
  return text.replace(pattern, (match) => ' '.repeat(match.length));
}

/** The currency written right before an amount ("$", "INR ", "TND "), if any. */
function currencyBefore(text: string, start: number): string | undefined {
  const match = /([A-Z.₹€$£]{1,6}) ?$/i.exec(text.slice(Math.max(0, start - 8), start));
  const word = match?.[1].toUpperCase();
  if (word && CURRENCIES.has(word)) {
    return word;
  }
  const last = text[start - 1] === ' ' ? text[start - 2] : text[start - 1];
  return last && '€$£₹'.includes(last) ? last : undefined;
}

/** The word right after an amount (glued or after one space). */
function wordAfter(text: string, end: number): { word: string; glued: boolean } | undefined {
  const glued = text[end] !== ' ';
  const match = /^ ?([A-Z.₹€$£]+)/i.exec(text.slice(end, end + 10));
  return match ? { word: match[1].toUpperCase().replace(/\.$/, ''), glued } : undefined;
}

/** Every amount on a line, left to right. Dates, times, percentages, codes and quantities with a unit are skipped. */
export function montantsDansLigne(line: string): MontantTrouve[] {
  const text = blank(retirerDates(fixDigits(line)), TIME);
  const found: MontantTrouve[] = [];
  for (const match of text.matchAll(NUMBER)) {
    const texte = match[0];
    const start = match.index ?? 0;
    const end = start + texte.length;
    const before = text[start - 1];
    const after = text[end];
    // Part of a longer number, a code (INV2062, BL-4471, 1234567/A/M), or negative.
    if (isDigit(before) || isDigit(after) || isLetter(before) || before === '/' || after === '/' || before === '-') {
      continue;
    }
    if (/^ ?%/.test(text.slice(end, end + 2))) {
      continue;
    }
    let devise = currencyBefore(text, start);
    const next = wordAfter(text, end);
    if (next && CURRENCIES.has(next.word)) {
      devise = devise ?? next.word;
    } else if (next?.glued && isLetter(after)) {
      // A unit glued to the number: "50L", "20KG".
      continue;
    }
    const lecture = parseMontant(texte, devise);
    if (lecture) {
      found.push({ millimes: lecture.millimes, decimales: lecture.decimales, devise: devise !== undefined, texte });
    }
  }
  return found;
}
