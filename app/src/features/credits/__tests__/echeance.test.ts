import { makeCredit } from '../../../test-utils/makeCredit';
import { echeanceLabel, totauxCredits } from '../echeance';

describe('echeanceLabel', () => {
  const today = '2026-09-27';

  it.each([
    ['2026-09-22', 'En retard de 5 jours', true],
    ['2026-09-26', 'En retard de 1 jour', true],
    ['2026-09-27', "À payer aujourd'hui", false],
    ['2026-09-28', 'À payer demain', false],
    ['2026-09-30', 'À payer avant le 30/09/2026 · dans 3 jours', false],
  ])('due %s → "%s"', (dateEcheance, text, retard) => {
    expect(echeanceLabel(dateEcheance, today)).toEqual({ text, retard });
  });
});

describe('totauxCredits', () => {
  it('adds up what is still owed, each way', () => {
    const credits = [
      makeCredit({ type: 'client', resteMillimes: 1_000_000, statut: 'partiel' }),
      makeCredit({ type: 'client', resteMillimes: 500_000 }),
      makeCredit({ type: 'fournisseur', resteMillimes: 700_000 }),
      makeCredit({ type: 'fournisseur', resteMillimes: 0, statut: 'solde' }),
    ];

    expect(totauxCredits(credits)).toEqual({ onNousDoitMillimes: 1_500_000, nousDevonsMillimes: 700_000 });
    expect(totauxCredits([])).toEqual({ onNousDoitMillimes: 0, nousDevonsMillimes: 0 });
  });
});
