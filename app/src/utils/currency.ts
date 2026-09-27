/**
 * The only place that converts between millimes (how every amount is stored
 * and computed) and dinars (what the user types and reads).
 * 1 DT = 1000 millimes. Screens and repositories never divide or multiply by
 * 1000 themselves.
 */
const MILLIMES_PER_DINAR = 1000;
const NBSP = ' ';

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
  const whole = Math.floor(absolute / MILLIMES_PER_DINAR)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const fraction = (absolute % MILLIMES_PER_DINAR).toString().padStart(3, '0');
  return `${sign}${whole},${fraction}${unit ? `${NBSP}DT` : ''}`;
}

/** Value to prefill an amount field when editing: 1500250 → "1500,25", 1500000 → "1500". */
export function millimesToInput(millimes: number): string {
  const whole = Math.floor(millimes / MILLIMES_PER_DINAR);
  const fraction = (millimes % MILLIMES_PER_DINAR).toString().padStart(3, '0').replace(/0+$/, '');
  return fraction ? `${whole},${fraction}` : `${whole}`;
}
