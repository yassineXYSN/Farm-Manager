import type { Credit, CreditStatut, CreditType } from '../../db/credits';
import { formatDinars } from '../../utils/currency';
import { formatDateFr } from '../../utils/dates';

// Texts about credits shared by the sales, the purchases and the Crédits
// screens, with French singulars ("le remboursement") rather than
// "1 remboursement" in a plural sentence.

/** "Supprimer X ?" naming the payments that go with it; the noun is masculine either way. */
function messageSupprimer(
  sujet: string,
  nom: 'remboursement' | 'paiement',
  participe: 'reçu' | 'fait',
  nombre: number,
  payeMillimes: number,
): string {
  const paye = formatDinars(payeMillimes);
  const suite =
    nombre === 0
      ? ''
      : nombre === 1
        ? ` Le ${nom} déjà ${participe} (${paye}) sera aussi supprimé.`
        : ` Les ${nombre} ${nom}s déjà ${participe}s (${paye}) seront aussi supprimés.`;
  return `Supprimer ${sujet} ?${suite} Cette action est définitive.`;
}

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
  return messageSupprimer(sujet, 'remboursement', participe, entree.nbRemboursements, entree.creditPayeMillimes ?? 0);
}

/** Before deleting a standalone credit: names the payments that go with it (as R6). */
export function messageSupprimerCredit(
  type: CreditType,
  credit: { nbPaiements: number; montantPayeMillimes: number },
): string {
  const participe = type === 'client' ? 'reçu' : 'fait';
  return messageSupprimer('ce crédit', 'paiement', participe, credit.nbPaiements, credit.montantPayeMillimes);
}

export const MESSAGE_SUPPRIMER_PAIEMENT = 'Supprimer ce paiement ? Le reste à payer sera recalculé.';

/** "Vente · Mehrine", "Achat du 10/09/2026 · Mazout", or the motif of a standalone credit. */
export function origineCredit(
  credit: Pick<Credit, 'sourceType' | 'origine' | 'motif' | 'dateCreation'>,
  { avecDate = false }: { avecDate?: boolean } = {},
): string {
  if (credit.sourceType === null) {
    return credit.motif ?? '';
  }
  const quoi = credit.sourceType === 'vente' ? 'Vente' : 'Achat';
  const quand = avecDate ? ` du ${formatDateFr(credit.dateCreation)}` : '';
  return `${quoi}${quand} · ${credit.origine ?? ''}`;
}

const STATUT_LABELS: Record<CreditStatut, string> = {
  ouvert: 'À payer',
  partiel: 'Partiellement payé',
  solde: 'Payé',
};

export const statutCreditLabel = (statut: CreditStatut) => STATUT_LABELS[statut];
