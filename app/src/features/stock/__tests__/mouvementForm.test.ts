import { emptyMouvementForm, fromMouvement, toMouvementInput } from '../mouvementForm';

describe('movement form', () => {
  const base = { ...emptyMouvementForm('entree', 3, '2026-10-04'), quantite: '5,2' };

  it('turns what is typed into thousandths, with a comma, a point or spaces', () => {
    for (const [saisi, milli] of [['5,2', 5_200], ['5.2', 5_200], ['1 075', 1_075_000], ['0,6', 600], ['12', 12_000]] as const) {
      expect(toMouvementInput({ ...base, quantite: saisi }, 7)).toEqual({
        ok: true,
        input: { produitId: 7, siteId: 3, date: '2026-10-04', sens: 'entree', quantiteMilli: milli, note: '' },
      });
    }
  });

  it('asks for a quantity above zero and for a site', () => {
    for (const quantite of ['', '0', 'abc', '-3', '1,2345']) {
      expect(toMouvementInput({ ...base, quantite }, 7)).toMatchObject({ ok: false, errors: { quantite: expect.stringContaining('quantité') } });
    }
    expect(toMouvementInput({ ...base, siteId: null }, 7)).toEqual({ ok: false, errors: { site: 'Choisissez le site.' } });
  });

  it('shows a saved movement back as it was typed', () => {
    const form = fromMouvement({ id: 1, produitId: 7, siteId: 3, siteNom: 'Mehrine', date: '2026-10-05', sens: 'sortie', quantiteMilli: 2_500, note: null });
    expect(form).toEqual({ sens: 'sortie', quantite: '2,5', siteId: 3, date: '2026-10-05', note: '' });
  });
});
