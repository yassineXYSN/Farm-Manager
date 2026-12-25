import type { Vente } from '../../../db/ventes';
import { emptyVenteForm, fromVente, nextVenteAfterSave, toVenteInput } from '../venteForm';

const base = emptyVenteForm('2026-09-27');
const credit = { ...base, montant: '5000', mode: 'credit' as const, montantCredit: '1700', clientNom: ' Karim ' };

describe('toVenteInput', () => {
  it('saves a cash sale with nothing on credit', () => {
    expect(toVenteInput({ ...base, montant: '1500', note: ' ' })).toEqual({
      ok: true,
      input: {
        date: '2026-09-27',
        montantMillimes: 1_500_000,
        montantCreditMillimes: 0,
        clientNom: null,
        dateEcheance: null,
        note: null,
      },
    });
  });

  it('saves the credit part, the client and the due date', () => {
    expect(toVenteInput({ ...credit, dateEcheance: '2026-10-15', note: 'raisin' })).toEqual({
      ok: true,
      input: {
        date: '2026-09-27',
        montantMillimes: 5_000_000,
        montantCreditMillimes: 1_700_000,
        clientNom: 'Karim',
        dateEcheance: '2026-10-15',
        note: 'raisin',
      },
    });
  });

  it('forgets the credit fields once switched back to comptant', () => {
    expect(toVenteInput({ ...credit, mode: 'comptant', dateEcheance: '2026-10-15' })).toEqual({
      ok: true,
      input: expect.objectContaining({ montantCreditMillimes: 0, clientNom: null, dateEcheance: null }),
    });
  });

  it('accepts a sale entirely on credit', () => {
    expect(toVenteInput({ ...credit, montantCredit: '5000' })).toMatchObject({
      ok: true,
      input: { montantCreditMillimes: 5_000_000 },
    });
  });

  it.each([
    [{ montant: '' }, { montant: 'Indiquez le montant.' }],
    [{ montantCredit: '' }, { montantCredit: 'Indiquez le montant à crédit.' }],
    [{ montantCredit: 'abc' }, { montantCredit: 'Montant invalide (exemple : 1 500,250).' }],
    [{ montantCredit: '0' }, { montantCredit: 'Le montant à crédit doit être supérieur à zéro.' }],
    [{ montantCredit: '5000,001' }, { montantCredit: 'Le montant à crédit ne peut pas dépasser le montant de la vente.' }],
    [{ clientNom: '  ' }, { clientNom: 'Indiquez le client qui achète à crédit.' }],
    [
      { montant: 'x', clientNom: '' },
      { montant: 'Montant invalide (exemple : 1 500,250).', clientNom: 'Indiquez le client qui achète à crédit.' },
    ],
  ])('refuses %j', (changes, errors) => {
    expect(toVenteInput({ ...credit, ...changes })).toEqual({ ok: false, errors });
  });
});

describe('fromVente', () => {
  const sale: Vente = {
    id: 1,
    siteId: 1,
    date: '2026-08-22',
    montantMillimes: 4_110_000,
    montantCreditMillimes: 1_100_500,
    clientId: 2,
    clientNom: 'Chedly Mabrouk',
    note: null,
    creditId: 3,
    creditStatut: 'ouvert',
    creditResteMillimes: 1_100_500,
    creditPayeMillimes: 0,
    creditDateEcheance: '2026-09-17',
    nbRemboursements: 0,
  };

  it('round-trips a sale being edited', () => {
    const state = fromVente(sale);

    expect(state).toEqual({
      date: '2026-08-22',
      montant: '4110',
      mode: 'credit',
      montantCredit: '1100,5',
      clientNom: 'Chedly Mabrouk',
      dateEcheance: '2026-09-17',
      note: '',
    });
    expect(toVenteInput(state)).toMatchObject({
      ok: true,
      input: { montantMillimes: 4_110_000, montantCreditMillimes: 1_100_500 },
    });
  });

  it('reads a cash sale as comptant', () => {
    expect(
      fromVente({
        ...sale,
        montantMillimes: 1_500_000,
        montantCreditMillimes: 0,
        clientId: null,
        clientNom: null,
        note: 'x',
        creditId: null,
        creditStatut: null,
        creditResteMillimes: null,
        creditPayeMillimes: null,
        creditDateEcheance: null,
      }),
    ).toEqual({ date: '2026-08-22', montant: '1500', mode: 'comptant', montantCredit: '', clientNom: '', dateEcheance: null, note: 'x' });
  });
});

it('keeps the day and the mode for the next sale', () => {
  expect(nextVenteAfterSave({ ...credit, date: '2026-08-01', note: 'n' })).toEqual({
    ...emptyVenteForm('2026-08-01'),
    mode: 'credit',
  });
});
