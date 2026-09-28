import { isIsoDate } from '../dates';
import { fixDigits } from './normalize';

// Dates as invoices write them: 12/09/2026, 12-09-26, 12.09.2026,
// 2026-09-12, "12 sept. 2026", "Jun 26, 2021". Day first, as in Tunisia;
// month first only when day first is impossible (12/31/20).

export interface DateTrouvee {
  iso: string;
  /** Where it is on the line (for blanking it out before reading amounts). */
  debut: number;
  fin: number;
}

const MONTHS: [number, string[]][] = [
  [1, ['JAN', 'JANV', 'JANVIER', 'JANUARY']],
  [2, ['FEV', 'FEVR', 'FEVRIER', 'FÉV', 'FÉVR', 'FÉVRIER', 'FEB', 'FEBRUARY']],
  [3, ['MAR', 'MARS', 'MARCH']],
  [4, ['AVR', 'AVRIL', 'APR', 'APRIL']],
  [5, ['MAI', 'MAY']],
  [6, ['JUIN', 'JUN', 'JUNE']],
  [7, ['JUIL', 'JUILL', 'JUILLET', 'JUL', 'JULY']],
  [8, ['AOU', 'AOUT', 'AOÛT', 'AUG', 'AUGUST']],
  [9, ['SEP', 'SEPT', 'SEPTEMBRE', 'SEPTEMBER']],
  [10, ['OCT', 'OCTOBRE', 'OCTOBER']],
  [11, ['NOV', 'NOVEMBRE', 'NOVEMBER']],
  [12, ['DEC', 'DÉC', 'DECEMBRE', 'DÉCEMBRE', 'DECEMBER']],
];
const MONTH_BY_NAME = new Map(MONTHS.flatMap(([month, names]) => names.map((name) => [name, month] as const)));

const pad = (value: number) => String(value).padStart(2, '0');

function toIso(year: number, month: number, day: number): string | null {
  const iso = `${year}-${pad(month)}-${pad(day)}`;
  return isIsoDate(iso) ? iso : null;
}

const fullYear = (year: string) => (year.length === 2 ? 2000 + Number(year) : Number(year));

const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9';
const isLetter = (char: string | undefined) => char !== undefined && /[A-ZÉÛ]/.test(char);

type Reader = { pattern: RegExp; read: (match: RegExpExecArray) => string | null };

const MONTH_WORD = '([A-ZÉÛ]{3,9})\\.?';

const READERS: Reader[] = [
  {
    pattern: /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/g,
    read: ([, year, month, day]) => toIso(Number(year), Number(month), Number(day)),
  },
  {
    // The year may come split by OCR ("2 026"): tried after the plain forms.
    pattern: /(\d{1,2}) ?[/.-] ?(\d{1,2}) ?[/.-] ?(\d{4}|\d{2}(?!\d)|\d(?: ?\d){3})/g,
    read: ([, first, second, rawYear]) => {
      const year = fullYear(rawYear.replace(/ /g, ''));
      return toIso(year, Number(second), Number(first)) ?? toIso(year, Number(first), Number(second));
    },
  },
  {
    // 12 septembre 2026, 1er sept. 2026, 12-sep-2026
    pattern: new RegExp(`(\\d{1,2})(?:ER|ST|ND|RD|TH)? ?-? ?${MONTH_WORD} ?[-,]? ?(\\d{4})`, 'g'),
    read: ([, day, name, year]) => {
      const month = MONTH_BY_NAME.get(name);
      return month ? toIso(Number(year), month, Number(day)) : null;
    },
  },
  {
    // Jun 26, 2021
    pattern: new RegExp(`${MONTH_WORD} (\\d{1,2})(?:ST|ND|RD|TH)?,? (\\d{4})`, 'g'),
    read: ([, name, day, year]) => {
      const month = MONTH_BY_NAME.get(name);
      return month ? toIso(Number(year), month, Number(day)) : null;
    },
  },
];

/** Every real date on a line, left to right. */
export function datesDansLigne(line: string): DateTrouvee[] {
  const text = fixDigits(line).toUpperCase();
  const found: DateTrouvee[] = [];
  for (const { pattern, read } of READERS) {
    for (const match of text.matchAll(pattern)) {
      const debut = match.index ?? 0;
      const fin = debut + match[0].length;
      const before = text[debut - 1];
      if (isDigit(before) || isDigit(text[fin]) || before === '/' || text[fin] === '/' || isLetter(before)) {
        continue;
      }
      const iso = read(match as RegExpExecArray);
      if (iso) {
        found.push({ iso, debut, fin });
      }
    }
  }
  // Keep the first reading of any stretch of text (ISO before numeric, etc.).
  found.sort((a, b) => a.debut - b.debut || b.fin - a.fin);
  return found.filter((date, index) => found.slice(0, index).every((other) => other.fin <= date.debut));
}

/** The line with its dates replaced by spaces, so their digits are not read as amounts. */
export function retirerDates(line: string): string {
  let out = line;
  for (const { debut, fin } of datesDansLigne(line)) {
    out = out.slice(0, debut) + ' '.repeat(fin - debut) + out.slice(fin);
  }
  return out;
}
