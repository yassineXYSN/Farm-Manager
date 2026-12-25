import type { Credit } from '../../../db/credits';
import { emptyCreditForm, fromCredit, nomLabel, sideLabel, toStandaloneCreditInput } from '../creditForm';

const base = emptyCreditForm('2026-09-27');
const karim = { ...base, nom: ' Karim ', montant: '1 700', motif: ' avance ' };

const credit: Credit = {
  id: 4,
  type: 'fournisseur',
  contrepartieNom: 'Station Agil',
  clientId: null,
  fournisseurId: 2,
  sourceType: null,
  sourceId: null,
  motif: 'mazout de juin',
  montantTotalMillimes: 700_500,
  montantPayeMillimes: 200_000,
  resteMillimes: 500_500,
  dateCreation: '2026-06-30',
  dateEcheance: '2026-10-15',
  statut: 'partiel',
  origine: null,
  sourceSiteId: null,
  sourceAppro: null,
  nbPaiements: 1,
};

describe('credit form', () => {
  it('starts on "On nous doit", dated today, with no due date', () => {
    expect(base).toEqual({ type: 'client', nom: '', montant: '', motif: '', date: '2026-09-27', dateEcheance: null });
  });

  it('names the two sides and the person in his words', () => {
    expect([sideLabel('client'), sideLabel('fournisseur')]).toEqual(['On nous doit', 'Nous devons']);
    expect([nomLabel('client'), nomLabel('fournisseur')]).toEqual(['Client / personne', 'Fournisseur']);
  });

  it('saves who, how much, why and when', () => {
    expect(toStandaloneCreditInput({ ...karim, dateEcheance: '2026-10-15' })).toEqual({
      ok: true,
      input: {
        type: 'client',
        nom: 'Karim',
        montantMillimes: 1_700_000,
        motif: 'avance',
        date: '2026-09-27',
        dateEcheance: '2026-10-15',
      },
    });
  });

  it('says every problem at once, each under its field', () => {
    expect(toStandaloneCreditInput(base)).toEqual({
      ok: false,
      errors: { nom: 'Indiquez le nom de la personne.', montant: 'Indiquez le montant.', motif: 'Indiquez le motif.' },
    });
    expect(toStandaloneCreditInput({ ...karim, type: 'fournisseur', nom: ' ', montant: 'abc' })).toEqual({
      ok: false,
      errors: { nom: 'Indiquez le fournisseur.', montant: 'Montant invalide (exemple : 1 500,250).' },
    });
    expect(toStandaloneCreditInput({ ...karim, montant: '0' })).toEqual({
      ok: false,
      errors: { montant: 'Le montant doit être supérieur à zéro.' },
    });
  });

  it('opens a saved credit as it was entered, and saves it back unchanged', () => {
    const state = fromCredit(credit);

    expect(state).toEqual({
      type: 'fournisseur',
      nom: 'Station Agil',
      montant: '700,5',
      motif: 'mazout de juin',
      date: '2026-06-30',
      dateEcheance: '2026-10-15',
    });
    expect(toStandaloneCreditInput(state)).toEqual({
      ok: true,
      input: {
        type: 'fournisseur',
        nom: 'Station Agil',
        montantMillimes: 700_500,
        motif: 'mazout de juin',
        date: '2026-06-30',
        dateEcheance: '2026-10-15',
      },
    });
  });
});
