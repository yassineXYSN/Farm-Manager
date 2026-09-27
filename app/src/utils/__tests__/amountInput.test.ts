import { readAmount } from '../amountInput';

describe('readAmount', () => {
  it.each([
    ['1500', 1_500_000],
    ['1 500,250', 1_500_250],
    ['1.500', 1_500],
    [' 12 ', 12_000],
  ])('reads "%s"', (typed, millimes) => {
    expect(readAmount(typed)).toEqual({ ok: true, millimes });
  });

  it.each([
    ['', 'Indiquez le montant.'],
    ['abc', 'Montant invalide (exemple : 1 500,250).'],
    ['-5', 'Montant invalide (exemple : 1 500,250).'],
    ['0', 'Le montant doit être supérieur à zéro.'],
  ])('refuses "%s"', (typed, error) => {
    expect(readAmount(typed)).toEqual({ ok: false, error });
  });

  it("uses the field's own wording when given", () => {
    const messages = { missing: 'Indiquez le montant à crédit.', zero: 'Le montant à crédit doit être supérieur à zéro.' };

    expect(readAmount(' ', messages)).toEqual({ ok: false, error: 'Indiquez le montant à crédit.' });
    expect(readAmount('0', messages)).toEqual({ ok: false, error: 'Le montant à crédit doit être supérieur à zéro.' });
    expect(readAmount('x', messages)).toEqual({ ok: false, error: 'Montant invalide (exemple : 1 500,250).' });
  });
});
