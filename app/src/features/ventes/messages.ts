import type { CreditStatut } from '../../db/credits';
import { formatDinars } from '../../utils/currency';

// Texts shown before deleting, with French singulars ("sa vente", "un
// remboursement") rather than "1 vente" in a plural sentence.

export function messageSupprimerVente(vente: { creditPayeMillimes: number | null; nbRemboursements: number }): string {
  const { nbRemboursements } = vente;
  const paye = formatDinars(vente.creditPayeMillimes ?? 0);
  const remboursements =
    nbRemboursements === 0
      ? ''
      : nbRemboursements === 1
        ? ` Le remboursement déjà reçu (${paye}) sera aussi supprimé.`
        : ` Les ${nbRemboursements} remboursements déjà reçus (${paye}) seront aussi supprimés.`;
  return `Supprimer cette vente ?${remboursements} Cette action est définitive.`;
}

export function messageSupprimerSite(
  nom: string,
  { nbVentes, nbCredits, nbRemboursements }: { nbVentes: number; nbCredits: number; nbRemboursements: number },
): string {
  const ventes = nbVentes === 0 ? '' : nbVentes === 1 ? ' et sa vente' : ` et ses ${nbVentes} ventes`;
  const avec =
    nbRemboursements === 0 ? '' : nbRemboursements === 1 ? ', avec un remboursement' : `, avec ${nbRemboursements} remboursements`;
  const credits =
    nbCredits === 0
      ? ''
      : nbCredits === 1
        ? ` Un crédit client sera aussi supprimé${avec}.`
        : ` ${nbCredits} crédits clients seront aussi supprimés${avec}.`;
  return `Supprimer « ${nom} »${ventes} ?${credits} Cette action est définitive.`;
}

const STATUT_LABELS: Record<CreditStatut, string> = {
  ouvert: 'À payer',
  partiel: 'Partiellement payé',
  solde: 'Payé',
};

export const statutCreditLabel = (statut: CreditStatut) => STATUT_LABELS[statut];
