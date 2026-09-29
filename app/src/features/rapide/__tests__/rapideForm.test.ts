import { toAchatRapide, toOperationRapide, toVenteRapide, type AchatRapide, type VenteRapide } from '../rapideForm';

const DATE = '2026-09-29';

describe('toOperationRapide', () => {
  const base = { type: 'depense' as const, montant: '40', designation: ' mazout ', rubriqueId: 4, date: DATE };

  it('writes a dépense or an entrée in the chosen caisse', () => {
    expect(toOperationRapide(2, base)).toEqual({
      ok: true,
      caisseId: 2,
      input: { date: DATE, designation: 'mazout', rubriqueId: 4, entreeMillimes: 0, depenseMillimes: 40_000 },
    });
    expect(toOperationRapide(2, { ...base, type: 'entree', montant: '1 500,5' })).toMatchObject({
      ok: true,
      input: { entreeMillimes: 1_500_500, depenseMillimes: 0 },
    });
  });

  it('asks for the caisse and the amount', () => {
    expect(toOperationRapide(null, { ...base, montant: '' })).toEqual({
      ok: false,
      errors: { caisse: 'Choisissez la caisse.', montant: 'Indiquez le montant.' },
    });
  });
});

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
    expect(toVenteRapide(1, { ...base, mode: 'credit', clientNom: ' Kefi ', paye: '500' })).toMatchObject({
      ok: true,
      input: { montantCreditMillimes: 1_200_000, clientNom: 'Kefi' },
    });
    expect(toVenteRapide(1, { ...base, mode: 'credit', clientNom: 'Kefi' })).toMatchObject({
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

describe('toAchatRapide', () => {
  const base: AchatRapide = {
    source: 'interne',
    produit: ' Engrais ',
    valeur: '900',
    mode: 'comptant',
    paye: '',
    fournisseurNom: '',
    numBonLivraison: '',
    caisseId: 3,
    rubriqueId: null,
    date: DATE,
  };

  it('records a purchase de notre société paid from a caisse', () => {
    expect(toAchatRapide(base)).toEqual({
      ok: true,
      input: {
        source: 'interne',
        date: DATE,
        produit: 'Engrais',
        valeurMillimes: 900_000,
        numBonLivraison: null,
        fournisseurNom: null,
        montantCreditMillimes: 0,
        dateEcheance: null,
        caisseId: 3,
        rubriqueId: null,
      },
    });
  });

  it('never puts a purchase hors société in a caisse', () => {
    expect(toAchatRapide({ ...base, source: 'externe', rubriqueId: 7 })).toMatchObject({ ok: true, input: { caisseId: null, rubriqueId: null } });
  });

  it('on credit, needs the supplier and owes the rest', () => {
    expect(toAchatRapide({ ...base, mode: 'credit', paye: '300' })).toEqual({
      ok: false,
      errors: { fournisseurNom: 'Indiquez le fournisseur qui fait crédit.' },
    });
    expect(toAchatRapide({ ...base, mode: 'credit', paye: '300', fournisseurNom: 'Agil', numBonLivraison: ' 4471 ' })).toMatchObject({
      ok: true,
      input: { montantCreditMillimes: 600_000, fournisseurNom: 'Agil', numBonLivraison: '4471' },
    });
  });

  it('asks for the product and the value', () => {
    expect(toAchatRapide({ ...base, produit: ' ', valeur: 'abc' })).toEqual({
      ok: false,
      errors: { produit: 'Indiquez ce qui a été acheté.', valeur: 'Montant invalide (exemple : 1 500,250).' },
    });
  });
});
