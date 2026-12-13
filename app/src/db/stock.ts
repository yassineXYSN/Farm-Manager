import { DomainError } from './errors';
import { normalizeLabel } from './seed/rubriques';
import type { Db } from './types';
import { assertIsoDate, nowIso, optionalText, requiredText } from './validate';

// Stock: products, the sites that hold them and the movements between. The
// stock of a product at a site is never stored: it is the sum of its entrées
// minus its sorties, so an edit or a delete can never leave it stale. It can
// be negative (a sortie recorded before the entrée it came from): the screens
// say so, the repository does not refuse. Quantities are whole thousandths
// (5,2 l = 5200), see migration 7.

export type SensStock = 'entree' | 'sortie';

export interface ProduitInput {
  nom: string;
  unite?: string | null;
}

export interface StockSite {
  siteId: number;
  siteNom: string;
  milli: number;
}

export interface StockProduit {
  id: number;
  nom: string;
  unite: string;
  /** Over every site; can be negative. */
  totalMilli: number;
  /** Sites where the product has at least one movement, by name. */
  parSite: StockSite[];
  nbMouvements: number;
}

export interface SiteStock {
  id: number;
  nom: string;
}

export interface MouvementInput {
  produitId: number;
  siteId: number;
  date: string;
  sens: SensStock;
  quantiteMilli: number;
  note?: string | null;
}

export interface Mouvement {
  id: number;
  produitId: number;
  siteId: number;
  siteNom: string;
  date: string;
  sens: SensStock;
  quantiteMilli: number;
  note: string | null;
}

const parNom = (a: { nom: string }, b: { nom: string }) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' });

// --- Products ---

async function validerProduit(db: Db, input: ProduitInput, exceptId: number | null) {
  const nom = requiredText(input.nom, 'Donnez un nom au produit.');
  const cle = normalizeLabel(nom);
  const existants = await db.getAllAsync<{ id: number; nom: string }>('SELECT id, nom FROM produits', []);
  const clash = existants.find((produit) => produit.id !== exceptId && normalizeLabel(produit.nom) === cle);
  if (clash) {
    throw new DomainError(`Un produit « ${clash.nom} » existe déjà.`);
  }
  return { nom, unite: optionalText(input.unite) ?? '' };
}

export async function createProduit(db: Db, input: ProduitInput): Promise<number> {
  const { nom, unite } = await validerProduit(db, input, null);
  const { lastInsertRowId } = await db.runAsync('INSERT INTO produits (nom, unite, created_at) VALUES (?, ?, ?)', [nom, unite, nowIso()]);
  return lastInsertRowId;
}

export async function updateProduit(db: Db, id: number, input: ProduitInput): Promise<void> {
  const { nom, unite } = await validerProduit(db, input, id);
  await db.runAsync('UPDATE produits SET nom = ?, unite = ? WHERE id = ?', [nom, unite, id]);
}

/** Deletes the product and all its movements. Irreversible: the screen confirms first, showing `nbMouvements`. */
export async function deleteProduit(db: Db, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM mouvements_stock WHERE produit_id = ?', [id]);
    await db.runAsync('DELETE FROM produits WHERE id = ?', [id]);
  });
}

const STOCK = (where: string) => `
  SELECT p.id, p.nom, p.unite, s.id AS siteId, s.nom AS siteNom, COUNT(m.id) AS nb,
         ifnull(SUM(CASE m.sens WHEN 'entree' THEN m.quantite_milli ELSE -m.quantite_milli END), 0) AS milli
    FROM produits p
    LEFT JOIN mouvements_stock m ON m.produit_id = p.id
    LEFT JOIN sites_stock s ON s.id = m.site_id
   ${where}
   GROUP BY p.id, s.id`;

interface LigneStock {
  id: number;
  nom: string;
  unite: string;
  siteId: number | null;
  siteNom: string | null;
  nb: number;
  milli: number;
}

function regrouper(lignes: LigneStock[]): StockProduit[] {
  const produits = new Map<number, StockProduit>();
  for (const ligne of lignes) {
    const produit = produits.get(ligne.id) ?? {
      id: ligne.id,
      nom: ligne.nom,
      unite: ligne.unite,
      totalMilli: 0,
      parSite: [],
      nbMouvements: 0,
    };
    produit.totalMilli += ligne.milli;
    produit.nbMouvements += ligne.nb;
    if (ligne.siteId !== null) {
      produit.parSite.push({ siteId: ligne.siteId, siteNom: ligne.siteNom as string, milli: ligne.milli });
    }
    produits.set(ligne.id, produit);
  }
  return [...produits.values()]
    .map((produit) => ({ ...produit, parSite: produit.parSite.sort((a, b) => a.siteNom.localeCompare(b.siteNom, 'fr')) }))
    .sort(parNom);
}

/** Every product with its stock, in alphabetical order. */
export async function listStock(db: Db): Promise<StockProduit[]> {
  return regrouper(await db.getAllAsync<LigneStock>(STOCK(''), []));
}

export async function getStockProduit(db: Db, id: number): Promise<StockProduit | null> {
  return regrouper(await db.getAllAsync<LigneStock>(STOCK('WHERE p.id = ?'), [id]))[0] ?? null;
}

/** The ids of the products moved most recently, the latest first: what he is likely to move next. */
export async function getProduitsRecents(db: Db, limite = 8): Promise<number[]> {
  const rows = await db.getAllAsync<{ id: number }>(
    'SELECT produit_id AS id FROM mouvements_stock GROUP BY produit_id ORDER BY MAX(id) DESC LIMIT ?',
    [limite],
  );
  return rows.map((row) => row.id);
}

// --- Sites ---

export async function listSitesStock(db: Db): Promise<SiteStock[]> {
  const sites = await db.getAllAsync<SiteStock>('SELECT id, nom FROM sites_stock', []);
  return sites.sort(parNom);
}

/** The site of that name (whatever the case or accents), created if there is none. */
export async function trouverOuCreerSite(db: Db, nom: string): Promise<number> {
  const propre = requiredText(nom, 'Donnez un nom au site.');
  const cle = normalizeLabel(propre);
  const existant = (await listSitesStock(db)).find((site) => normalizeLabel(site.nom) === cle);
  if (existant) {
    return existant.id;
  }
  const { lastInsertRowId } = await db.runAsync('INSERT INTO sites_stock (nom, created_at) VALUES (?, ?)', [propre, nowIso()]);
  return lastInsertRowId;
}

// --- Movements ---

function validerMouvement(input: MouvementInput) {
  assertIsoDate(input.date);
  if (!Number.isSafeInteger(input.quantiteMilli) || input.quantiteMilli <= 0) {
    throw new Error(`quantiteMilli must be a whole, positive number of thousandths, got ${input.quantiteMilli}`);
  }
  return optionalText(input.note);
}

export async function createMouvement(db: Db, input: MouvementInput): Promise<number> {
  const note = validerMouvement(input);
  const { lastInsertRowId } = await db.runAsync(
    `INSERT INTO mouvements_stock (produit_id, site_id, date, sens, quantite_milli, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [input.produitId, input.siteId, input.date, input.sens, input.quantiteMilli, note, nowIso()],
  );
  return lastInsertRowId;
}

export async function updateMouvement(db: Db, id: number, input: MouvementInput): Promise<void> {
  const note = validerMouvement(input);
  await db.runAsync(
    'UPDATE mouvements_stock SET produit_id = ?, site_id = ?, date = ?, sens = ?, quantite_milli = ?, note = ? WHERE id = ?',
    [input.produitId, input.siteId, input.date, input.sens, input.quantiteMilli, note, id],
  );
}

export async function deleteMouvement(db: Db, id: number): Promise<void> {
  await db.runAsync('DELETE FROM mouvements_stock WHERE id = ?', [id]);
}

const MOUVEMENT = `
  SELECT m.id, m.produit_id AS produitId, m.site_id AS siteId, s.nom AS siteNom, m.date, m.sens,
         m.quantite_milli AS quantiteMilli, m.note
    FROM mouvements_stock m
    JOIN sites_stock s ON s.id = m.site_id`;

export async function getMouvement(db: Db, id: number): Promise<Mouvement | null> {
  return db.getFirstAsync<Mouvement>(`${MOUVEMENT} WHERE m.id = ?`, [id]);
}

/** A product's movements, the latest first. */
export async function listMouvements(db: Db, produitId: number): Promise<Mouvement[]> {
  return db.getAllAsync<Mouvement>(`${MOUVEMENT} WHERE m.produit_id = ? ORDER BY m.date DESC, m.id DESC`, [produitId]);
}
