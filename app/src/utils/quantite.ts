import { millimesToInput, nombreEnMillimes, parseDinars } from './currency';

// A stock quantity is stored like money: whole thousandths (5,2 l = 5200), so
// sums are exact. The reading and writing of decimals is currency.ts's: a
// quantity is typed and printed with the same comma, spaces and 3 decimals.

export { millimesToInput as quantiteEnInput, nombreEnMillimes as nombreEnMilli, parseDinars as parseQuantite };

const NBSP = ' ';

/** 5200 → "5,2", 1075000 → "1 075", with the unit after a non-breaking space: "5,2 l". Negative with a typographic minus. */
export function formatQuantite(milli: number, unite = ''): string {
  if (!Number.isInteger(milli)) {
    throw new Error(`formatQuantite expects whole thousandths, got ${milli}`);
  }
  const absolu = Math.abs(milli);
  const entier = Math.floor(absolu / 1000).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const decimales = (absolu % 1000).toString().padStart(3, '0').replace(/0+$/, '');
  return `${milli < 0 ? '−' : ''}${entier}${decimales ? `,${decimales}` : ''}${unite ? NBSP + unite : ''}`;
}
