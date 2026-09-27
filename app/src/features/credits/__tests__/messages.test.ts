import type { CreditStatut } from '../../../db/credits';
import { formatDinars } from '../../../utils/currency';
import { messageSupprimerAvecCredit, statutCreditLabel } from '../messages';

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

it('names the state of a credit in his words', () => {
  const statuts: CreditStatut[] = ['ouvert', 'partiel', 'solde'];

  expect(statuts.map(statutCreditLabel)).toEqual(['À payer', 'Partiellement payé', 'Payé']);
});
