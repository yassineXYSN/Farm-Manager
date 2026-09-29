import type { SourceAppro } from './approvisionnement';
import type { Db } from './types';

// What the quick-add screens (opened from the home-screen widgets) need to
// be filled in a few taps: the caisse, site and side chosen last time, and
// what he types most often in a caisse. The last choices live in
// `parametres`, so a backup carries them.

export interface DerniersChoix {
  caisseId: number | null;
  siteId: number | null;
  sourceAchat: SourceAppro | null;
  /** The caisse the last purchase de notre société was paid from. */
  caisseAchatId: number | null;
}

const CLES = {
  caisseId: 'rapide_caisse',
  siteId: 'rapide_site',
  sourceAchat: 'rapide_source_achat',
  caisseAchatId: 'rapide_caisse_achat',
} as const;

export async function getDerniersChoix(db: Db): Promise<DerniersChoix> {
  const rows = await db.getAllAsync<{ cle: string; valeur: string }>(
    `SELECT cle, valeur FROM parametres WHERE cle IN (?, ?, ?, ?)`,
    Object.values(CLES),
  );
  const lu = new Map(rows.map((row) => [row.cle, row.valeur]));
  const id = (cle: string) => (/^\d+$/.test(lu.get(cle) ?? '') ? Number(lu.get(cle)) : null);
  const source = lu.get(CLES.sourceAchat);
  return {
    caisseId: id(CLES.caisseId),
    siteId: id(CLES.siteId),
    sourceAchat: source === 'interne' || source === 'externe' ? source : null,
    caisseAchatId: id(CLES.caisseAchatId),
  };
}

/** Remembers the choices of the entry just saved; a null forgets one. */
export async function setDerniersChoix(db: Db, choix: Partial<DerniersChoix>): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const [champ, valeur] of Object.entries(choix) as [keyof DerniersChoix, DerniersChoix[keyof DerniersChoix]][]) {
      if (valeur === undefined) {
        continue;
      }
      if (valeur === null) {
        await db.runAsync('DELETE FROM parametres WHERE cle = ?', [CLES[champ]]);
      } else {
        await db.runAsync(
          'INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur',
          [CLES[champ], String(valeur)],
        );
      }
    }
  });
}

export interface DesignationFrequente {
  designation: string;
  /** The rubrique it had the last time. */
  rubriqueId: number | null;
}

export interface SuggestionsCaisse {
  /** Most typed first. */
  designations: DesignationFrequente[];
  /** Most used first. */
  rubriques: { id: number; nom: string }[];
}

/**
 * What he types most in this caisse on this side (entrée or dépense): the
 * désignations, each with the rubrique it had last time, and the rubriques.
 * A purchase's dépense is left out: it is written by its purchase.
 */
export async function getSuggestionsCaisse(
  db: Db,
  caisseId: number,
  sens: 'entree' | 'depense',
  limite = 8,
): Promise<SuggestionsCaisse> {
  const cote = sens === 'entree' ? 'entree_millimes > 0' : 'depense_millimes > 0';
  const designations = await db.getAllAsync<DesignationFrequente>(
    `SELECT t.designation, t.rubrique_id AS rubriqueId
       FROM transactions t
       JOIN (SELECT MAX(id) AS id, COUNT(*) AS n
               FROM transactions
              WHERE caisse_id = ? AND ${cote} AND approvisionnement_id IS NULL AND trim(designation) <> ''
              GROUP BY trim(designation) COLLATE NOCASE) g ON g.id = t.id
      ORDER BY g.n DESC, t.id DESC
      LIMIT ?`,
    [caisseId, limite],
  );
  const rubriques = await db.getAllAsync<{ id: number; nom: string }>(
    `SELECT r.id, r.nom
       FROM rubriques r
       JOIN transactions t ON t.rubrique_id = r.id
      WHERE t.caisse_id = ? AND t.${cote} AND t.approvisionnement_id IS NULL
      GROUP BY r.id
      ORDER BY COUNT(*) DESC, MAX(t.id) DESC
      LIMIT ?`,
    [caisseId, limite],
  );
  return { designations: designations.map((d) => ({ ...d, designation: d.designation.trim() })), rubriques };
}
