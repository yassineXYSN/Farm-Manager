import { emptyTransfertForm, toTransfertInput } from '../transfertForm';

const form = (changes = {}) => ({ ...emptyTransfertForm(1, 10, '2026-10-29'), siteDestId: 20, quantite: '12,5', ...changes });

describe('toTransfertInput', () => {
  it('turns the text into thousandths', () => {
    expect(toTransfertInput(form(), 50_000, '50 kg')).toEqual({
      ok: true,
      input: { produitId: 1, siteSourceId: 10, siteDestId: 20, date: '2026-10-29', quantiteMilli: 12_500, note: '' },
    });
  });

  it('asks for what is missing: the arrival site, a quantity, and not more than is there', () => {
    expect(toTransfertInput(form({ siteDestId: null }), 50_000, '50 kg')).toMatchObject({ ok: false, errors: { dest: expect.any(String) } });
    expect(toTransfertInput(form({ siteDestId: 10 }), 50_000, '50 kg')).toMatchObject({ ok: false, errors: { dest: expect.any(String) } });
    expect(toTransfertInput(form({ quantite: '' }), 50_000, '50 kg')).toMatchObject({ ok: false, errors: { quantite: expect.any(String) } });
    expect(toTransfertInput(form({ quantite: '60' }), 50_000, '50 kg')).toMatchObject({ ok: false, errors: { quantite: expect.stringContaining('50 kg') } });
  });
});
