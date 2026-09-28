import { getSourceTotals, type SourceAppro, type SourceTotals } from './approvisionnement';
import { getCaisse, listCaisses, type CaisseResume } from './caisses';
import type { CreditType } from './credits';
import type { Db, SqlValue } from './types';
import { getSiteTotals, listSites, type SiteTotals } from './ventes';

// Statistiques and Accueil: read-only sums over what the other modules
// record. Every number that also appears on a module's own screen comes from
// that screen's function (listCaisses / getCaisse, getSiteTotals,
// getSourceTotals), so the two can never disagree. Shares and bar lengths are
// computed here, not in the screens.

// --- Ranked breakdowns ---

/** One row of a breakdown: a rubrique, a fournisseur, a produit, a person. */
export interface Part {
  /** Stable key for the list. */
  cle: string;
  /** null = entries with none: "Sans rubrique", "Sans fournisseur". */
  nom: string | null;
  totalMillimes: number;
  /** How many entries (opérations, achats, crédits) make it up. */
  nb: number;
  /** Share of the whole breakdown's total, 0–1. */
  part: number;
  /** Length of its bar against the longest one, 0–1. */
  echelle: number;
}

export interface Classement<T extends Part = Part> {
  /** Largest first. */
  lignes: T[];
  /** The rows past the limit, added up; null when every row is shown. */
  autres: { nbLignes: number; nb: number; totalMillimes: number; part: number; echelle: number } | null;
  totalMillimes: number;
}

type Brut<T extends Part> = Omit<T, 'part' | 'echelle'>;

/**
 * Sorts the rows (largest first, ties in the given order) and keeps the
 * `limite` largest, the others added up in one "autres" row — unless only
 * one is left over, which is then shown rather than folded.
 */
export function classement<T extends Part>(rows: Brut<T>[], limite = 8): Classement<T> {
  const tries = [...rows].sort((a, b) => b.totalMillimes - a.totalMillimes);
  const plie = tries.length > limite + 1;
  const montres = plie ? tries.slice(0, limite) : tries;
  const reste = plie ? tries.slice(limite) : [];
  const total = tries.reduce((sum, row) => sum + row.totalMillimes, 0);
  const autresTotal = reste.reduce((sum, row) => sum + row.totalMillimes, 0);
  const plusGrand = Math.max(montres[0]?.totalMillimes ?? 0, autresTotal);
  const part = (millimes: number) => (total > 0 ? millimes / total : 0);
  const echelle = (millimes: number) => (plusGrand > 0 ? millimes / plusGrand : 0);
  return {
    lignes: montres.map((row) => ({ ...row, part: part(row.totalMillimes), echelle: echelle(row.totalMillimes) }) as T),
    autres: plie
      ? {
          nbLignes: reste.length,
          nb: reste.reduce((sum, row) => sum + row.nb, 0),
          totalMillimes: autresTotal,
          part: part(autresTotal),
          echelle: echelle(autresTotal),
        }
      : null,
    totalMillimes: total,
  };
}

// --- Months ---

function moisSuivant(mois: string): string {
  const [year, month] = mois.split('-').map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
}

/**
 * Every month from the first row's to the last one's ('YYYY-MM', sorted), the
 * months with nothing added as `vide(mois)`: a gap in a chart must show as a
 * month at zero, not as two months side by side.
 */
export function remplirMois<T extends { mois: string }>(rows: T[], vide: (mois: string) => T): T[] {
  if (rows.length === 0) {
    return [];
  }
  const parMois = new Map(rows.map((row) => [row.mois, row]));
  const last = rows[rows.length - 1].mois;
  const filled: T[] = [];
  for (let mois = rows[0].mois; mois <= last; mois = moisSuivant(mois)) {
    filled.push(parMois.get(mois) ?? vide(mois));
  }
  return filled;
}

/** A month's total: ventes, or achats. */
export interface MoisMontant {
  mois: string;
  montantMillimes: number;
}

// --- Caisses ---

export interface MoisCaisse {
  mois: string;
  entreesMillimes: number;
  depensesMillimes: number;
}

export interface CaisseStats {
  /** The same row as the caisse's card and detail screen. */
  caisse: CaisseResume;
  /** Dépenses only, by rubrique; `nom` null = sans rubrique. */
  rubriques: Classement;
  mois: MoisCaisse[];
}

export interface DepensesRubrique {
  /** null = the dépenses without a rubrique. */
  rubriqueId: number | null;
  nom: string | null;
  totalMillimes: number;
  nb: number;
}

/**
 * Every rubrique of a caisse's dépenses, largest first — the whole list, not
 * folded into "Autres": the Statistiques breakdown and the Excel export's
 * "Répartition des dépenses" both read it.
 */
export async function getDepensesParRubrique(db: Db, caisseId: number): Promise<DepensesRubrique[]> {
  return db.getAllAsync<DepensesRubrique>(
    `SELECT t.rubrique_id AS rubriqueId, r.nom, SUM(t.depense_millimes) AS totalMillimes, COUNT(*) AS nb
       FROM transactions t
       LEFT JOIN rubriques r ON r.id = t.rubrique_id
      WHERE t.caisse_id = ? AND t.depense_millimes > 0
      GROUP BY t.rubrique_id
      ORDER BY totalMillimes DESC, r.nom IS NULL, r.nom`,
    [caisseId],
  );
}

/** null when the caisse has been deleted. */
export async function getCaisseStats(db: Db, caisseId: number): Promise<CaisseStats | null> {
  const caisse = await getCaisse(db, caisseId);
  if (!caisse) {
    return null;
  }
  const rubriques = await getDepensesParRubrique(db, caisseId);
  const mois = await db.getAllAsync<MoisCaisse>(
    `SELECT substr(date, 1, 7) AS mois,
            SUM(entree_millimes) AS entreesMillimes, SUM(depense_millimes) AS depensesMillimes
       FROM transactions
      WHERE caisse_id = ?
      GROUP BY mois
      ORDER BY mois`,
    [caisseId],
  );
  return {
    caisse,
    rubriques: classement(
      rubriques.map(({ rubriqueId, nom, totalMillimes, nb }) => ({
        cle: rubriqueId === null ? 'sans' : String(rubriqueId),
        nom,
        totalMillimes,
        nb,
      })),
    ),
    mois: remplirMois(mois, (m) => ({ mois: m, entreesMillimes: 0, depensesMillimes: 0 })),
  };
}

export interface ResumeCaisses {
  /** As on the Caisses tab. */
  caisses: CaisseResume[];
  /** Every caisse's solde added up: "TOTAL CAISSES" in his Excel footer (open question 1). */
  totalSoldeMillimes: number;
}

export async function getResumeCaisses(db: Db): Promise<ResumeCaisses> {
  const caisses = await listCaisses(db);
  return { caisses, totalSoldeMillimes: caisses.reduce((sum, caisse) => sum + caisse.soldeMillimes, 0) };
}

// --- Ventes ---

export interface SiteStats extends SiteTotals {
  id: number;
  nom: string;
  nbVentes: number;
  /** Total encaissé against Total ventes, 0–1: how full the site's bar is. */
  partEncaisse: number;
}

export interface VentesStats {
  sites: SiteStats[];
  /** Every site added up. */
  total: SiteTotals & { nbVentes: number; partEncaisse: number };
}

const partEncaisse = ({ totalVentesMillimes, totalEncaisseMillimes }: SiteTotals) =>
  totalVentesMillimes > 0 ? totalEncaisseMillimes / totalVentesMillimes : 0;

export async function getVentesStats(db: Db): Promise<VentesStats> {
  const sites: SiteStats[] = [];
  for (const site of await listSites(db)) {
    // The site screen's own totals: the same formula for Total encaissé, by construction.
    const totals = await getSiteTotals(db, site.id);
    sites.push({ id: site.id, nom: site.nom, nbVentes: site.nbVentes, ...totals, partEncaisse: partEncaisse(totals) });
  }
  const sum = (pick: (site: SiteStats) => number) => sites.reduce((total, site) => total + pick(site), 0);
  const total: SiteTotals = {
    totalVentesMillimes: sum((site) => site.totalVentesMillimes),
    totalEncaisseMillimes: sum((site) => site.totalEncaisseMillimes),
    resteACreditMillimes: sum((site) => site.resteACreditMillimes),
  };
  return { sites, total: { nbVentes: sum((site) => site.nbVentes), ...total, partEncaisse: partEncaisse(total) } };
}

/** Value sold per month, on one site or (null) all of them. */
export async function ventesParMois(db: Db, siteId: number | null): Promise<MoisMontant[]> {
  const rows = await db.getAllAsync<MoisMontant>(
    `SELECT substr(date, 1, 7) AS mois, SUM(montant_millimes) AS montantMillimes
       FROM ventes
      WHERE (? IS NULL OR site_id = ?)
      GROUP BY mois
      ORDER BY mois`,
    [siteId, siteId],
  );
  return remplirMois(rows, (mois) => ({ mois, montantMillimes: 0 }));
}

// --- Who owes whom ---

export interface PartCredit extends Part {
  nom: string;
  /** One of this person's credits is past its due date. */
  enRetard: boolean;
}

/**
 * The credits still open one way, added up per person (sales / purchases on
 * credit and standalone credits alike), largest first. Settled ones are left
 * out by their stored statut.
 */
async function parPersonne(db: Db, type: CreditType, today: string): Promise<Classement<PartCredit>> {
  const personnes = type === 'client' ? 'clients' : 'fournisseurs';
  const colonne = type === 'client' ? 'client_id' : 'fournisseur_id';
  const rows = await db.getAllAsync<{ cle: string; nom: string; totalMillimes: number; nb: number; enRetard: number }>(
    `SELECT COALESCE('id' || c.${colonne}, 'nom' || c.contrepartie_nom) AS cle,
            COALESCE(p.nom, c.contrepartie_nom) AS nom,
            SUM(c.montant_total_millimes - c.montant_paye_millimes) AS totalMillimes,
            COUNT(*) AS nb,
            MAX(ifnull(c.date_echeance < ?, 0)) AS enRetard
       FROM credits c
       LEFT JOIN ${personnes} p ON p.id = c.${colonne}
      WHERE c.type = ? AND c.statut != 'solde'
      GROUP BY cle
      ORDER BY totalMillimes DESC, nom COLLATE NOCASE`,
    [today, type],
  );
  return classement<PartCredit>(rows.map((row) => ({ ...row, enRetard: row.enRetard === 1 })));
}

/** "Qui nous doit le plus": its total is the Créances. */
export function getDebiteurs(db: Db, today: string): Promise<Classement<PartCredit>> {
  return parPersonne(db, 'client', today);
}

/** "À qui nous devons": its total is the Dettes. */
export function getCrediteurs(db: Db, today: string): Promise<Classement<PartCredit>> {
  return parPersonne(db, 'fournisseur', today);
}

export interface TotauxCredits {
  /** Owed to us (On nous doit). */
  creancesMillimes: number;
  /** Owed by us (Nous devons). */
  dettesMillimes: number;
  nbCreances: number;
  nbDettes: number;
  nbCreancesEnRetard: number;
  nbDettesEnRetard: number;
}

/** What is still owed each way, over the credits not settled — the Crédits screen's totals. */
export async function getTotauxCredits(db: Db, today: string): Promise<TotauxCredits> {
  const row = await db.getFirstAsync<TotauxCredits>(
    `SELECT ifnull(SUM(CASE WHEN type = 'client' THEN montant_total_millimes - montant_paye_millimes END), 0) AS creancesMillimes,
            ifnull(SUM(CASE WHEN type = 'fournisseur' THEN montant_total_millimes - montant_paye_millimes END), 0) AS dettesMillimes,
            ifnull(SUM(type = 'client'), 0) AS nbCreances,
            ifnull(SUM(type = 'fournisseur'), 0) AS nbDettes,
            ifnull(SUM(type = 'client' AND ifnull(date_echeance < ?, 0)), 0) AS nbCreancesEnRetard,
            ifnull(SUM(type = 'fournisseur' AND ifnull(date_echeance < ?, 0)), 0) AS nbDettesEnRetard
       FROM credits
      WHERE statut != 'solde'`,
    [today, today],
  );
  return (
    row ?? { creancesMillimes: 0, dettesMillimes: 0, nbCreances: 0, nbDettes: 0, nbCreancesEnRetard: 0, nbDettesEnRetard: 0 }
  );
}

// --- Approvisionnement ---

export interface AchatsParSource {
  /** De notre société, as on its tab. */
  interne: SourceTotals;
  /** Hors société, as on its tab. */
  externe: SourceTotals;
  total: SourceTotals;
}

export async function getAchatsParSource(db: Db): Promise<AchatsParSource> {
  const interne = await getSourceTotals(db, 'interne');
  const externe = await getSourceTotals(db, 'externe');
  return {
    interne,
    externe,
    total: {
      totalMillimes: interne.totalMillimes + externe.totalMillimes,
      resteACreditMillimes: interne.resteACreditMillimes + externe.resteACreditMillimes,
      nbAchats: interne.nbAchats + externe.nbAchats,
    },
  };
}

export interface AchatsStats {
  /** `nom` null = bought without naming a fournisseur. */
  fournisseurs: Classement;
  produits: Classement;
  mois: MoisMontant[];
}

/** The purchases of one side, or (null) both, by fournisseur, produit and month. */
export async function getAchatsStats(db: Db, source: SourceAppro | null): Promise<AchatsStats> {
  const filtre: SqlValue[] = [source, source];
  const fournisseurs = await db.getAllAsync<{ id: number | null; nom: string | null; totalMillimes: number; nb: number }>(
    `SELECT a.fournisseur_id AS id, f.nom, SUM(a.valeur_millimes) AS totalMillimes, COUNT(*) AS nb
       FROM approvisionnements a
       LEFT JOIN fournisseurs f ON f.id = a.fournisseur_id
      WHERE (? IS NULL OR a.source = ?)
      GROUP BY a.fournisseur_id
      ORDER BY totalMillimes DESC, f.nom IS NULL, f.nom COLLATE NOCASE`,
    filtre,
  );
  // One product whatever its capitalisation, named as last typed: with a
  // single max(), SQLite takes the bare column from that row.
  const produits = await db.getAllAsync<{ dernier: number; nom: string; totalMillimes: number; nb: number }>(
    `SELECT MAX(id) AS dernier, produit AS nom, SUM(valeur_millimes) AS totalMillimes, COUNT(*) AS nb
       FROM approvisionnements
      WHERE (? IS NULL OR source = ?)
      GROUP BY produit COLLATE NOCASE
      ORDER BY totalMillimes DESC, nom COLLATE NOCASE`,
    filtre,
  );
  const mois = await db.getAllAsync<MoisMontant>(
    `SELECT substr(date, 1, 7) AS mois, SUM(valeur_millimes) AS montantMillimes
       FROM approvisionnements
      WHERE (? IS NULL OR source = ?)
      GROUP BY mois
      ORDER BY mois`,
    filtre,
  );
  return {
    fournisseurs: classement(
      fournisseurs.map(({ id, nom, totalMillimes, nb }) => ({ cle: id === null ? 'sans' : String(id), nom, totalMillimes, nb })),
    ),
    produits: classement(produits.map(({ dernier, nom, totalMillimes, nb }) => ({ cle: String(dernier), nom, totalMillimes, nb }))),
    mois: remplirMois(mois, (m) => ({ mois: m, montantMillimes: 0 })),
  };
}
