import { formatDinars, millimesToInput, parseDinars } from '../currency';

const NBSP = ' ';

describe('parseDinars', () => {
  it.each([
    ['1500', 1_500_000],
    ['1 500,250', 1_500_250],
    ['1500.25', 1_500_250],
    ['0,5', 500],
    ['  12,3 ', 12_300],
    [`1${NBSP}500`, 1_500_000],
    ['1 500,000', 1_500_000],
    ['0,001', 1],
  ])('reads %j as %i millimes', (input, expected) => {
    expect(parseDinars(input)).toBe(expected);
  });

  it.each([
    [''],
    ['   '],
    ['abc'],
    ['1,2345'], // finer than a millime
    ['-5'], // entrée and dépense are separate fields; amounts are never negative
    ['1.500.000'], // dots as thousands separators are ambiguous with 1.500 = 1,5 DT
    ['1,5,0'],
    [',5'],
    ['99999999999999999'],
  ])('rejects %j', (input) => {
    expect(parseDinars(input)).toBeNull();
  });

  it('adds up exactly, unlike decimal dinars (0.1 + 0.2 !== 0.3)', () => {
    const sum = (parseDinars('0,1') ?? 0) + (parseDinars('0,2') ?? 0);

    expect(sum).toBe(parseDinars('0,3'));
  });
});

describe('formatDinars', () => {
  it('shows three decimals and groups thousands, like his Excel #,##0.000', () => {
    expect(formatDinars(1_500_250)).toBe(`1${NBSP}500,250${NBSP}DT`);
  });

  it('keeps the sign of a negative solde, with the same minus sign as a dépense (−, not -)', () => {
    expect(formatDinars(-162_886_000)).toBe(`−162${NBSP}886,000${NBSP}DT`);
  });

  it('formats zero and sub-dinar amounts', () => {
    expect(formatDinars(0)).toBe(`0,000${NBSP}DT`);
    expect(formatDinars(999, { unit: false })).toBe('0,999');
  });

  it('refuses a non-integer, which means dinars were passed instead of millimes', () => {
    expect(() => formatDinars(1.5)).toThrow();
  });
});

describe('millimesToInput', () => {
  it.each([
    [1_500_000, '1500'],
    [1_500_250, '1500,25'],
    [1, '0,001'],
    [0, '0'],
  ])('prefills an edit field with %i millimes as %j', (millimes, expected) => {
    expect(millimesToInput(millimes)).toBe(expected);
  });

  it('round-trips through parseDinars', () => {
    for (const millimes of [0, 1, 999, 1000, 123_456_789]) {
      expect(parseDinars(millimesToInput(millimes))).toBe(millimes);
    }
  });
});
