import { deleteCreditForSource, syncCreditForSource, type CreditStatut } from './credits';
import { DomainError } from './errors';
import type { Db } from './types';
import { assertIsoDate, assertMillimes, nowIso, optionalText, requiredText } from './validate';

// --- Sites de vente ---

export interface SiteResume {
  id: number;
  nom: string;
  totalVentesMillimes: number;
  nbVentes: number;
  /** Still owed by clients on this site's sales. */
  resteACreditMillimes: number;
}

/** What deleting a site would take with it, for the confirmation. */
export interface SiteInfo {
  id: number;
  nom: string;
  nbVentes: number;
  nbCredits: number;
  nbRemboursements: number;
}

// The credits of a site's ventes, as a subquery on a site id parameter.
const SITE_CREDITS = `
  SELECT c.id FROM credits c JOIN ventes v ON v.id = c.source_id
   WHERE c.source_type = 'vente' AND v.site_id = ?`;

async function siteName(db: Db, nom: string, exceptId: number | null) {
  const trimmed = requiredText(nom, 'Donnez un nom au site.');
  const clash = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM sites_vente WHERE nom = ? COLLATE NOCASE AND id IS NOT ?',
    [trimmed, exceptId],
  );
  if (clash) {
    throw new DomainError(`Un site « ${trimmed} » existe déjà.`);
  }
  return trimmed;
}

export async function createSite(db: Db, nom: string): Promise<number> {
  const { lastInsertRowId } = await db.runAsync('INSERT INTO sites_vente (nom, created_at) VALUES (?, ?)', [
    await siteName(db, nom, null),
    nowIso(),
  ]);
  return lastInsertRowId;
}

export async function renameSite(db: Db, id: number, nom: string): Promise<void> {
  await db.runAsync('UPDATE sites_vente SET nom = ? WHERE id = ?', [await siteName(db, nom, id), id]);
}

/**
 * Deletes the site with its ventes, their credits and the repayments already
 * received (decision R3). Irreversible: the screen confirms first with the
 * counts from `getSite`.
 */
export async function deleteSite(db: Db, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM paiements_credit WHERE credit_id IN (${SITE_CREDITS})`, [id]);
    await db.runAsync(`DELETE FROM credits WHERE id IN (${SITE_CREDITS})`, [id]);
    await db.runAsync('DELETE FROM ventes WHERE site_id = ?', [id]);
    await db.runAsync('DELETE FROM sites_vente WHERE id = ?', [id]);
    await deleteOrphanClients(db);
  });
}

export async function listSites(db: Db): Promise<SiteResume[]> {
  return db.getAllAsync<SiteResume>(
    `SELECT s.id, s.nom,
            (SELECT ifnull(SUM(montant_millimes), 0) FROM ventes WHERE site_id = s.id) AS totalVentesMillimes,
            (SELECT COUNT(*) FROM ventes WHERE site_id = s.id) AS nbVentes,
            (SELECT ifnull(SUM(c.montant_total_millimes - c.montant_paye_millimes), 0)
               FROM credits c JOIN ventes v ON v.id = c.source_id
              WHERE c.source_type = 'vente' AND v.site_id = s.id) AS resteACreditMillimes
       FROM sites_vente s
      ORDER BY s.id`,
    [],
  );
}

export async function getSite(db: Db, id: number): Promise<SiteInfo | null> {
  return db.getFirstAsync<SiteInfo>(
    `SELECT s.id, s.nom,
            (SELECT COUNT(*) FROM ventes WHERE site_id = s.id) AS nbVentes,
            (SELECT COUNT(*) FROM (${SITE_CREDITS})) AS nbCredits,
            (SELECT COUNT(*) FROM paiements_credit WHERE credit_id IN (${SITE_CREDITS})) AS nbRemboursements
       FROM sites_vente s
      WHERE s.id = ?`,
    [id, id, id],
  );
}

// --- Clients ---

export interface Client {
  id: number;
  nom: string;
  telephone: string | null;
}

/**
 * Clients exist only through the sales and credits that name them (decision
 * R7): one nothing refers to any more — its last sale deleted, a typo
 * corrected — is removed, so it stops being suggested. Runs inside the
 * caller's transaction.
 */
async function deleteOrphanClients(db: Db): Promise<void> {
  await db.runAsync(
    `DELETE FROM clients
      WHERE NOT EXISTS (SELECT 1 FROM ventes WHERE client_id = clients.id)
        AND NOT EXISTS (SELECT 1 FROM credits WHERE client_id = clients.id)`,
    [],
  );
}

/** The client with this name (any case), created if new. */
export async function findOrCreateClient(db: Db, nom: string): Promise<number> {
  const trimmed = requiredText(nom, 'Indiquez le nom du client.');
  const existing = await db.getFirstAsync<{ id: number }>('SELECT id FROM clients WHERE nom = ? COLLATE NOCASE', [
    trimmed,
  ]);
  if (existing) {
    return existing.id;
  }
  const { lastInsertRowId } = await db.runAsync('INSERT INTO clients (nom, created_at) VALUES (?, ?)', [
    trimmed,
    nowIso(),
  ]);
  return lastInsertRowId;
}

export async function listClients(db: Db): Promise<Client[]> {
  return db.getAllAsync<Client>('SELECT id, nom, telephone FROM clients ORDER BY nom COLLATE NOCASE', []);
}

// --- Ventes ---

export interface VenteInput {
  date: string;
  /** Full value of what was sold. */
  montantMillimes: number;
  /** Part not paid on the day; 0 or absent = paid in full. */
  montantCreditMillimes?: number;
  /** Required when part of the sale is on credit. */
  clientNom?: string | null;
  dateEcheance?: string | null;
  note?: string | null;
}

/** A sale and the state of its credit, if any. */
export interface Vente {
  id: number;
  siteId: number;
  date: string;
  montantMillimes: number;
  montantCreditMillimes: number;
  clientId: number | null;
  clientNom: string | null;
  note: string | null;
  creditId: number | null;
  creditStatut: CreditStatut | null;
  creditResteMillimes: number | null;
  creditPayeMillimes: number | null;
  creditDateEcheance: string | null;
  /** Repayments already received on its credit (0 without credit). */
  nbRemboursements: number;
}

export interface VenteLigne extends Vente {
  /** Running Total ventes of the site, like the Excel "Total en dinars" column. */
  totalVentesCumuleMillimes: number;
}

const VENTE_COLUMNS = `
  v.id, v.site_id AS siteId, v.date, v.montant_millimes AS montantMillimes,
  v.montant_credit_millimes AS montantCreditMillimes, v.client_id AS clientId, cl.nom AS clientNom, v.note,
  c.id AS creditId, c.statut AS creditStatut,
  c.montant_total_millimes - c.montant_paye_millimes AS creditResteMillimes,
  c.montant_paye_millimes AS creditPayeMillimes, c.date_echeance AS creditDateEcheance,
  (SELECT COUNT(*) FROM paiements_credit p WHERE p.credit_id = c.id) AS nbRemboursements`;

const VENTE_FROM = `
  FROM ventes v
  LEFT JOIN clients cl ON cl.id = v.client_id
  LEFT JOIN credits c ON c.source_type = 'vente' AND c.source_id = v.id`;

export interface SiteTotals {
  /** Value sold — shown first on the site screen. */
  totalVentesMillimes: number;
  /** Cash actually collected: paid on the day + repayments since. */
  totalEncaisseMillimes: number;
  /** Still owed by clients. Total ventes = Total encaissé + reste à crédit. */
  resteACreditMillimes: number;
}

async function prepare(db: Db, input: VenteInput) {
  const montant = input.montantMillimes;
  const credit = input.montantCreditMillimes ?? 0;
  assertIsoDate(input.date);
  assertMillimes(montant, 'montantMillimes');
  assertMillimes(credit, 'montantCreditMillimes');
  if (input.dateEcheance) {
    assertIsoDate(input.dateEcheance, 'dateEcheance');
  }
  if (montant === 0) {
    throw new DomainError('Le montant de la vente doit être supérieur à zéro.');
  }
  if (credit > montant) {
    throw new DomainError('Le montant à crédit ne peut pas dépasser le montant de la vente.');
  }
  const clientNom = optionalText(input.clientNom);
  if (credit > 0 && !clientNom) {
    throw new DomainError('Indiquez le nom du client qui achète à crédit.');
  }
  const clientId = clientNom ? await findOrCreateClient(db, clientNom) : null;
  return { montant, credit, clientId, clientNom, note: optionalText(input.note) };
}

async function syncCredit(db: Db, venteId: number, input: VenteInput, v: Awaited<ReturnType<typeof prepare>>) {
  await syncCreditForSource(
    db,
    { type: 'vente', id: venteId },
    {
      montantMillimes: v.credit,
      contrepartieNom: v.clientNom ?? '',
      clientId: v.clientId,
      fournisseurId: null,
      dateCreation: input.date,
      dateEcheance: input.dateEcheance ?? null,
    },
  );
}

export async function createVente(db: Db, siteId: number, input: VenteInput): Promise<number> {
  let id = 0;
  await db.withTransactionAsync(async () => {
    const v = await prepare(db, input);
    const { lastInsertRowId } = await db.runAsync(
      `INSERT INTO ventes (site_id, date, montant_millimes, montant_credit_millimes, client_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [siteId, input.date, v.montant, v.credit, v.clientId, v.note, nowIso()],
    );
    id = lastInsertRowId;
    await syncCredit(db, id, input, v);
  });
  return id;
}

export async function updateVente(db: Db, id: number, input: VenteInput): Promise<void> {
  await db.withTransactionAsync(async () => {
    if (!(await db.getFirstAsync('SELECT id FROM ventes WHERE id = ?', [id]))) {
      throw new DomainError("Cette vente n'existe plus : elle a été supprimée entre-temps.");
    }
    const v = await prepare(db, input);
    // Credit first: if repayments forbid the change, nothing is written.
    await syncCredit(db, id, input, v);
    await db.runAsync(
      `UPDATE ventes SET date = ?, montant_millimes = ?, montant_credit_millimes = ?, client_id = ?, note = ?
        WHERE id = ?`,
      [input.date, v.montant, v.credit, v.clientId, v.note, id],
    );
    await deleteOrphanClients(db);
  });
}

/** Deletes the sale with its credit and any repayments already received (decision R6). */
export async function deleteVente(db: Db, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await deleteCreditForSource(db, { type: 'vente', id });
    await db.runAsync('DELETE FROM ventes WHERE id = ?', [id]);
    await deleteOrphanClients(db);
  });
}

export async function getVente(db: Db, id: number): Promise<Vente | null> {
  return db.getFirstAsync<Vente>(`SELECT ${VENTE_COLUMNS} ${VENTE_FROM} WHERE v.id = ?`, [id]);
}

export async function listVentes(db: Db, siteId: number): Promise<VenteLigne[]> {
  return db.getAllAsync<VenteLigne>(
    `SELECT ${VENTE_COLUMNS},
            SUM(v.montant_millimes) OVER (ORDER BY v.date, v.id ROWS UNBOUNDED PRECEDING) AS totalVentesCumuleMillimes
       ${VENTE_FROM}
      WHERE v.site_id = ?
      ORDER BY v.date, v.id`,
    [siteId],
  );
}

export async function getSiteTotals(db: Db, siteId: number): Promise<SiteTotals> {
  const row = await db.getFirstAsync<{ ventes: number; comptant: number; remboursements: number; reste: number }>(
    `SELECT
       (SELECT ifnull(SUM(montant_millimes), 0) FROM ventes WHERE site_id = ?) AS ventes,
       (SELECT ifnull(SUM(montant_millimes - montant_credit_millimes), 0) FROM ventes WHERE site_id = ?) AS comptant,
       (SELECT ifnull(SUM(p.montant_millimes), 0)
          FROM paiements_credit p
          JOIN credits c ON c.id = p.credit_id AND c.source_type = 'vente'
          JOIN ventes v ON v.id = c.source_id
         WHERE v.site_id = ?) AS remboursements,
       (SELECT ifnull(SUM(c.montant_total_millimes - c.montant_paye_millimes), 0)
          FROM credits c
          JOIN ventes v ON v.id = c.source_id
         WHERE c.source_type = 'vente' AND v.site_id = ?) AS reste`,
    [siteId, siteId, siteId, siteId],
  );
  return {
    totalVentesMillimes: row?.ventes ?? 0,
    totalEncaisseMillimes: (row?.comptant ?? 0) + (row?.remboursements ?? 0),
    resteACreditMillimes: row?.reste ?? 0,
  };
}
