import { fixDigits, fold } from '../normalize';

describe('fold', () => {
  it('upper-cases, folds French accents and collapses spaces', () => {
    expect(fold('  Net à  payer :  Désignation, Échéance, reçu, œuf ')).toBe(
      'NET A PAYER : DESIGNATION, ECHEANCE, RECU, OEUF',
    );
  });

  it('keeps the characters that matter to amounts and numbers', () => {
    expect(fold('N° 12/09 – 1 250,000 DT € $')).toBe('N° 12/09 - 1 250,000 DT € $');
  });

  it('turns typographic apostrophes and non-breaking spaces into plain ones', () => {
    expect(fold('main d’œuvre 1 250')).toBe("MAIN D'OEUVRE 1 250");
  });
});

describe('fixDigits', () => {
  it('reads O as 0 and l, I, | as 1 inside a number', () => {
    expect(fixDigits('TOTAL 1.25O,OOO DT')).toBe('TOTAL 1.250,000 DT');
    expect(fixDigits('Date 2O/O9/2O26')).toBe('Date 20/09/2026');
    expect(fixDigits('1l0,25O')).toBe('110,250');
    expect(fixDigits('4|71')).toBe('4171');
  });

  it('leaves words alone, even right after a number', () => {
    expect(fixDigits('12 Octobre 2026')).toBe('12 Octobre 2026');
    expect(fixDigits('No 4471 Ol')).toBe('No 4471 Ol');
    expect(fixDigits('20 Litres')).toBe('20 Litres');
    expect(fixDigits('BL-4471 Il')).toBe('BL-4471 Il');
  });
});
