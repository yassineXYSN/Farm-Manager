import { formatDinars } from '../utils/currency';
import type { SourceAppro } from './approvisionnement';
import {
  deleteOrphanClients,
  deleteOrphanFournisseurs,
  findOrCreateClient,
  findOrCreateFournisseur,
} from './contreparties';
import { DomainError } from './errors';
import type { Db } from './types';
import { assertIsoDate, assertMillimes, nowIso, optionalText, requiredText } from './validate';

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
  /** Where a linked credit comes from: the sale's site, or the purchase's product. */
  origine: string | null;
  /** To open what the credit comes from: the sale's site, the purchase's side. */
  sourceSiteId: number | null;
  sourceAppro: SourceAppro | null;
  nbPaiements: number;
}

export interface Paiement {
  id: number;
  creditId: number;
  date: string;
  montantMillimes: number;
  note: string | null;
}

const CREDIT_COLUMNS = `
  c.id, c.type, c.contrepartie_nom AS contrepartieNom, c.client_id AS clientId, c.fournisseur_id AS fournisseurId,
  c.source_type AS sourceType, c.source_id AS sourceId, c.motif,
  c.montant_total_millimes AS montantTotalMillimes, c.montant_paye_millimes AS montantPayeMillimes,
  c.montant_total_millimes - c.montant_paye_millimes AS resteMillimes,
  c.date_creation AS dateCreation, c.date_echeance AS dateEcheance, c.statut,
  COALESCE(s.nom, a.produit) AS origine, v.site_id AS sourceSiteId, a.source AS sourceAppro,
  (SELECT COUNT(*) FROM paiements_credit p WHERE p.credit_id = c.id) AS nbPaiements`;

const CREDIT_FROM = `
  FROM credits c
  LEFT JOIN ventes v ON c.source_type = 'vente' AND v.id = c.source_id
  LEFT JOIN sites_vente s ON s.id = v.site_id
  LEFT JOIN approvisionnements a ON c.source_type = 'approvisionnement' AND a.id = c.source_id`;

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

// --- Standalone credits (decision R2): tied to no vente / approvisionnement ---

export interface StandaloneCreditInput {
  /** client = "on nous doit", fournisseur = "nous devons". */
  type: CreditType;
  nom: string;
  montantMillimes: number;
  /** What the debt is for: "avance", "raisin"… */
  motif: string;
  date: string;
  dateEcheance?: string | null;
}

async function prepareStandalone(db: Db, input: StandaloneCreditInput) {
  assertIsoDate(input.date);
  if (input.dateEcheance) {
    assertIsoDate(input.dateEcheance, 'dateEcheance');
  }
  assertMillimes(input.montantMillimes, 'montantMillimes');
  const client = input.type === 'client';
  const nom = requiredText(input.nom, client ? 'Indiquez le nom de la personne.' : 'Indiquez le fournisseur.');
  const motif = requiredText(input.motif, 'Indiquez le motif.');
  if (input.montantMillimes === 0) {
    throw new DomainError('Le montant doit être supérieur à zéro.');
  }
  const clientId = client ? await findOrCreateClient(db, nom) : null;
  const fournisseurId = client ? null : await findOrCreateFournisseur(db, nom);
  // The name as first entered ("Karim"), however it was typed this time ("KARIM").
  const stored = await db.getFirstAsync<{ nom: string }>(
    client ? 'SELECT nom FROM clients WHERE id = ?' : 'SELECT nom FROM fournisseurs WHERE id = ?',
    [client ? clientId : fournisseurId],
  );
  return { nom: stored?.nom ?? nom, motif, clientId, fournisseurId };
}

/** What was paid on a standalone credit, null if it is gone; refuses one that belongs to a sale / purchase. */
async function standaloneCreditPaye(db: Db, id: number): Promise<number | null> {
  const row = await db.getFirstAsync<{ sourceType: CreditSource['type'] | null; paye: number }>(
    'SELECT source_type AS sourceType, montant_paye_millimes AS paye FROM credits WHERE id = ?',
    [id],
  );
  if (!row) {
    return null;
  }
  if (row.sourceType === 'vente') {
    throw new DomainError("Ce crédit vient d'une vente : modifiez-le ou supprimez-le depuis la vente.");
  }
  if (row.sourceType === 'approvisionnement') {
    throw new DomainError("Ce crédit vient d'un achat : modifiez-le ou supprimez-le depuis l'achat.");
  }
  return row.paye;
}

async function deleteOrphans(db: Db): Promise<void> {
  await deleteOrphanClients(db);
  await deleteOrphanFournisseurs(db);
}

export async function createStandaloneCredit(db: Db, input: StandaloneCreditInput): Promise<number> {
  let id = 0;
  await db.withTransactionAsync(async () => {
    const p = await prepareStandalone(db, input);
    const { lastInsertRowId } = await db.runAsync(
      `INSERT INTO credits
         (type, contrepartie_nom, client_id, fournisseur_id, motif,
          montant_total_millimes, date_creation, date_echeance, statut, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ouvert', ?)`,
      [
        input.type,
        p.nom,
        p.clientId,
        p.fournisseurId,
        p.motif,
        input.montantMillimes,
        input.date,
        input.dateEcheance ?? null,
        nowIso(),
      ],
    );
    id = lastInsertRowId;
  });
  return id;
}

/** The side may change: the payments follow the credit, and a person left with nothing is removed (R7). */
export async function updateStandaloneCredit(db: Db, id: number, input: StandaloneCreditInput): Promise<void> {
  await db.withTransactionAsync(async () => {
    const paye = await standaloneCreditPaye(db, id);
    if (paye === null) {
      throw new DomainError("Ce crédit n'existe plus : il a été supprimé entre-temps.");
    }
    const p = await prepareStandalone(db, input);
    if (input.montantMillimes < paye) {
      throw new DomainError(`Le montant ne peut pas être inférieur à ce qui a déjà été payé (${formatDinars(paye)}).`);
    }
    await db.runAsync(
      `UPDATE credits
          SET type = ?, contrepartie_nom = ?, client_id = ?, fournisseur_id = ?, motif = ?,
              montant_total_millimes = ?, date_creation = ?, date_echeance = ?, statut = ?
        WHERE id = ?`,
      [
        input.type,
        p.nom,
        p.clientId,
        p.fournisseurId,
        p.motif,
        input.montantMillimes,
        input.date,
        input.dateEcheance ?? null,
        statutCredit(input.montantMillimes, paye),
        id,
      ],
    );
    await deleteOrphans(db);
  });
}

/**
 * Deletes the credit with the payments already made on it (confirmed first,
 * with the payments named, as R6), and a person left with nothing (R7).
 */
export async function deleteStandaloneCredit(db: Db, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    if ((await standaloneCreditPaye(db, id)) === null) {
      return;
    }
    await db.runAsync('DELETE FROM paiements_credit WHERE credit_id = ?', [id]);
    await db.runAsync('DELETE FROM credits WHERE id = ?', [id]);
    await deleteOrphans(db);
  });
}

// --- Payments ---

export interface PaiementInput {
  date: string;
  montantMillimes: number;
  note?: string | null;
}

// Shown on the Crédits screens, which speak of "paiements".
const PAIEMENT_ZERO = 'Le montant du paiement doit être supérieur à zéro.';
const paiementTropGrand = (montant: number, reste: number) =>
  `Ce paiement (${formatDinars(montant)}) dépasse le reste à payer (${formatDinars(reste)}).`;

function assertPaiement(input: PaiementInput): void {
  assertIsoDate(input.date);
  assertMillimes(input.montantMillimes, 'montantMillimes');
  if (input.montantMillimes === 0) {
    throw new DomainError(PAIEMENT_ZERO);
  }
}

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

export async function recordPaiement(db: Db, creditId: number, input: PaiementInput): Promise<number> {
  assertPaiement(input);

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
      throw new DomainError(paiementTropGrand(input.montantMillimes, credit.reste));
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

/** Corrects a payment typed wrong; what is paid and the statut follow in the same transaction. */
export async function updatePaiement(db: Db, paiementId: number, input: PaiementInput): Promise<void> {
  assertPaiement(input);

  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ creditId: number; ancien: number; reste: number }>(
      `SELECT p.credit_id AS creditId, p.montant_millimes AS ancien,
              c.montant_total_millimes - c.montant_paye_millimes AS reste
         FROM paiements_credit p JOIN credits c ON c.id = p.credit_id
        WHERE p.id = ?`,
      [paiementId],
    );
    if (!row) {
      throw new DomainError("Ce paiement n'existe plus : il a été supprimé entre-temps.");
    }
    // What is still owed once this payment is taken back.
    const reste = row.reste + row.ancien;
    if (input.montantMillimes > reste) {
      throw new DomainError(paiementTropGrand(input.montantMillimes, reste));
    }
    await db.runAsync('UPDATE paiements_credit SET date = ?, montant_millimes = ?, note = ? WHERE id = ?', [
      input.date,
      input.montantMillimes,
      optionalText(input.note),
      paiementId,
    ]);
    await recomputeCredit(db, row.creditId);
  });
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

/** Soonest due date first; credits without a due date after those with one; settled ones last. */
export async function listCredits(db: Db, { type, includeSoldes = false }: CreditFilter = {}): Promise<Credit[]> {
  return db.getAllAsync<Credit>(
    `SELECT ${CREDIT_COLUMNS} ${CREDIT_FROM}
      WHERE (? IS NULL OR c.type = ?)
        AND (? OR c.statut != 'solde')
      ORDER BY c.statut = 'solde', c.date_echeance IS NULL, c.date_echeance, c.date_creation, c.id`,
    [type ?? null, type ?? null, includeSoldes],
  );
}

export async function getCredit(db: Db, id: number): Promise<{ credit: Credit; paiements: Paiement[] } | null> {
  const credit = await db.getFirstAsync<Credit>(`SELECT ${CREDIT_COLUMNS} ${CREDIT_FROM} WHERE c.id = ?`, [id]);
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
