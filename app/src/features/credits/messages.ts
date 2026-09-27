import type { CreditStatut } from '../../db/credits';
import { formatDinars } from '../../utils/currency';

// Texts about credits shared by the sales, the purchases and (Phase 5) the
// Crédits screens, with French singulars ("le remboursement") rather than
// "1 remboursement" in a plural sentence.

/**
 * Before deleting a sale or a purchase: names the repayments that go with it
 * (decision R6). `participe` agrees with "remboursement": "reçu" for a client
 * paying us back, "fait" for us paying a supplier.
 */
export function messageSupprimerAvecCredit(
  sujet: string,
  participe: 'reçu' | 'fait',
  entree: { creditPayeMillimes: number | null; nbRemboursements: number },
): string {
  const { nbRemboursements } = entree;
  const paye = formatDinars(entree.creditPayeMillimes ?? 0);
  const remboursements =
    nbRemboursements === 0
      ? ''
      : nbRemboursements === 1
        ? ` Le remboursement déjà ${participe} (${paye}) sera aussi supprimé.`
        : ` Les ${nbRemboursements} remboursements déjà ${participe}s (${paye}) seront aussi supprimés.`;
  return `Supprimer ${sujet} ?${remboursements} Cette action est définitive.`;
}

const STATUT_LABELS: Record<CreditStatut, string> = {
  ouvert: 'À payer',
  partiel: 'Partiellement payé',
  solde: 'Payé',
};

export const statutCreditLabel = (statut: CreditStatut) => STATUT_LABELS[statut];
