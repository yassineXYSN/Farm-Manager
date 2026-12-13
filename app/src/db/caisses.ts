import { DomainError } from './errors';
import type { Db } from './types';
import { nowIso, optionalText, requiredText } from './validate';

export interface CaisseInput {
  nom: string;
  description?: string | null;
  /** His "Alimentation caisse": where the money comes in. There can be several. */
  globale?: boolean;
  /** The global caisse this one falls under (its dépenses count in that bilan); null = none. Ignored for a global caisse. */
  groupeId?: number | null;
  /** For a global caisse: exactly the caisses that fall under it (the others it had are freed). Left out = unchanged. */
  membres?: number[];
  /** Paid from the global cash but outside the project profit (his SGR, SICEB). */
  aPart?: boolean;
}

export interface CaisseResume {
  id: number;
  nom: string;
  description: string | null;
  totalEntreesMillimes: number;
  totalDepensesMillimes: number;
  /** Can be negative: his project caisses only record dépenses. */
  soldeMillimes: number;
  nbOperations: number;
  globale: boolean;
  aPart: boolean;
  /** The global caisse it falls under, or null. */
  groupeId: number | null;
}

type CaisseLigne = Omit<CaisseResume, 'globale' | 'aPart'> & { globale: number; aPart: number };
const enResume = (ligne: CaisseLigne): CaisseResume => ({ ...ligne, globale: ligne.globale === 1, aPart: ligne.aPart === 1 });

export interface TotalGlobale {
  id: number;
  nom: string;
  /** The global caisse's own solde plus the soldes of the caisses attached to it. */
  totalMillimes: number;
  /** How many caisses are attached to it. */
  nbCaisses: number;
}

/**
 * One total per global caisse: its own solde plus the soldes of the caisses
 * that fall under it. Never stored. The caisses under no global caisse belong
 * to none of these totals, only to the overall "Total caisses".
 */
export function totauxParGlobale(caisses: CaisseResume[]): TotalGlobale[] {
  return caisses
    .filter((caisse) => caisse.globale)
    .map((globale) => {
      const membres = caisses.filter((caisse) => caisse.groupeId === globale.id);
      return {
        id: globale.id,
        nom: globale.nom,
        totalMillimes: membres.reduce((somme, caisse) => somme + caisse.soldeMillimes, globale.soldeMillimes),
        nbCaisses: membres.length,
      };
    });
}

/**
 * Whether a caisse takes entrées (R28): a global caisse does, and so does one
 * under no global caisse. A caisse attached to a global one only records
 * dépenses: the money comes in there.
 */
export function accepteEntrees(caisse: { globale: boolean; groupeId: number | null }): boolean {
  return caisse.globale || caisse.groupeId === null;
}

/** The data-side twin of `accepteEntrees`: a DomainError when a new entrée is refused in this caisse. */
export async function assertEntreeAutorisee(db: Db, caisseId: number): Promise<void> {
  const caisse = await db.getFirstAsync<{ globale: number; groupeId: number | null; groupeNom: string | null }>(
    'SELECT c.globale, c.groupe_id AS groupeId, g.nom AS groupeNom FROM caisses c LEFT JOIN caisses g ON g.id = c.groupe_id WHERE c.id = ?',
    [caisseId],
  );
  if (caisse && caisse.globale !== 1 && caisse.groupeId !== null) {
    throw new DomainError(
      `Seule la caisse globale reçoit de l'argent : notez ici une dépense, ou ajoutez l'entrée dans « ${caisse.groupeNom} ».`,
    );
  }
}

async function validate(db: Db, input: CaisseInput, exceptId: number | null) {
  const nom = requiredText(input.nom, 'Donnez un nom à la caisse.');
  const clash = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM caisses WHERE nom = ? COLLATE NOCASE AND id IS NOT ?',
    [nom, exceptId],
  );
  if (clash) {
    throw new DomainError(`Une caisse « ${nom} » existe déjà.`);
  }
  const globale = input.globale === true;
  // undefined = no choice made (callers that only rename leave it as it is); null = under none.
  let groupeId: number | null | undefined = globale ? null : input.groupeId === undefined ? undefined : null;
  if (!globale && input.groupeId != null) {
    const groupe = await db.getFirstAsync<{ id: number }>('SELECT id FROM caisses WHERE id = ? AND globale = 1 AND id IS NOT ?', [input.groupeId, exceptId]);
    if (!groupe) {
      throw new DomainError("Cette caisse globale n'existe plus : choisissez-en une autre.");
    }
    groupeId = groupe.id;
  }
  // The global caisse is the source of the cash: it cannot also be "à part", nor fall under another.
  return { nom, description: optionalText(input.description), globale: globale ? 1 : 0, aPart: !globale && input.aPart === true ? 1 : 0, groupeId };
}

/** Makes `membres` the caisses under the global caisse `globaleId`; the ones it had before and not listed are freed. */
async function rattacher(db: Db, globaleId: number, membres: number[]): Promise<void> {
  const ids = membres.filter((id) => id !== globaleId);
  if (ids.length === 0) {
    // `NOT IN (NULL)` is never true in SQL: an empty list must free everything without it.
    await db.runAsync('UPDATE caisses SET groupe_id = NULL WHERE groupe_id = ?', [globaleId]);
    return;
  }
  const marques = ids.map(() => '?').join(', ');
  await db.runAsync(`UPDATE caisses SET groupe_id = NULL WHERE groupe_id = ? AND id NOT IN (${marques})`, [globaleId, ...ids]);
  await db.runAsync(`UPDATE caisses SET groupe_id = ? WHERE globale = 0 AND id IN (${marques})`, [globaleId, ...ids]);
}

export async function createCaisse(db: Db, input: CaisseInput): Promise<number> {
  const { nom, description, globale, aPart, groupeId: choisi } = await validate(db, input, null);
  // No choice made (the Excel import): under the global caisse when there is exactly one, as before 1.5.0.
  let groupeId = choisi ?? null;
  if (!globale && choisi === undefined) {
    const globales = await db.getAllAsync<{ id: number }>('SELECT id FROM caisses WHERE globale = 1 LIMIT 2', []);
    groupeId = globales.length === 1 ? globales[0].id : null;
  }
  const inserer = async () => {
    const { lastInsertRowId } = await db.runAsync(
      'INSERT INTO caisses (nom, description, globale, a_part, groupe_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [nom, description, globale, aPart, groupeId, nowIso()],
    );
    if (globale && input.membres) {
      await rattacher(db, lastInsertRowId, input.membres);
    }
    return lastInsertRowId;
  };
  if (!(globale && input.membres)) {
    // One statement: atomic on its own, and callers (the Excel import) may already be inside a transaction.
    return inserer();
  }
  // The caisse and its members go in together or not at all.
  let id = 0;
  await db.withTransactionAsync(async () => {
    id = await inserer();
  });
  return id;
}

export async function updateCaisse(db: Db, id: number, input: CaisseInput): Promise<void> {
  const { nom, description, globale, aPart, groupeId } = await validate(db, input, id);
  await db.withTransactionAsync(async () => {
    // `groupeId` left out of the input keeps the caisse where it is.
    await db.runAsync(
      `UPDATE caisses SET nom = ?, description = ?, globale = ?, a_part = ?, groupe_id = ${groupeId === undefined ? 'groupe_id' : '?'} WHERE id = ?`,
      groupeId === undefined ? [nom, description, globale, aPart, id] : [nom, description, globale, aPart, groupeId, id],
    );
    // No longer global: the caisses that fell under it are free again.
    if (!globale) {
      await db.runAsync('UPDATE caisses SET groupe_id = NULL WHERE groupe_id = ?', [id]);
    } else if (input.membres) {
      await rattacher(db, id, input.membres);
    }
  });
}

/**
 * Deletes the caisse, all its entries and its own rubriques. Irreversible:
 * the screen must confirm first, showing `nbOperations`. Returns the photos
 * of the deleted entries, so the caller can remove their files.
 */
export async function deleteCaisse(db: Db, id: number): Promise<string[]> {
  let photos: string[] = [];
  await db.withTransactionAsync(async () => {
    const rows = await db.getAllAsync<{ photoUri: string }>(
      'SELECT photo_uri AS photoUri FROM transactions WHERE caisse_id = ? AND photo_uri IS NOT NULL',
      [id],
    );
    photos = rows.map((row) => row.photoUri);
    // Payments to employees stay in Employés, now without a caisse.
    await db.runAsync('UPDATE versements_employe SET caisse_id = NULL WHERE caisse_id = ?', [id]);
    // Achats linked to it (R31) stay, unlinked: their credit is not the caisse's.
    await db.runAsync('UPDATE approvisionnements SET caisse_id = NULL WHERE caisse_id = ?', [id]);
    await db.runAsync('DELETE FROM transactions WHERE caisse_id = ?', [id]);
    await db.runAsync('DELETE FROM rubriques WHERE caisse_id = ?', [id]);
    // The caisses that fell under it are free again.
    await db.runAsync('UPDATE caisses SET groupe_id = NULL WHERE groupe_id = ?', [id]);
    await db.runAsync('DELETE FROM caisses WHERE id = ?', [id]);
  });
  return photos;
}

const RESUME = (where: string) => `
  SELECT c.id, c.nom, c.description, c.globale, c.a_part AS aPart, c.groupe_id AS groupeId,
         ifnull(SUM(t.entree_millimes), 0) AS totalEntreesMillimes,
         ifnull(SUM(t.depense_millimes), 0) AS totalDepensesMillimes,
         ifnull(SUM(t.entree_millimes - t.depense_millimes), 0) AS soldeMillimes,
         COUNT(t.id) AS nbOperations
    FROM caisses c
    LEFT JOIN transactions t ON t.caisse_id = c.id
   ${where}
   GROUP BY c.id
   ORDER BY c.id`;

export async function listCaisses(db: Db): Promise<CaisseResume[]> {
  return (await db.getAllAsync<CaisseLigne>(RESUME(''), [])).map(enResume);
}

export async function getCaisse(db: Db, id: number): Promise<CaisseResume | null> {
  const ligne = await db.getFirstAsync<CaisseLigne>(RESUME('WHERE c.id = ?'), [id]);
  return ligne ? enResume(ligne) : null;
}
