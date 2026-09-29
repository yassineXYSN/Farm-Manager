import type { ApprovisionnementLigne } from '../../../db/approvisionnement';
import { emptyApproForm, formatQuantite, fromAppro, nextApproAfterSave, toApproInput } from '../approForm';

const base = { ...emptyApproForm('externe', '2026-09-27'), produit: 'Mazout', valeur: '1200,5' };
const credit = { ...base, mode: 'credit' as const, montantCredit: '1000', fournisseurNom: ' Station Agil ' };

describe('toApproInput', () => {
  it('saves a cash purchase with only what was typed', () => {
    expect(toApproInput({ ...base, produit: ' Mazout ', numBonLivraison: ' ', note: '' })).toEqual({
      ok: true,
      input: {
        source: 'externe',
        date: '2026-09-27',
        produit: 'Mazout',
        quantite: null,
        unite: null,
        valeurMillimes: 1_200_500,
        numBonLivraison: null,
        fournisseurNom: null,
        montantCreditMillimes: 0,
        dateEcheance: null,
        photoUri: null,
        ocrRawText: null,
        note: null,
        caisseId: null,
        rubriqueId: null,
      },
    });
  });

  it('keeps the caisse and its rubrique de notre société, never hors société', () => {
    const interne = { ...base, source: 'interne' as const, caisseId: 3, rubriqueId: 9 };
    expect(toApproInput(interne)).toMatchObject({ ok: true, input: { caisseId: 3, rubriqueId: 9 } });
    expect(toApproInput({ ...interne, source: 'externe' })).toMatchObject({ ok: true, input: { caisseId: null, rubriqueId: null } });
    expect(toApproInput({ ...interne, caisseId: null })).toMatchObject({ ok: true, input: { caisseId: null, rubriqueId: null } });
  });

  it('keeps the quantity with its unit, the bon de livraison, the supplier, the photo and the OCR text', () => {
    expect(
      toApproInput({
        ...base,
        quantite: '2,5',
        unite: ' tonne ',
        numBonLivraison: 'BL-4471',
        fournisseurNom: 'Station Agil',
        photoUri: 'file:///docs/photos/bl.jpg',
        ocrRawText: 'TOTAL 1200,500',
      }),
    ).toMatchObject({
      ok: true,
      input: {
        quantite: 2.5,
        unite: 'tonne',
        numBonLivraison: 'BL-4471',
        fournisseurNom: 'Station Agil',
        photoUri: 'file:///docs/photos/bl.jpg',
        ocrRawText: 'TOTAL 1200,500',
      },
    });
  });

  it('drops a unit given without a quantity', () => {
    expect(toApproInput({ ...base, unite: 'L' })).toMatchObject({ ok: true, input: { quantite: null, unite: null } });
  });

  it('saves the credit part, the supplier and the due date', () => {
    expect(toApproInput({ ...credit, dateEcheance: '2026-10-15' })).toMatchObject({
      ok: true,
      input: { montantCreditMillimes: 1_000_000, fournisseurNom: 'Station Agil', dateEcheance: '2026-10-15' },
    });
  });

  it('forgets the credit part and the due date once switched back to comptant, keeping the supplier', () => {
    expect(toApproInput({ ...credit, mode: 'comptant', dateEcheance: '2026-10-15' })).toMatchObject({
      ok: true,
      input: { montantCreditMillimes: 0, dateEcheance: null, fournisseurNom: 'Station Agil' },
    });
  });

  it.each([
    [{ produit: ' ' }, { produit: 'Indiquez ce qui a été acheté.' }],
    [{ valeur: '' }, { valeur: 'Indiquez la valeur.' }],
    [{ valeur: 'abc' }, { valeur: 'Montant invalide (exemple : 1 500,250).' }],
    [{ valeur: '0' }, { valeur: 'La valeur doit être supérieure à zéro.' }],
    [{ quantite: 'x' }, { quantite: 'Quantité invalide (exemple : 20 ou 2,5).' }],
    [{ quantite: '0' }, { quantite: 'La quantité doit être supérieure à zéro.' }],
    [{ montantCredit: '' }, { montantCredit: 'Indiquez le montant à crédit.' }],
    [{ montantCredit: '1200,501' }, { montantCredit: 'Le montant à crédit ne peut pas dépasser la valeur.' }],
    [{ fournisseurNom: '' }, { fournisseurNom: 'Indiquez le fournisseur qui fait crédit.' }],
    [
      { produit: '', valeur: '', fournisseurNom: '' },
      {
        produit: 'Indiquez ce qui a été acheté.',
        valeur: 'Indiquez la valeur.',
        fournisseurNom: 'Indiquez le fournisseur qui fait crédit.',
      },
    ],
  ])('refuses %j', (changes, errors) => {
    expect(toApproInput({ ...credit, ...changes })).toEqual({ ok: false, errors });
  });
});

describe('fromAppro', () => {
  const achat: ApprovisionnementLigne = {
    id: 1,
    source: 'interne',
    date: '2026-09-10',
    produit: 'Engrais',
    quantite: 2.5,
    unite: 'tonne',
    valeurMillimes: 3_000_000,
    numBonLivraison: 'BL-12',
    fournisseurId: 4,
    fournisseurNom: 'Coopérative',
    montantCreditMillimes: 1_000_250,
    creditId: 2,
    creditStatut: 'ouvert',
    creditResteMillimes: 1_000_250,
    creditPayeMillimes: 0,
    creditDateEcheance: '2026-10-01',
    nbRemboursements: 0,
    photoUri: 'file:///docs/photos/bl.jpg',
    ocrRawText: 'BL 12',
    note: null,
    caisseId: 7,
    caisseNom: 'Vignes',
    depenseId: 30,
    depenseRubriqueId: 12,
  };

  it('round-trips a purchase being edited', () => {
    const state = fromAppro(achat);

    expect(state).toEqual({
      source: 'interne',
      date: '2026-09-10',
      produit: 'Engrais',
      quantite: '2,5',
      unite: 'tonne',
      valeur: '3000',
      numBonLivraison: 'BL-12',
      fournisseurNom: 'Coopérative',
      mode: 'credit',
      montantCredit: '1000,25',
      dateEcheance: '2026-10-01',
      photoUri: 'file:///docs/photos/bl.jpg',
      ocrRawText: 'BL 12',
      note: '',
      caisseId: 7,
      rubriqueId: 12,
    });
    expect(toApproInput(state)).toMatchObject({
      ok: true,
      input: { valeurMillimes: 3_000_000, montantCreditMillimes: 1_000_250, quantite: 2.5, ocrRawText: 'BL 12' },
    });
  });
});

it('keeps the side, the day, the caisse and Comptant / À crédit for the next purchase', () => {
  expect(
    nextApproAfterSave({ ...credit, source: 'interne', date: '2026-08-01', photoUri: 'file:///x', caisseId: 3, rubriqueId: 9 }),
  ).toEqual({
    ...emptyApproForm('interne', '2026-08-01', 3),
    mode: 'credit',
  });
});

it('shows a quantity the French way', () => {
  expect([formatQuantite(200), formatQuantite(2.5), formatQuantite(0.25)]).toEqual(['200', '2,5', '0,25']);
});
