import type { CibleImport } from '../../db/importCaisses';
import { normalizeLabel } from '../../db/seed/rubriques';

// Where each sheet goes, before he changes anything: into the caisse that
// already has its name ("Vignes" into his "Vigne"), else a new caisse named
// after the sheet. Pure, so it is unit-tested.

interface Caisse {
  id: number;
  nom: string;
}

/** "Vignes", "vigne " and "VIGNE" are the same caisse. */
const cle = (nom: string) => normalizeLabel(nom).replace(/s$/, '');

export function caisseDuMemeNom<C extends Caisse>(caisses: C[], nom: string): C | undefined {
  return caisses.find((caisse) => normalizeLabel(caisse.nom) === normalizeLabel(nom)) ?? caisses.find((caisse) => cle(caisse.nom) === cle(nom));
}

export function cibleParDefaut(caisses: Caisse[], nomFeuille: string): CibleImport {
  const existante = caisseDuMemeNom(caisses, nomFeuille);
  return existante ? { type: 'existante', caisseId: existante.id } : { type: 'nouvelle', nom: nomFeuille };
}

/** A new caisse can take the sheet's name only if no caisse has it (SQLite compares names without case). */
export const nomLibre = (caisses: Caisse[], nom: string) =>
  !caisses.some((caisse) => caisse.nom.toLocaleLowerCase('fr') === nom.trim().toLocaleLowerCase('fr'));
