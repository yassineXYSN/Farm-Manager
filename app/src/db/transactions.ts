import { DomainError } from './errors';
import type { Db, SqlValue } from './types';
import { assertIsoDate, assertMillimes, nowIso, optionalText } from './validate';

export interface TransactionInput {
  date: string;
  designation: string;
  rubriqueId?: number | null;
  entreeMillimes?: number;
  depenseMillimes?: number;
  /** Who put the money in (association, Amine, Abouda…), for entrées. */
  apporteur?: string | null;
  note?: string | null;
  photoUri?: string | null;
}

export interface TransactionAvecSolde {
  id: number;
  caisseId: number;
  date: string;
  designation: string;
  rubriqueId: number | null;
  rubriqueNom: string | null;
  entreeMillimes: number;
  depenseMillimes: number;
  apporteur: string | null;
  note: string | null;
  photoUri: string | null;
  /** Running balance of the caisse after this entry. */
  soldeMillimes: number;
}

export interface TransactionFilter {
  rubriqueId?: number;
  from?: string;
  to?: string;
}

function toColumns(input: TransactionInput): SqlValue[] {
  const entree = input.entreeMillimes ?? 0;
  const depense = input.depenseMillimes ?? 0;
  assertIsoDate(input.date);
  assertMillimes(entree, 'entreeMillimes');
  assertMillimes(depense, 'depenseMillimes');
  if (entree > 0 && depense > 0) {
    throw new DomainError('Une opération est soit une entrée, soit une dépense, pas les deux.');
  }
  return [
    input.date,
    input.designation.trim(),
    input.rubriqueId ?? null,
    entree,
    depense,
    optionalText(input.apporteur),
    optionalText(input.note),
    input.photoUri ?? null,
  ];
}

export async function createTransaction(db: Db, caisseId: number, input: TransactionInput): Promise<number> {
  const { lastInsertRowId } = await db.runAsync(
    `INSERT INTO transactions
       (date, designation, rubrique_id, entree_millimes, depense_millimes, apporteur, note, photo_uri, caisse_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [...toColumns(input), caisseId, nowIso()],
  );
  return lastInsertRowId;
}

export async function updateTransaction(db: Db, id: number, input: TransactionInput): Promise<void> {
  await db.runAsync(
    `UPDATE transactions
        SET date = ?, designation = ?, rubrique_id = ?, entree_millimes = ?, depense_millimes = ?,
            apporteur = ?, note = ?, photo_uri = ?
      WHERE id = ?`,
    [...toColumns(input), id],
  );
}

export async function deleteTransaction(db: Db, id: number): Promise<void> {
  await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
}

/**
 * Entries of a caisse in (date, id) order with the running solde. The solde
 * is computed over the whole caisse before filtering, so a filtered row still
 * shows the real balance at that point, as in the Excel sheet.
 */
export async function listTransactions(
  db: Db,
  caisseId: number,
  { rubriqueId, from, to }: TransactionFilter = {},
): Promise<TransactionAvecSolde[]> {
  return db.getAllAsync<TransactionAvecSolde>(
    `SELECT * FROM (
       SELECT t.id, t.caisse_id AS caisseId, t.date, t.designation,
              t.rubrique_id AS rubriqueId, r.nom AS rubriqueNom,
              t.entree_millimes AS entreeMillimes, t.depense_millimes AS depenseMillimes,
              t.apporteur, t.note, t.photo_uri AS photoUri,
              SUM(t.entree_millimes - t.depense_millimes)
                OVER (ORDER BY t.date, t.id ROWS UNBOUNDED PRECEDING) AS soldeMillimes
         FROM transactions t
         LEFT JOIN rubriques r ON r.id = t.rubrique_id
        WHERE t.caisse_id = ?
     )
     WHERE (? IS NULL OR rubriqueId = ?)
       AND (? IS NULL OR date >= ?)
       AND (? IS NULL OR date <= ?)
     ORDER BY date, id`,
    [caisseId, rubriqueId ?? null, rubriqueId ?? null, from ?? null, from ?? null, to ?? null, to ?? null],
  );
}

/** Names already used as apporteur, to suggest while typing. */
export async function listApporteurs(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ apporteur: string }>(
    `SELECT apporteur FROM transactions
      WHERE apporteur IS NOT NULL
      GROUP BY apporteur COLLATE NOCASE
      ORDER BY apporteur COLLATE NOCASE`,
    [],
  );
  return rows.map((row) => row.apporteur);
}
