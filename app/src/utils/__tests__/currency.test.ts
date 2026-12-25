import {
  formatDinars,
  formatDinarsArrondi,
  graduations,
  millimesEnDecimal,
  millimesToInput,
  parseDinars,
  sommeMillimes,
} from '../currency';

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
    expect(formatDinars(-150_250_000)).toBe(`−150${NBSP}250,000${NBSP}DT`);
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

describe('formatDinarsArrondi', () => {
  it('rounds to whole dinars and groups thousands, without unit (chart axes)', () => {
    expect(formatDinarsArrondi(12_500_000)).toBe(`12${NBSP}500`);
    expect(formatDinarsArrondi(0)).toBe('0');
    expect(formatDinarsArrondi(1_499)).toBe('1');
    expect(formatDinarsArrondi(1_500)).toBe('2');
    expect(formatDinarsArrondi(-2_500_000)).toBe(`−2${NBSP}500`);
  });
});

describe('graduations', () => {
  const dinars = (value: number) => value * 1000;

  it('splits the axis in round steps of whole dinars, up to at least the largest value', () => {
    expect(graduations(dinars(10_000))).toEqual({
      maxMillimes: dinars(10_000),
      pasMillimes: dinars(2_500),
      libelles: ['0', `2${NBSP}500`, `5${NBSP}000`, `7${NBSP}500`, `10${NBSP}000`],
    });
  });

  it('takes fewer steps rather than leaving half the chart empty', () => {
    expect(graduations(dinars(10_001))).toMatchObject({ maxMillimes: dinars(15_000), pasMillimes: dinars(5_000) });
    expect(graduations(dinars(150_250))).toMatchObject({ maxMillimes: dinars(200_000), pasMillimes: dinars(50_000) });
    expect(graduations(dinars(31_000))).toMatchObject({ maxMillimes: dinars(40_000), pasMillimes: dinars(10_000) });
  });

  it('never steps by less than one dinar, so labels are whole dinars', () => {
    expect(graduations(dinars(3))).toEqual({ maxMillimes: dinars(3), pasMillimes: dinars(1), libelles: ['0', '1', '2', '3'] });
    expect(graduations(500)).toEqual({ maxMillimes: dinars(1), pasMillimes: dinars(1), libelles: ['0', '1'] });
    expect(graduations(dinars(7))).toMatchObject({ pasMillimes: dinars(2), maxMillimes: dinars(8) });
  });

  it('still gives a usable scale for nothing at all', () => {
    expect(graduations(0)).toEqual({ maxMillimes: dinars(1), pasMillimes: dinars(1), libelles: ['0', '1'] });
  });

  it('keeps every step a whole number of millimes and every label distinct', () => {
    for (const max of [1, 999, 1_001, 2_600_000, 99_999_999, 123_456_789_012]) {
      const { maxMillimes, pasMillimes, libelles } = graduations(max);
      expect(Number.isSafeInteger(pasMillimes)).toBe(true);
      expect(maxMillimes).toBeGreaterThanOrEqual(max);
      expect(new Set(libelles).size).toBe(libelles.length);
      expect(libelles.length).toBeLessThanOrEqual(5);
    }
  });
});

describe('millimesEnDecimal', () => {
  it.each([
    [0, '0'],
    [950_000, '950'],
    [1_200_500, '1200.5'],
    [1_500_250, '1500.25'],
    [1, '0.001'],
    [-34_845_000, '-34845'],
    [-1_200_505, '-1200.505'],
    [9_007_199_254_740_991, '9007199254740.991'],
  ])('writes %i millimes as %j, exactly, for a spreadsheet cell', (millimes, expected) => {
    expect(millimesEnDecimal(millimes)).toBe(expected);
  });

  it('refuses anything but whole millimes', () => {
    expect(() => millimesEnDecimal(1.5)).toThrow();
    expect(() => millimesEnDecimal(Number.NaN)).toThrow();
  });
});

describe('sommeMillimes', () => {
  it('adds amounts exactly', () => {
    expect(sommeMillimes([])).toBe(0);
    expect(sommeMillimes([950_000, 31_000_000, 2_770_000])).toBe(34_720_000);
    expect(sommeMillimes([1, 2, -3])).toBe(0);
  });

  it('refuses a decimal or an unsafe amount rather than returning a rounded sum', () => {
    expect(() => sommeMillimes([1000, 0.5])).toThrow();
    expect(() => sommeMillimes([Number.MAX_SAFE_INTEGER, 1])).toThrow();
  });
});
