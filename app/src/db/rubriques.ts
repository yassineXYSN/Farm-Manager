import { DomainError } from './errors';
import { normalizeLabel, type Sens } from './seed/rubriques';
import type { Db } from './types';
import { nowIso, plural, requiredText } from './validate';

export type { Sens };

export interface Rubrique {
  id: number;
  nom: string;
  sens: Sens;
  /** null = available in every caisse */
  caisseId: number | null;
}

export interface RubriqueFilter {
  /** Also include the rubriques specific to this caisse. */
  caisseId?: number;
  /** Only rubriques usable for this kind of entry (two-way ones always match). */
  sens?: 'entree' | 'depense';
}

export async function listRubriques(db: Db, { caisseId, sens }: RubriqueFilter = {}): Promise<Rubrique[]> {
  const rows = await db.getAllAsync<Rubrique>(
    `SELECT id, nom, sens, caisse_id AS caisseId
       FROM rubriques
      WHERE (caisse_id IS NULL OR caisse_id = ?)
        AND (? IS NULL OR sens = ? OR sens = 'les_deux')`,
    [caisseId ?? null, sens ?? null, sens ?? null],
  );
  // SQLite would sort "Électricité" after "Zakat"; compare without accents instead.
  return rows.sort((a, b) => normalizeLabel(a.nom).localeCompare(normalizeLabel(b.nom)));
}

async function assertNameFree(db: Db, nom: string, caisseId: number | null, exceptId: number | null) {
  // A global rubrique must not clash with any other; a caisse's own one with
  // the globals and that caisse's others.
  const clash = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM rubriques
      WHERE nom = ? COLLATE NOCASE
        AND (? IS NULL OR caisse_id IS NULL OR caisse_id = ?)
        AND id IS NOT ?`,
    [nom, caisseId, caisseId, exceptId],
  );
  if (clash) {
    throw new DomainError(`La rubrique « ${nom} » existe déjà.`);
  }
}

export async function createRubrique(
  db: Db,
  input: { nom: string; sens: Sens; caisseId?: number | null },
): Promise<number> {
  const nom = requiredText(input.nom, 'Donnez un nom à la rubrique.');
  const caisseId = input.caisseId ?? null;
  await assertNameFree(db, nom, caisseId, null);
  const { lastInsertRowId } = await db.runAsync(
    'INSERT INTO rubriques (nom, sens, caisse_id, created_at) VALUES (?, ?, ?, ?)',
    [nom, input.sens, caisseId, nowIso()],
  );
  return lastInsertRowId;
}

export async function renameRubrique(db: Db, id: number, nouveauNom: string): Promise<void> {
  const nom = requiredText(nouveauNom, 'Donnez un nom à la rubrique.');
  const current = await db.getFirstAsync<{ caisseId: number | null }>(
    'SELECT caisse_id AS caisseId FROM rubriques WHERE id = ?',
    [id],
  );
  if (!current) {
    throw new Error(`rubrique ${id} not found`);
  }
  await assertNameFree(db, nom, current.caisseId, id);
  await db.runAsync('UPDATE rubriques SET nom = ? WHERE id = ?', [nom, id]);
}

/** Only unused rubriques can be deleted; a used one should be renamed instead. */
export async function deleteRubrique(db: Db, id: number): Promise<void> {
  const usage = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM transactions WHERE rubrique_id = ?',
    [id],
  );
  const count = usage?.count ?? 0;
  if (count > 0) {
    throw new DomainError(
      `Cette rubrique est utilisée par ${plural(count, 'opération')}. Renommez-la plutôt que de la supprimer.`,
    );
  }
  await db.runAsync('DELETE FROM rubriques WHERE id = ?', [id]);
}
