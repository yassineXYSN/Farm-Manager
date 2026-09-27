import { formatDinars } from '../utils/currency';
import { DomainError } from './errors';
import type { Db } from './types';
import { assertIsoDate, assertMillimes, nowIso, optionalText } from './validate';

export type CreditType = 'client' | 'fournisseur';
export type CreditStatut = 'ouvert' | 'partiel' | 'solde';
export type CreditSource = { type: 'vente' | 'approvisionnement'; id: number };

export interface Credit {
  id: number;
  type: CreditType;
  contrepartieNom: string;
  clientId: number | null;
  fournisseurId: number | null;
  /** Both null for a standalone credit, tied to no vente / approvisionnement (decision R2). */
  sourceType: CreditSource['type'] | null;
  sourceId: number | null;
  /** What a standalone credit is for; null for a linked one. */
  motif: string | null;
  montantTotalMillimes: number;
  montantPayeMillimes: number;
  resteMillimes: number;
  dateCreation: string;
  dateEcheance: string | null;
  statut: CreditStatut;
}

export interface Paiement {
  id: number;
  creditId: number;
  date: string;
  montantMillimes: number;
  note: string | null;
}

const CREDIT_COLUMNS = `
  id, type, contrepartie_nom AS contrepartieNom, client_id AS clientId, fournisseur_id AS fournisseurId,
  source_type AS sourceType, source_id AS sourceId, motif,
  montant_total_millimes AS montantTotalMillimes, montant_paye_millimes AS montantPayeMillimes,
  montant_total_millimes - montant_paye_millimes AS resteMillimes,
  date_creation AS dateCreation, date_echeance AS dateEcheance, statut`;

export function statutCredit(totalMillimes: number, payeMillimes: number): CreditStatut {
  if (payeMillimes === 0) return 'ouvert';
  return payeMillimes >= totalMillimes ? 'solde' : 'partiel';
}

// --- Used by ventes / approvisionnement, inside their own transaction ---

export interface CreditSpec {
  /** Unpaid part of the vente / approvisionnement; 0 = no credit. */
  montantMillimes: number;
  contrepartieNom: string;
  clientId: number | null;
  fournisseurId: number | null;
  dateCreation: string;
  dateEcheance: string | null;
}

async function findForSource(db: Db, source: CreditSource) {
  return db.getFirstAsync<{ id: number; paye: number }>(
    'SELECT id, montant_paye_millimes AS paye FROM credits WHERE source_type = ? AND source_id = ?',
    [source.type, source.id],
  );
}

/** Creates, updates or removes the credit linked to a vente / approvisionnement. */
export async function syncCreditForSource(db: Db, source: CreditSource, spec: CreditSpec): Promise<void> {
  const existing = await findForSource(db, source);

  if (spec.montantMillimes === 0) {
    if (existing) {
      await removeCreditForSource(db, source);
    }
    return;
  }

  if (existing) {
    if (spec.montantMillimes < existing.paye) {
      throw new DomainError(
        `Le montant à crédit ne peut pas être inférieur à ce qui a déjà été remboursé (${formatDinars(existing.paye)}).`,
      );
    }
    await db.runAsync(
      `UPDATE credits
          SET contrepartie_nom = ?, client_id = ?, fournisseur_id = ?, montant_total_millimes = ?,
              date_creation = ?, date_echeance = ?, statut = ?
        WHERE id = ?`,
      [
        spec.contrepartieNom,
        spec.clientId,
        spec.fournisseurId,
        spec.montantMillimes,
        spec.dateCreation,
        spec.dateEcheance,
        statutCredit(spec.montantMillimes, existing.paye),
        existing.id,
      ],
    );
    return;
  }

  await db.runAsync(
    `INSERT INTO credits
       (type, contrepartie_nom, client_id, fournisseur_id, source_type, source_id,
        montant_total_millimes, date_creation, date_echeance, statut, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ouvert', ?)`,
    [
      source.type === 'vente' ? 'client' : 'fournisseur',
      spec.contrepartieNom,
      spec.clientId,
      spec.fournisseurId,
      source.type,
      source.id,
      spec.montantMillimes,
      spec.dateCreation,
      spec.dateEcheance,
      nowIso(),
    ],
  );
}

/** Removes the credit linked to a vente / approvisionnement; refused once repayments exist (an edit never drops them). */
export async function removeCreditForSource(db: Db, source: CreditSource): Promise<void> {
  const existing = await findForSource(db, source);
  if (!existing) {
    return;
  }
  if (existing.paye > 0) {
    // An edit never drops repayments already received; only deleting the entry
    // itself does, after a confirmation that names them (R6).
    throw new DomainError(
      `Des remboursements ont déjà été reçus sur ce crédit (${formatDinars(existing.paye)}) : il ne peut plus être retiré.`,
    );
  }
  await db.runAsync('DELETE FROM credits WHERE id = ?', [existing.id]);
}

/**
 * Deletes the credit of a vente / approvisionnement that is itself being
 * deleted, repayments included (decision R6: the delete was confirmed with
 * the repayments named). Runs inside the caller's transaction.
 */
export async function deleteCreditForSource(db: Db, source: CreditSource): Promise<void> {
  const existing = await findForSource(db, source);
  if (!existing) {
    return;
  }
  await db.runAsync('DELETE FROM paiements_credit WHERE credit_id = ?', [existing.id]);
  await db.runAsync('DELETE FROM credits WHERE id = ?', [existing.id]);
}

// --- Repayments ---

/** Re-derives montant_paye and statut from the repayments: they can never drift. */
async function recomputeCredit(db: Db, creditId: number): Promise<void> {
  const row = await db.getFirstAsync<{ total: number; paye: number }>(
    `SELECT c.montant_total_millimes AS total,
            (SELECT ifnull(SUM(montant_millimes), 0) FROM paiements_credit WHERE credit_id = c.id) AS paye
       FROM credits c WHERE c.id = ?`,
    [creditId],
  );
  if (!row) {
    throw new Error(`credit ${creditId} not found`);
  }
  await db.runAsync('UPDATE credits SET montant_paye_millimes = ?, statut = ? WHERE id = ?', [
    row.paye,
    statutCredit(row.total, row.paye),
    creditId,
  ]);
}

export async function recordPaiement(
  db: Db,
  creditId: number,
  input: { date: string; montantMillimes: number; note?: string | null },
): Promise<number> {
  assertIsoDate(input.date);
  assertMillimes(input.montantMillimes, 'montantMillimes');
  if (input.montantMillimes === 0) {
    throw new DomainError('Le montant du remboursement doit être supérieur à zéro.');
  }

  let paiementId = 0;
  await db.withTransactionAsync(async () => {
    const credit = await db.getFirstAsync<{ reste: number }>(
      'SELECT montant_total_millimes - montant_paye_millimes AS reste FROM credits WHERE id = ?',
      [creditId],
    );
    if (!credit) {
      throw new Error(`credit ${creditId} not found`);
    }
    if (input.montantMillimes > credit.reste) {
      throw new DomainError(
        `Ce remboursement (${formatDinars(input.montantMillimes)}) dépasse le reste à payer (${formatDinars(credit.reste)}).`,
      );
    }
    const { lastInsertRowId } = await db.runAsync(
      'INSERT INTO paiements_credit (credit_id, date, montant_millimes, note, created_at) VALUES (?, ?, ?, ?, ?)',
      [creditId, input.date, input.montantMillimes, optionalText(input.note), nowIso()],
    );
    paiementId = lastInsertRowId;
    await recomputeCredit(db, creditId);
  });
  return paiementId;
}

export async function deletePaiement(db: Db, paiementId: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    const paiement = await db.getFirstAsync<{ creditId: number }>(
      'SELECT credit_id AS creditId FROM paiements_credit WHERE id = ?',
      [paiementId],
    );
    if (!paiement) {
      return;
    }
    await db.runAsync('DELETE FROM paiements_credit WHERE id = ?', [paiementId]);
    await recomputeCredit(db, paiement.creditId);
  });
}

// --- Reading ---

export interface CreditFilter {
  type?: CreditType;
  /** Settled credits are hidden unless asked for. */
  includeSoldes?: boolean;
}

/** Soonest due date first; credits without a due date after those with one. */
export async function listCredits(db: Db, { type, includeSoldes = false }: CreditFilter = {}): Promise<Credit[]> {
  return db.getAllAsync<Credit>(
    `SELECT ${CREDIT_COLUMNS}
       FROM credits
      WHERE (? IS NULL OR type = ?)
        AND (? OR statut != 'solde')
      ORDER BY date_echeance IS NULL, date_echeance, date_creation, id`,
    [type ?? null, type ?? null, includeSoldes],
  );
}

export async function getCredit(db: Db, id: number): Promise<{ credit: Credit; paiements: Paiement[] } | null> {
  const credit = await db.getFirstAsync<Credit>(`SELECT ${CREDIT_COLUMNS} FROM credits WHERE id = ?`, [id]);
  if (!credit) {
    return null;
  }
  const paiements = await db.getAllAsync<Paiement>(
    `SELECT id, credit_id AS creditId, date, montant_millimes AS montantMillimes, note
       FROM paiements_credit WHERE credit_id = ? ORDER BY date, id`,
    [id],
  );
  return { credit, paiements };
}
