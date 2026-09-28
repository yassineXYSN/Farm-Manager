export interface Choix {
  id: number;
  nom: string;
}

export type ChoixRapide = { type: 'creer' } | { type: 'direct'; id: number } | { type: 'choisir'; options: Choix[] };

/**
 * Where a quick-add button of the Accueil leads, for an entry that belongs
 * to a caisse or a site: creating the first one, straight to the form when
 * there is only one, or asking which one.
 */
export function choixRapide(liste: Choix[]): ChoixRapide {
  if (liste.length === 0) {
    return { type: 'creer' };
  }
  if (liste.length === 1) {
    return { type: 'direct', id: liste[0].id };
  }
  return { type: 'choisir', options: liste };
}
