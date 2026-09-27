import { formatDinars } from '../../../utils/currency';
import { emptyPaiementForm, fromPaiement, toPaiementInput } from '../paiementForm';

const base = emptyPaiementForm('2026-09-27');

describe('payment form', () => {
  it('starts today, empty', () => {
    expect(base).toEqual({ date: '2026-09-27', montant: '', note: '' });
  });

  it('saves the day, the amount and the note', () => {
    expect(toPaiementInput({ ...base, montant: '700', note: ' espèces ' }, 1_700_000)).toEqual({
      ok: true,
      input: { date: '2026-09-27', montantMillimes: 700_000, note: 'espèces' },
    });
    expect(toPaiementInput({ ...base, montant: '1700', note: '  ' }, 1_700_000)).toEqual({
      ok: true,
      input: { date: '2026-09-27', montantMillimes: 1_700_000, note: null },
    });
  });

  it.each([
    ['', 'Indiquez le montant.'],
    ['abc', 'Montant invalide (exemple : 1 500,250).'],
    ['0', 'Le montant doit être supérieur à zéro.'],
    ['1700,001', `Ce paiement dépasse le reste à payer (${formatDinars(1_700_000)}).`],
  ])('refuses "%s" on the amount field', (montant, error) => {
    expect(toPaiementInput({ ...base, montant }, 1_700_000)).toEqual({ ok: false, errors: { montant: error } });
  });

  it('opens a saved payment as it was entered', () => {
    expect(fromPaiement({ id: 1, creditId: 2, date: '2026-09-10', montantMillimes: 300_250, note: null })).toEqual({
      date: '2026-09-10',
      montant: '300,25',
      note: '',
    });
  });
});
