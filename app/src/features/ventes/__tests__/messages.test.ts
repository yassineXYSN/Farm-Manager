import type { CreditStatut } from '../../../db/credits';
import { formatDinars } from '../../../utils/currency';
import { messageSupprimerSite, messageSupprimerVente, statutCreditLabel } from '../messages';

describe('messageSupprimerVente', () => {
  it.each([
    [{ creditPayeMillimes: null, nbRemboursements: 0 }, 'Supprimer cette vente ? Cette action est définitive.'],
    [
      { creditPayeMillimes: 1_000_000, nbRemboursements: 1 },
      `Supprimer cette vente ? Le remboursement déjà reçu (${formatDinars(1_000_000)}) sera aussi supprimé. Cette action est définitive.`,
    ],
    [
      { creditPayeMillimes: 3_000_000, nbRemboursements: 2 },
      `Supprimer cette vente ? Les 2 remboursements déjà reçus (${formatDinars(3_000_000)}) seront aussi supprimés. Cette action est définitive.`,
    ],
  ])('reads well for %j', (vente, message) => {
    expect(messageSupprimerVente(vente)).toBe(message);
  });
});

describe('messageSupprimerSite', () => {
  it.each([
    [[0, 0, 0], 'Supprimer « Mehrine » ? Cette action est définitive.'],
    [[1, 0, 0], 'Supprimer « Mehrine » et sa vente ? Cette action est définitive.'],
    [[12, 0, 0], 'Supprimer « Mehrine » et ses 12 ventes ? Cette action est définitive.'],
    [[12, 1, 0], 'Supprimer « Mehrine » et ses 12 ventes ? Un crédit client sera aussi supprimé. Cette action est définitive.'],
    [
      [12, 3, 1],
      'Supprimer « Mehrine » et ses 12 ventes ? 3 crédits clients seront aussi supprimés, avec un remboursement. Cette action est définitive.',
    ],
    [
      [12, 3, 2],
      'Supprimer « Mehrine » et ses 12 ventes ? 3 crédits clients seront aussi supprimés, avec 2 remboursements. Cette action est définitive.',
    ],
  ])('reads well for %j', ([nbVentes, nbCredits, nbRemboursements], message) => {
    expect(messageSupprimerSite('Mehrine', { nbVentes, nbCredits, nbRemboursements })).toBe(message);
  });
});

it('names the state of a credit in his words', () => {
  const statuts: CreditStatut[] = ['ouvert', 'partiel', 'solde'];

  expect(statuts.map(statutCreditLabel)).toEqual(['À payer', 'Partiellement payé', 'Payé']);
});
