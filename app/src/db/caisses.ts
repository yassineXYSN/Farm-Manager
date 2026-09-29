import { DomainError } from './errors';
import type { Db } from './types';
import { nowIso, optionalText, requiredText } from './validate';

export interface CaisseInput {
  nom: string;
  description?: string | null;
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
  return { nom, description: optionalText(input.description) };
}

export async function createCaisse(db: Db, input: CaisseInput): Promise<number> {
  const { nom, description } = await validate(db, input, null);
  const { lastInsertRowId } = await db.runAsync(
    'INSERT INTO caisses (nom, description, created_at) VALUES (?, ?, ?)',
    [nom, description, nowIso()],
  );
  return lastInsertRowId;
}

export async function updateCaisse(db: Db, id: number, input: CaisseInput): Promise<void> {
  const { nom, description } = await validate(db, input, id);
  await db.runAsync('UPDATE caisses SET nom = ?, description = ? WHERE id = ?', [nom, description, id]);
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
    // Purchases paid from it stay in Approvisionnement, now without a caisse.
    await db.runAsync('UPDATE approvisionnements SET caisse_id = NULL WHERE caisse_id = ?', [id]);
    await db.runAsync('DELETE FROM transactions WHERE caisse_id = ?', [id]);
    await db.runAsync('DELETE FROM rubriques WHERE caisse_id = ?', [id]);
    await db.runAsync('DELETE FROM caisses WHERE id = ?', [id]);
  });
  return photos;
}

const RESUME = (where: string) => `
  SELECT c.id, c.nom, c.description,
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
  return db.getAllAsync<CaisseResume>(RESUME(''), []);
}

export async function getCaisse(db: Db, id: number): Promise<CaisseResume | null> {
  return db.getFirstAsync<CaisseResume>(RESUME('WHERE c.id = ?'), [id]);
}
