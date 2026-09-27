import { messageSupprimerAvecCredit } from '../credits/messages';

// Texts shown before deleting, with French singulars ("sa vente", "un
// remboursement") rather than "1 vente" in a plural sentence.

export const messageSupprimerVente = (vente: { creditPayeMillimes: number | null; nbRemboursements: number }) =>
  messageSupprimerAvecCredit('cette vente', 'reçu', vente);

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
