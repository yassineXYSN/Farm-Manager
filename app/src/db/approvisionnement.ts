import { deleteOrphanFournisseurs, findOrCreateFournisseur } from './contreparties';
import { deleteCreditForSource, syncCreditForSource, type CreditStatut } from './credits';
import { DomainError } from './errors';
import { rubriquePourAchat } from './rubriques';
import type { Db } from './types';
import { assertIsoDate, assertMillimes, nowIso, optionalText, requiredText } from './validate';

export { findOrCreateFournisseur, listFournisseurs, type Fournisseur } from './contreparties';

/** 'interne' = "de notre société", 'externe' = "hors société" (see ARCHITECTURE.md → Open questions). */
export type SourceAppro = 'interne' | 'externe';

// --- Approvisionnements ---

export interface ApprovisionnementInput {
  source: SourceAppro;
  date: string;
  produit: string;
  quantite?: number | null;
  unite?: string | null;
  valeurMillimes: number;
  numBonLivraison?: string | null;
  /** Required when part of the purchase is on credit. */
  fournisseurNom?: string | null;
  /** Part not paid on delivery: 0 = comptant, = valeur = entirely à crédit. */
  montantCreditMillimes?: number;
  dateEcheance?: string | null;
  photoUri?: string | null;
  ocrRawText?: string | null;
  note?: string | null;
  /**
   * De notre société only: the caisse it was paid from. Its full value is
   * then a dépense in that caisse, kept in step with the purchase (ignored
   * hors société).
   */
  caisseId?: number | null;
  /** That dépense's rubrique; absent or null = the one the product names, else "Approvisionnement". */
  rubriqueId?: number | null;
}

export interface ApprovisionnementLigne {
  id: number;
  source: SourceAppro;
  date: string;
  produit: string;
  quantite: number | null;
  unite: string | null;
  valeurMillimes: number;
  numBonLivraison: string | null;
  fournisseurId: number | null;
  fournisseurNom: string | null;
  montantCreditMillimes: number;
  creditId: number | null;
  creditStatut: CreditStatut | null;
  creditResteMillimes: number | null;
  creditPayeMillimes: number | null;
  creditDateEcheance: string | null;
  /** Repayments already made on its credit (0 without credit). */
  nbRemboursements: number;
  photoUri: string | null;
  ocrRawText: string | null;
  note: string | null;
  caisseId: number | null;
  caisseNom: string | null;
  /** Its dépense in that caisse. */
  depenseId: number | null;
  depenseRubriqueId: number | null;
}

export interface SourceTotals {
  /** Value bought on this side. */
  totalMillimes: number;
  /** Still owed to suppliers on this side. */
  resteACreditMillimes: number;
  nbAchats: number;
}

const APPRO_COLUMNS = `
  a.id, a.source, a.date, a.produit, a.quantite, a.unite, a.valeur_millimes AS valeurMillimes,
  a.num_bon_livraison AS numBonLivraison, a.fournisseur_id AS fournisseurId, f.nom AS fournisseurNom,
  a.montant_credit_millimes AS montantCreditMillimes,
  c.id AS creditId, c.statut AS creditStatut,
  c.montant_total_millimes - c.montant_paye_millimes AS creditResteMillimes,
  c.montant_paye_millimes AS creditPayeMillimes, c.date_echeance AS creditDateEcheance,
  (SELECT COUNT(*) FROM paiements_credit p WHERE p.credit_id = c.id) AS nbRemboursements,
  a.photo_uri AS photoUri, a.ocr_raw_text AS ocrRawText, a.note,
  a.caisse_id AS caisseId, k.nom AS caisseNom, t.id AS depenseId, t.rubrique_id AS depenseRubriqueId`;

const APPRO_FROM = `
  FROM approvisionnements a
  LEFT JOIN fournisseurs f ON f.id = a.fournisseur_id
  LEFT JOIN credits c ON c.source_type = 'approvisionnement' AND c.source_id = a.id
  LEFT JOIN caisses k ON k.id = a.caisse_id
  LEFT JOIN transactions t ON t.approvisionnement_id = a.id`;

async function prepare(db: Db, input: ApprovisionnementInput) {
  const valeur = input.valeurMillimes;
  const credit = input.montantCreditMillimes ?? 0;
  assertIsoDate(input.date);
  assertMillimes(valeur, 'valeurMillimes');
  assertMillimes(credit, 'montantCreditMillimes');
  if (input.dateEcheance) {
    assertIsoDate(input.dateEcheance, 'dateEcheance');
  }
  const produit = requiredText(input.produit, 'Indiquez ce qui a été acheté.');
  if (valeur === 0) {
    throw new DomainError('La valeur doit être supérieure à zéro.');
  }
  if (credit > valeur) {
    throw new DomainError('Le montant à crédit ne peut pas dépasser la valeur.');
  }
  if (input.quantite != null && !(input.quantite > 0)) {
    throw new DomainError('La quantité doit être supérieure à zéro.');
  }
  const fournisseurNom = optionalText(input.fournisseurNom);
  if (credit > 0 && !fournisseurNom) {
    throw new DomainError('Indiquez le fournisseur qui fait crédit.');
  }
  const fournisseurId = fournisseurNom ? await findOrCreateFournisseur(db, fournisseurNom) : null;
  const caisseId = input.source === 'interne' ? (input.caisseId ?? null) : null;
  if (caisseId !== null && !(await db.getFirstAsync('SELECT id FROM caisses WHERE id = ?', [caisseId]))) {
    throw new DomainError("Cette caisse n'existe plus : choisissez-en une autre.");
  }
  return {
    columns: [
      input.source,
      input.date,
      produit,
      input.quantite ?? null,
      optionalText(input.unite),
      valeur,
      optionalText(input.numBonLivraison),
      fournisseurId,
      credit,
      input.photoUri ?? null,
      input.ocrRawText ?? null,
      optionalText(input.note),
      caisseId,
    ],
    produit,
    credit,
    fournisseurId,
    fournisseurNom,
    caisseId,
  };
}

async function syncCredit(db: Db, id: number, input: ApprovisionnementInput, p: Awaited<ReturnType<typeof prepare>>) {
  await syncCreditForSource(
    db,
    { type: 'approvisionnement', id },
    {
      montantMillimes: p.credit,
      contrepartieNom: p.fournisseurNom ?? '',
      clientId: null,
      fournisseurId: p.fournisseurId,
      dateCreation: input.date,
      dateEcheance: input.dateEcheance ?? null,
    },
  );
}

/**
 * The purchase's dépense in its caisse: written, moved or updated to match
 * it, or removed when it has no caisse. The full value counts, credit
 * included (decided 2026-09-29): the caisse records what was bought, and a
 * later repayment of the credit is not a second dépense.
 */
async function syncDepense(db: Db, id: number, input: ApprovisionnementInput, p: Awaited<ReturnType<typeof prepare>>) {
  const existante = await db.getFirstAsync<{ id: number }>('SELECT id FROM transactions WHERE approvisionnement_id = ?', [id]);
  if (p.caisseId === null) {
    if (existante) {
      await db.runAsync('DELETE FROM transactions WHERE id = ?', [existante.id]);
    }
    return;
  }
  const rubriqueId = input.rubriqueId ?? (await rubriquePourAchat(db, p.caisseId, p.produit));
  const colonnes = [p.caisseId, input.date, p.produit, rubriqueId, input.valeurMillimes];
  if (existante) {
    await db.runAsync(
      `UPDATE transactions
          SET caisse_id = ?, date = ?, designation = ?, rubrique_id = ?, depense_millimes = ?, entree_millimes = 0
        WHERE id = ?`,
      [...colonnes, existante.id],
    );
  } else {
    await db.runAsync(
      `INSERT INTO transactions (caisse_id, date, designation, rubrique_id, depense_millimes, approvisionnement_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [...colonnes, id, nowIso()],
    );
  }
}

export async function createApprovisionnement(db: Db, input: ApprovisionnementInput): Promise<number> {
  let id = 0;
  await db.withTransactionAsync(async () => {
    const p = await prepare(db, input);
    const { lastInsertRowId } = await db.runAsync(
      `INSERT INTO approvisionnements
         (source, date, produit, quantite, unite, valeur_millimes, num_bon_livraison, fournisseur_id,
          montant_credit_millimes, photo_uri, ocr_raw_text, note, caisse_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...p.columns, nowIso()],
    );
    id = lastInsertRowId;
    await syncCredit(db, id, input, p);
    await syncDepense(db, id, input, p);
  });
  return id;
}

export async function updateApprovisionnement(db: Db, id: number, input: ApprovisionnementInput): Promise<void> {
  await db.withTransactionAsync(async () => {
    if (!(await db.getFirstAsync('SELECT id FROM approvisionnements WHERE id = ?', [id]))) {
      throw new DomainError("Cet approvisionnement n'existe plus : il a été supprimé entre-temps.");
    }
    const p = await prepare(db, input);
    // Credit first: if repayments forbid the change, nothing is written.
    await syncCredit(db, id, input, p);
    await db.runAsync(
      `UPDATE approvisionnements
          SET source = ?, date = ?, produit = ?, quantite = ?, unite = ?, valeur_millimes = ?,
              num_bon_livraison = ?, fournisseur_id = ?, montant_credit_millimes = ?, photo_uri = ?,
              ocr_raw_text = ?, note = ?, caisse_id = ?
        WHERE id = ?`,
      [...p.columns, id],
    );
    await syncDepense(db, id, input, p);
    await deleteOrphanFournisseurs(db);
  });
}

/**
 * Deletes the purchase with its credit and any repayments already made
 * (decision R6). Returns its photo, so the caller can remove the file.
 */
export async function deleteApprovisionnement(db: Db, id: number): Promise<string | null> {
  let photoUri: string | null = null;
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ photoUri: string | null }>(
      'SELECT photo_uri AS photoUri FROM approvisionnements WHERE id = ?',
      [id],
    );
    photoUri = row?.photoUri ?? null;
    await deleteCreditForSource(db, { type: 'approvisionnement', id });
    await db.runAsync('DELETE FROM transactions WHERE approvisionnement_id = ?', [id]);
    await db.runAsync('DELETE FROM approvisionnements WHERE id = ?', [id]);
    await deleteOrphanFournisseurs(db);
  });
  return photoUri;
}

export async function listApprovisionnements(db: Db, source: SourceAppro): Promise<ApprovisionnementLigne[]> {
  return db.getAllAsync<ApprovisionnementLigne>(
    `SELECT ${APPRO_COLUMNS} ${APPRO_FROM} WHERE a.source = ? ORDER BY a.date, a.id`,
    [source],
  );
}

export async function getApprovisionnement(db: Db, id: number): Promise<ApprovisionnementLigne | null> {
  return db.getFirstAsync<ApprovisionnementLigne>(`SELECT ${APPRO_COLUMNS} ${APPRO_FROM} WHERE a.id = ?`, [id]);
}

export async function getSourceTotals(db: Db, source: SourceAppro): Promise<SourceTotals> {
  const row = await db.getFirstAsync<SourceTotals>(
    `SELECT ifnull(SUM(a.valeur_millimes), 0) AS totalMillimes,
            ifnull(SUM(c.montant_total_millimes - c.montant_paye_millimes), 0) AS resteACreditMillimes,
            COUNT(a.id) AS nbAchats
       FROM approvisionnements a
       LEFT JOIN credits c ON c.source_type = 'approvisionnement' AND c.source_id = a.id
      WHERE a.source = ?`,
    [source],
  );
  return row ?? { totalMillimes: 0, resteACreditMillimes: 0, nbAchats: 0 };
}

/** Products already bought, each once, the most recently bought first — for suggestions. */
export async function listProduits(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ produit: string }>(
    `SELECT produit FROM approvisionnements a
      WHERE id = (SELECT MAX(id) FROM approvisionnements b WHERE b.produit = a.produit COLLATE NOCASE)
      ORDER BY id DESC`,
    [],
  );
  return rows.map((row) => row.produit);
}
