import type { CreditStatut } from '../../../db/credits';
import { formatDinars } from '../../../utils/currency';
import { makeCredit } from '../../../test-utils/makeCredit';
import {
  MESSAGE_SUPPRIMER_PAIEMENT,
  messageSupprimerAvecCredit,
  messageSupprimerCredit,
  origineCredit,
  statutCreditLabel,
} from '../messages';

describe('messageSupprimerAvecCredit', () => {
  it.each([
    [{ creditPayeMillimes: null, nbRemboursements: 0 }, 'Supprimer cet approvisionnement ? Cette action est définitive.'],
    [
      { creditPayeMillimes: 400_000, nbRemboursements: 1 },
      `Supprimer cet approvisionnement ? Le remboursement déjà fait (${formatDinars(400_000)}) sera aussi supprimé. Cette action est définitive.`,
    ],
    [
      { creditPayeMillimes: 900_000, nbRemboursements: 3 },
      `Supprimer cet approvisionnement ? Les 3 remboursements déjà faits (${formatDinars(900_000)}) seront aussi supprimés. Cette action est définitive.`,
    ],
  ])('names what goes with a purchase: %j', (entry, message) => {
    expect(messageSupprimerAvecCredit('cet approvisionnement', 'fait', entry)).toBe(message);
  });
});

describe('messageSupprimerCredit', () => {
  it.each([
    ['client' as const, 0, 0, 'Supprimer ce crédit ? Cette action est définitive.'],
    [
      'client' as const,
      1,
      400_000,
      `Supprimer ce crédit ? Le paiement déjà reçu (${formatDinars(400_000)}) sera aussi supprimé. Cette action est définitive.`,
    ],
    [
      'fournisseur' as const,
      2,
      900_000,
      `Supprimer ce crédit ? Les 2 paiements déjà faits (${formatDinars(900_000)}) seront aussi supprimés. Cette action est définitive.`,
    ],
  ])('names the payments that go with a %s credit (%i)', (type, nbPaiements, montantPayeMillimes, message) => {
    expect(messageSupprimerCredit(type, { nbPaiements, montantPayeMillimes })).toBe(message);
  });

  it('warns that deleting a payment reopens what is owed', () => {
    expect(MESSAGE_SUPPRIMER_PAIEMENT).toBe('Supprimer ce paiement ? Le reste à payer sera recalculé.');
  });
});

describe('origineCredit', () => {
  it('says what a credit comes from: a sale, a purchase, or its motif', () => {
    const vente = makeCredit({ sourceType: 'vente', sourceId: 3, origine: 'Mehrine', motif: null, dateCreation: '2026-08-22' });
    const achat = makeCredit({ sourceType: 'approvisionnement', sourceId: 5, origine: 'Mazout', motif: null, dateCreation: '2026-09-10' });

    expect([vente, achat, makeCredit()].map((c) => origineCredit(c))).toEqual(['Vente · Mehrine', 'Achat · Mazout', 'avance']);
    expect(origineCredit(vente, { avecDate: true })).toBe('Vente du 22/08/2026 · Mehrine');
    expect(origineCredit(achat, { avecDate: true })).toBe('Achat du 10/09/2026 · Mazout');
  });
});

it('names the state of a credit in his words', () => {
  const statuts: CreditStatut[] = ['ouvert', 'partiel', 'solde'];

  expect(statuts.map(statutCreditLabel)).toEqual(['À payer', 'Partiellement payé', 'Payé']);
});
