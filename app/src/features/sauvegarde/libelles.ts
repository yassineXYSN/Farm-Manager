import { plural } from '../../db/validate';
import { formatDateFr, formatHeure, todayIso } from '../../utils/dates';

// The words of the backup screens, in the glossary's vocabulary.

/** The tables shown in the restore preview, in the order he thinks of them. */
export const LIBELLES_TABLES: [string, string][] = [
  ['caisses', 'Caisses'],
  ['transactions', 'Opérations'],
  ['rubriques', 'Rubriques'],
  ['sites_vente', 'Sites de vente'],
  ['ventes', 'Ventes'],
  ['clients', 'Clients'],
  ['approvisionnements', 'Approvisionnements'],
  ['fournisseurs', 'Fournisseurs'],
  ['credits', 'Crédits'],
  ['paiements_credit', 'Paiements'],
  ['produits', 'Produits en stock'],
  ['mouvements_stock', 'Mouvements de stock'],
  ['employes', 'Employés'],
  ['pointages', 'Jours pointés'],
  ['versements_employe', 'Paiements aux employés'],
];

const ESSENTIEL: [string, string][] = [
  ['caisses', 'caisse'],
  ['transactions', 'opération'],
  ['ventes', 'vente'],
  ['approvisionnements', 'approvisionnement'],
  ['credits', 'crédit'],
  ['produits', 'produit'],
  ['employes', 'employé'],
];

/** "3 caisses, 412 opérations, 18 ventes…": what he typed, without the lookup tables; null when nothing. */
export function resumeDonnees(compte: Record<string, number>): string | null {
  const parties = ESSENTIEL.filter(([table]) => (compte[table] ?? 0) > 0).map(([table, mot]) => plural(compte[table], mot));
  return parties.length > 0 ? parties.join(', ') : null;
}

/** "28/09/2026 à 15:02" on the phone's clock, or null for a date that cannot be read. */
export function dateExport(exporteLe: string): string | null {
  const date = new Date(exporteLe);
  if (!exporteLe || Number.isNaN(date.getTime())) {
    return null;
  }
  return `${formatDateFr(todayIso(date))} à ${formatHeure(date.getHours(), date.getMinutes())}`;
}
