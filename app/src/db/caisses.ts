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
 * the screen must confirm first, showing `nbOperations`.
 */
export async function deleteCaisse(db: Db, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM transactions WHERE caisse_id = ?', [id]);
    await db.runAsync('DELETE FROM rubriques WHERE caisse_id = ?', [id]);
    await db.runAsync('DELETE FROM caisses WHERE id = ?', [id]);
  });
}

export async function listCaisses(db: Db): Promise<CaisseResume[]> {
  return db.getAllAsync<CaisseResume>(
    `SELECT c.id, c.nom, c.description,
            ifnull(SUM(t.entree_millimes), 0) AS totalEntreesMillimes,
            ifnull(SUM(t.depense_millimes), 0) AS totalDepensesMillimes,
            ifnull(SUM(t.entree_millimes - t.depense_millimes), 0) AS soldeMillimes,
            COUNT(t.id) AS nbOperations
       FROM caisses c
       LEFT JOIN transactions t ON t.caisse_id = c.id
      GROUP BY c.id
      ORDER BY c.id`,
    [],
  );
}
