// Confirmation texts before a delete or a merge. French needs its own
// singular here ("son opération restera"), not "1 opération" in a plural
// sentence, so each count has its own wording.

export function messageSupprimerCaisse(nom: string, nbOperations: number): string {
  const avec = nbOperations === 0 ? '' : nbOperations === 1 ? ' et son opération' : ` et ses ${nbOperations} opérations`;
  return `Supprimer « ${nom} »${avec} ? Cette action est définitive.`;
}

export function messageFusionnerRubrique(from: string, into: string, nbOperations: number): string {
  if (nbOperations === 0) {
    return `« ${from} » sera supprimée et remplacée par « ${into} ».`;
  }
  const deplacees =
    nbOperations === 1
      ? `L'opération de « ${from} » passera`
      : `Les ${nbOperations} opérations de « ${from} » passeront`;
  return `${deplacees} dans « ${into} », puis « ${from} » sera supprimée.`;
}

export function messageSupprimerRubrique(nom: string, nbOperations: number): string {
  if (nbOperations === 0) {
    return `Supprimer « ${nom} » ?`;
  }
  const restent =
    nbOperations === 1 ? 'Son opération restera' : `Ses ${nbOperations} opérations resteront`;
  return `Supprimer « ${nom} » ? ${restent}, sans rubrique.`;
}
