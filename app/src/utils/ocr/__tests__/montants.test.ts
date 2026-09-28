import { montantsDansLigne, readMontant } from '../montants';

describe('readMontant', () => {
  it.each([
    ['1250', 1_250_000],
    ['1 250', 1_250_000],
    ['1 250,000', 1_250_000],
    ['1 250,5', 1_250_500],
    ['1.250,000', 1_250_000],
    ['1,250.000', 1_250_000],
    ['1250.000', 1_250_000],
    ['1250,25', 1_250_250],
    // In Tunisia a single separator before 3 digits is the millimes (as utils/currency.ts).
    ['12.500', 12_500],
    ['12,500', 12_500],
    ['110,250', 110_250],
    // The same separator repeated: groups of thousands, the last one being the millimes.
    ['1.250.000', 1_250_000],
    ['1,676,976.00', 1_676_976_000],
    ['0000.00', 0],
  ])('reads %s as %d millimes', (token, millimes) => {
    expect(readMontant(token)).toBe(millimes);
  });

  it('reads a single separator before 3 digits as thousands for euros and dollars', () => {
    expect(readMontant('1,250', { devise: '$' })).toBe(1_250_000);
    expect(readMontant('1.250', { devise: '€' })).toBe(1_250_000);
    expect(readMontant('1,250', { devise: 'DT' })).toBe(1_250);
  });

  it.each(['', '1.2345', '12,50,00', '1 25,000', 'abc', '1..250'])('refuses %j', (token) => {
    expect(readMontant(token)).toBeNull();
  });
});

describe('montantsDansLigne', () => {
  const values = (line: string) => montantsDansLigne(line).map((m) => m.millimes);

  it('finds every amount on a line, with its decimals and currency', () => {
    expect(montantsDansLigne('NET A PAYER : 1 250,500 DT')).toEqual([
      { millimes: 1_250_500, decimales: true, devise: true, texte: '1 250,500' },
    ]);
    expect(values('TOTAL INR 1,676,976.00 INR 1,844,673.60 167,697.60')).toEqual([
      1_676_976_000, 1_844_673_600, 167_697_600,
    ]);
    expect(montantsDansLigne('Total $7,331.25')[0]).toMatchObject({ millimes: 7_331_250, devise: true });
    expect(montantsDansLigne('Total to pay € 425,42')[0]).toMatchObject({ millimes: 425_420, devise: true });
    expect(montantsDansLigne('TOTAL 110,250DT')[0]).toMatchObject({ millimes: 110_250, devise: true });
    expect(montantsDansLigne('Montant 1250')[0]).toMatchObject({ millimes: 1_250_000, decimales: false, devise: false });
  });

  it('repairs O read for 0 before reading', () => {
    expect(values('TOTAL TTC 1.25O,OOO')).toEqual([1_250_000]);
  });

  it('skips dates, times, percentages, quantities with a unit and codes glued to letters', () => {
    expect(values('Le 12.09.2026 a 10:45')).toEqual([]);
    expect(values('TVA 19% 7,00 %')).toEqual([]);
    expect(values('Gasoil 50L')).toEqual([]);
    expect(values('Facture INV2062 BL4471')).toEqual([]);
    expect(values('MF 1234567/A/M/000')).toEqual([]);
  });

  it('keeps a phone number as a plain integer, never as an amount with decimals', () => {
    expect(montantsDansLigne('Tel 71 234 567')).toEqual([
      { millimes: 71_234_567_000, decimales: false, devise: false, texte: '71 234 567' },
    ]);
  });
});
