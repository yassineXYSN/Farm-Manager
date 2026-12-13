import { assertEntreeAutorisee } from './caisses';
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

export interface Transaction {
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
  /** Always null since R27 (migration 10 cut the link of the dépenses once written for a purchase). */
  approvisionnementId: number | null;
  /** Set when this is the dépense of a payment to an employee: it changes with that payment only. */
  versementId: number | null;
  /** The employee that payment went to. */
  versementEmployeId: number | null;
}

export interface TransactionAvecSolde extends Transaction {
  /** Running balance of the caisse after this entry. */
  soldeMillimes: number;
}

export interface TransactionFilter {
  /** A rubrique id, or null for the entries without a rubrique; absent = all. */
  rubriqueId?: number | null;
  from?: string;
  to?: string;
}

const COLUMNS = `
  t.id, t.caisse_id AS caisseId, t.date, t.designation,
  t.rubrique_id AS rubriqueId, r.nom AS rubriqueNom,
  t.entree_millimes AS entreeMillimes, t.depense_millimes AS depenseMillimes,
  t.apporteur, t.note, t.photo_uri AS photoUri, t.approvisionnement_id AS approvisionnementId,
  t.versement_id AS versementId, (SELECT v.employe_id FROM versements_employe v WHERE v.id = t.versement_id) AS versementEmployeId`;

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

/** The insert alone, without R28's rule: history (the Excel import, the self-test) may put entrées in any caisse. */
export async function insertTransaction(db: Db, caisseId: number, input: TransactionInput): Promise<number> {
  const { lastInsertRowId } = await db.runAsync(
    `INSERT INTO transactions
       (date, designation, rubrique_id, entree_millimes, depense_millimes, apporteur, note, photo_uri, caisse_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [...toColumns(input), caisseId, nowIso()],
  );
  return lastInsertRowId;
}

/** A new entry typed by him: an entrée only goes in the global caisse (R28), a dépense anywhere. */
export async function createTransaction(db: Db, caisseId: number, input: TransactionInput): Promise<number> {
  if ((input.entreeMillimes ?? 0) > 0) {
    await assertEntreeAutorisee(db, caisseId);
  }
  return insertTransaction(db, caisseId, input);
}

const DEPENSE_D_ACHAT =
  "Cette dépense vient d'un approvisionnement : modifiez ou supprimez l'achat dans Approvisionnement.";

const DEPENSE_DE_PAIEMENT =
  "Cette dépense vient d'un paiement à un employé : modifiez ou supprimez le paiement dans Employés.";

/** A purchase's or a payment's dépense is changed through it, never on its own. */
async function assertPasUnAchat(db: Db, id: number) {
  const row = await db.getFirstAsync<{ achat: number | null; paiement: number | null }>(
    'SELECT approvisionnement_id AS achat, versement_id AS paiement FROM transactions WHERE id = ?',
    [id],
  );
  if (row?.achat != null) {
    throw new DomainError(DEPENSE_D_ACHAT);
  }
  if (row?.paiement != null) {
    throw new DomainError(DEPENSE_DE_PAIEMENT);
  }
}

export async function updateTransaction(db: Db, id: number, input: TransactionInput): Promise<void> {
  const columns = toColumns(input);
  await assertPasUnAchat(db, id);
  if ((input.entreeMillimes ?? 0) > 0) {
    // An entrée already there (history, Excel import) stays editable; a dépense cannot become one on a project caisse.
    const avant = await db.getFirstAsync<{ caisseId: number; entree: number }>(
      'SELECT caisse_id AS caisseId, entree_millimes AS entree FROM transactions WHERE id = ?',
      [id],
    );
    if (avant && avant.entree === 0) {
      await assertEntreeAutorisee(db, avant.caisseId);
    }
  }
  const { changes } = await db.runAsync(
    `UPDATE transactions
        SET date = ?, designation = ?, rubrique_id = ?, entree_millimes = ?, depense_millimes = ?,
            apporteur = ?, note = ?, photo_uri = ?
      WHERE id = ?`,
    [...columns, id],
  );
  if (changes === 0) {
    throw new DomainError("Cette opération n'existe plus : elle a été supprimée entre-temps.");
  }
}

/** Returns the photo of the deleted entry, so the caller can remove its file. */
export async function deleteTransaction(db: Db, id: number): Promise<string | null> {
  let photoUri: string | null = null;
  await db.withTransactionAsync(async () => {
    await assertPasUnAchat(db, id);
    const row = await db.getFirstAsync<{ photoUri: string | null }>(
      'SELECT photo_uri AS photoUri FROM transactions WHERE id = ?',
      [id],
    );
    photoUri = row?.photoUri ?? null;
    await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
  });
  return photoUri;
}

export async function getTransaction(db: Db, id: number): Promise<Transaction | null> {
  return db.getFirstAsync<Transaction>(
    `SELECT ${COLUMNS} FROM transactions t LEFT JOIN rubriques r ON r.id = t.rubrique_id WHERE t.id = ?`,
    [id],
  );
}

/**
 * Whether the last entry typed in this caisse (not the latest by date) was an
 * entrée or a dépense, so a new entry can default to the same. Memo lines
 * with no amount are ignored; null when there is nothing to go by.
 */
export async function getLastEntryKind(db: Db, caisseId: number): Promise<'entree' | 'depense' | null> {
  const row = await db.getFirstAsync<{ kind: 'entree' | 'depense' }>(
    `SELECT CASE WHEN entree_millimes > 0 THEN 'entree' ELSE 'depense' END AS kind
       FROM transactions
      WHERE caisse_id = ? AND (entree_millimes > 0 OR depense_millimes > 0)
      ORDER BY id DESC
      LIMIT 1`,
    [caisseId],
  );
  return row?.kind ?? null;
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
  const where: string[] = [];
  const params: SqlValue[] = [caisseId];
  if (rubriqueId === null) {
    where.push('rubriqueId IS NULL');
  } else if (rubriqueId !== undefined) {
    where.push('rubriqueId = ?');
    params.push(rubriqueId);
  }
  if (from) {
    where.push('date >= ?');
    params.push(from);
  }
  if (to) {
    where.push('date <= ?');
    params.push(to);
  }
  return db.getAllAsync<TransactionAvecSolde>(
    `SELECT * FROM (
       SELECT ${COLUMNS},
              SUM(t.entree_millimes - t.depense_millimes)
                OVER (ORDER BY t.date, t.id ROWS UNBOUNDED PRECEDING) AS soldeMillimes
         FROM transactions t
         LEFT JOIN rubriques r ON r.id = t.rubrique_id
        WHERE t.caisse_id = ?
     )
     ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY date, id`,
    params,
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
