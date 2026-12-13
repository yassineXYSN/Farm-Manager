import type { ApprovisionnementLigne } from '../../../db/approvisionnement';
import { emptyApproForm, estAchatComptant, formatQuantite, fromAppro, nextApproAfterSave, toApproInput } from '../approForm';

// An achat is always entirely à crédit (R27): the form has no payment mode and
// no caisse; its supplier is required, being owed the valeur.
const base = { ...emptyApproForm('externe', '2026-09-27'), produit: 'Mazout', valeur: '1200,5', fournisseurNom: ' Station Agil ' };

describe('toApproInput', () => {
  it('saves a purchase with only what was typed, owed to its supplier', () => {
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
        fournisseurNom: 'Station Agil',
        dateEcheance: null,
        photoUri: null,
        ocrRawText: null,
        note: null,
        caisseId: null,
      },
    });
  });

  it('carries the caisse it is linked to (R31), or none', () => {
    expect(toApproInput({ ...base, caisseId: 3 })).toMatchObject({ ok: true, input: { caisseId: 3 } });
  });

  it('keeps the quantity with its unit, the bon de livraison, the due date, the photo and the OCR text', () => {
    expect(
      toApproInput({
        ...base,
        quantite: '2,5',
        unite: ' tonne ',
        numBonLivraison: 'BL-4471',
        dateEcheance: '2026-10-15',
        photoUri: 'file:///docs/photos/bl.jpg',
        ocrRawText: 'TOTAL 1200,500',
      }),
    ).toMatchObject({
      ok: true,
      input: {
        quantite: 2.5,
        unite: 'tonne',
        numBonLivraison: 'BL-4471',
        dateEcheance: '2026-10-15',
        photoUri: 'file:///docs/photos/bl.jpg',
        ocrRawText: 'TOTAL 1200,500',
      },
    });
  });

  it('drops a unit given without a quantity', () => {
    expect(toApproInput({ ...base, unite: 'L' })).toMatchObject({ ok: true, input: { quantite: null, unite: null } });
  });

  it('lets an old achat paid cash be saved without a supplier', () => {
    expect(toApproInput({ ...base, fournisseurNom: '' }, { fournisseurFacultatif: true })).toMatchObject({
      ok: true,
      input: { fournisseurNom: null },
    });
  });

  it.each([
    [{ produit: ' ' }, { produit: 'Indiquez ce qui a été acheté.' }],
    [{ valeur: '' }, { valeur: 'Indiquez la valeur.' }],
    [{ valeur: 'abc' }, { valeur: 'Montant invalide (exemple : 1 500,250).' }],
    [{ valeur: '0' }, { valeur: 'La valeur doit être supérieure à zéro.' }],
    [{ quantite: 'x' }, { quantite: 'Quantité invalide (exemple : 20 ou 2,5).' }],
    [{ quantite: '0' }, { quantite: 'La quantité doit être supérieure à zéro.' }],
    [{ fournisseurNom: ' ' }, { fournisseurNom: 'Indiquez le fournisseur : un achat est toujours à crédit.' }],
    [
      { produit: '', valeur: '', fournisseurNom: '' },
      {
        produit: 'Indiquez ce qui a été acheté.',
        valeur: 'Indiquez la valeur.',
        fournisseurNom: 'Indiquez le fournisseur : un achat est toujours à crédit.',
      },
    ],
  ])('refuses %j', (changes, errors) => {
    expect(toApproInput({ ...base, ...changes })).toEqual({ ok: false, errors });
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
    caisseId: 5,
    caisseNom: 'Vignes',
    montantCreditMillimes: 3_000_000,
    creditId: 2,
    creditStatut: 'ouvert',
    creditResteMillimes: 3_000_000,
    creditPayeMillimes: 0,
    creditDateEcheance: '2026-10-01',
    nbRemboursements: 0,
    photoUri: 'file:///docs/photos/bl.jpg',
    ocrRawText: 'BL 12',
    note: null,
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
      dateEcheance: '2026-10-01',
      photoUri: 'file:///docs/photos/bl.jpg',
      ocrRawText: 'BL 12',
      note: '',
      caisseId: 5,
    });
    expect(toApproInput(state)).toMatchObject({
      ok: true,
      input: { valeurMillimes: 3_000_000, fournisseurNom: 'Coopérative', quantite: 2.5, ocrRawText: 'BL 12', caisseId: 5 },
    });
  });

  it('tells an old achat paid cash from one owed', () => {
    expect(estAchatComptant({ ...achat, montantCreditMillimes: 0, creditId: null })).toBe(true);
    expect(estAchatComptant(achat)).toBe(false);
    expect(estAchatComptant(null)).toBe(false);
  });
});

it('keeps the side and the day for the next purchase', () => {
  expect(nextApproAfterSave({ ...base, source: 'interne', date: '2026-08-01', photoUri: 'file:///x' })).toEqual(
    emptyApproForm('interne', '2026-08-01'),
  );
});

it('shows a quantity the French way', () => {
  expect([formatQuantite(200), formatQuantite(2.5), formatQuantite(0.25)]).toEqual(['200', '2,5', '0,25']);
});
