import { toVenteRapide, type VenteRapide } from '../rapideForm';

const DATE = '2026-09-29';

describe('toVenteRapide', () => {
  const base: VenteRapide = { montant: '1700', mode: 'comptant', paye: '', clientNom: '', date: DATE };

  it('records a cash sale', () => {
    expect(toVenteRapide(1, base)).toEqual({
      ok: true,
      siteId: 1,
      input: { date: DATE, montantMillimes: 1_700_000, montantCreditMillimes: 0, clientNom: null, dateEcheance: null, note: null },
    });
  });

  it('on credit, owes what was not paid today', () => {
    expect(toVenteRapide(1, { ...base, mode: 'credit', clientNom: ' Karim ', paye: '500' })).toMatchObject({
      ok: true,
      input: { montantCreditMillimes: 1_200_000, clientNom: 'Karim' },
    });
    expect(toVenteRapide(1, { ...base, mode: 'credit', clientNom: 'Karim' })).toMatchObject({
      ok: true,
      input: { montantCreditMillimes: 1_700_000 },
    });
  });

  it('refuses a credit sale without a client, or fully paid', () => {
    expect(toVenteRapide(null, { ...base, mode: 'credit', paye: '1700' })).toEqual({
      ok: false,
      errors: { site: 'Choisissez le site.', clientNom: 'Indiquez le client qui doit le reste.', paye: 'Tout est payé : choisissez « Comptant ».' },
    });
  });
});
