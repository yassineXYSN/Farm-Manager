/**
 * The only place that converts between millimes (how every amount is stored
 * and computed) and dinars (what the user types and reads).
 * 1 DT = 1000 millimes. Screens and repositories never divide or multiply by
 * 1000 themselves.
 */
const MILLIMES_PER_DINAR = 1000;
const NBSP = ' ';

const groupThousands = (whole: number) => whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

/**
 * Reads a dinar amount as typed by the user: "1500", "1 500,250", "1500.25".
 * Either "," or "." is the decimal separator (in Tunisia "1.500" means one
 * and a half dinars), spaces are thousands separators, at most 3 decimals.
 * Returns null for anything else, including negative amounts.
 */
export function parseDinars(input: string): number | null {
  const compact = input.replace(/[\s  ]/g, '');
  const match = /^(\d+)(?:[.,](\d{1,3}))?$/.exec(compact);
  if (!match) {
    return null;
  }
  const [, whole, fraction = ''] = match;
  const millimes = Number(whole) * MILLIMES_PER_DINAR + Number(fraction.padEnd(3, '0'));
  return Number.isSafeInteger(millimes) ? millimes : null;
}

/** 1500250 → "1 500,250 DT" (non-breaking spaces, so it never wraps mid-number). */
export function formatDinars(millimes: number, { unit = true }: { unit?: boolean } = {}): string {
  if (!Number.isInteger(millimes)) {
    throw new Error(`formatDinars expects whole millimes, got ${millimes}`);
  }
  // The typographic minus, the same sign the screens put before a dépense.
  const sign = millimes < 0 ? '−' : '';
  const absolute = Math.abs(millimes);
  const whole = groupThousands(Math.floor(absolute / MILLIMES_PER_DINAR));
  const fraction = (absolute % MILLIMES_PER_DINAR).toString().padStart(3, '0');
  return `${sign}${whole},${fraction}${unit ? `${NBSP}DT` : ''}`;
}

/** Value to prefill an amount field when editing: 1500250 → "1500,25", 1500000 → "1500". */
export function millimesToInput(millimes: number): string {
  const whole = Math.floor(millimes / MILLIMES_PER_DINAR);
  const fraction = (millimes % MILLIMES_PER_DINAR).toString().padStart(3, '0').replace(/0+$/, '');
  return fraction ? `${whole},${fraction}` : `${whole}`;
}


/** 12500000 → "12 500": whole dinars, no unit — for chart axes, where millimes would only be noise. */
export function formatDinarsArrondi(millimes: number): string {
  const dinars = Math.round(Math.abs(millimes) / MILLIMES_PER_DINAR);
  return `${millimes < 0 && dinars > 0 ? '−' : ''}${groupThousands(dinars)}`;
}

export interface Graduations {
  /** Top of the axis: at least the largest value. */
  maxMillimes: number;
  pasMillimes: number;
  /** One label per step, from 0 up to the top. */
  libelles: string[];
}

/**
 * A chart's value axis in round steps of whole dinars (1, 2, 2,5 or 5 × 10ⁿ,
 * never under 1 DT), about `sections` of them — fewer when the largest value
 * is just past a round number, so the bars keep most of the height.
 */
export function graduations(maxMillimes: number, sections = 4): Graduations {
  const cible = Math.max(maxMillimes, 1) / sections;
  let pas = MILLIMES_PER_DINAR;
  for (let puissance = MILLIMES_PER_DINAR; pas < cible; puissance *= 10) {
    // 2,5 only from 25 DT up: 2,5 DT steps would label the axis with decimals.
    const multiples = puissance === MILLIMES_PER_DINAR ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
    pas = puissance * (multiples.find((multiple) => puissance * multiple >= cible) ?? 10);
  }
  const nombre = Math.max(1, Math.ceil(maxMillimes / pas));
  return {
    maxMillimes: nombre * pas,
    pasMillimes: pas,
    libelles: Array.from({ length: nombre + 1 }, (_, index) => formatDinarsArrondi(index * pas)),
  };
}

const assertWholeMillimes = (millimes: number, what: string) => {
  if (!Number.isSafeInteger(millimes)) {
    throw new Error(`${what} expects whole millimes, got ${millimes}`);
  }
};

/**
 * 1200500 → "1200.5": the exact decimal a spreadsheet cell stores (dot, no
 * grouping, trailing zeros dropped). Written from the digits, never through
 * a float division, so the cell holds what the app shows.
 */
export function millimesEnDecimal(millimes: number): string {
  assertWholeMillimes(millimes, 'millimesEnDecimal');
  const absolute = Math.abs(millimes);
  const fraction = absolute % MILLIMES_PER_DINAR;
  const whole = (absolute - fraction) / MILLIMES_PER_DINAR;
  const decimals = fraction.toString().padStart(3, '0').replace(/0+$/, '');
  return `${millimes < 0 ? '-' : ''}${whole}${decimals ? `.${decimals}` : ''}`;
}

/** The sum of amounts in millimes; throws rather than return a sum that is no longer exact. */
export function sommeMillimes(montants: number[]): number {
  let total = 0;
  for (const montant of montants) {
    assertWholeMillimes(montant, 'sommeMillimes');
    total += montant;
    assertWholeMillimes(total, 'sommeMillimes');
  }
  return total;
}

/**
 * A number read from a spreadsheet cell (dinars, e.g. 336184.5) → millimes,
 * rounded to the millime; null when it is not a finite amount.
 */
export function nombreEnMillimes(dinars: number): number | null {
  if (!Number.isFinite(dinars)) {
    return null;
  }
  const millimes = Math.round(dinars * MILLIMES_PER_DINAR);
  return Number.isSafeInteger(millimes) ? millimes + 0 : null;
}
