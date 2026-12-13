import type { SourceAppro } from './approvisionnement';
import { totauxParGlobale, type CaisseResume, type TotalGlobale } from './caisses';
import { listCredits, type Credit, type CreditType } from './credits';
import { listEmployes } from './employes';
import { getCrediteurs, getDebiteurs, getResumeCaisses, getTotauxCredits, getVentesStats, type PartCredit, type TotauxCredits } from './stats';
import { listStock } from './stock';
import type { Db } from './types';

// What the Accueil shows, read in one go but block by block: a block that
// cannot be read comes back as its error and the others still show. Every
// figure a module's own screen also shows comes from that screen's function
// (getResumeCaisses, getTotauxCredits, getVentesStats, listStock,
// listEmployes), so the Accueil can never disagree with it. Read-only.

export type Bloc<T> = { ok: true; data: T } | { ok: false; erreur: unknown };

export interface AccueilCaisses {
  /** As on the Caisses tab. */
  caisses: CaisseResume[];
  /** Every solde added up: entrées − dépenses over all caisses ("TOTAL CAISSES"). */
  totalMillimes: number;
  /** The global caisses (bilan, shown first). A caisse that falls under one shows what it spent; the others show their solde. */
  globales: { id: number; nom: string }[];
  /** Each global caisse's total: its solde plus its attached caisses' soldes. */
  totauxGlobales: TotalGlobale[];
  /** 'YYYY-MM' of today, and its dépenses over every caisse. */
  mois: string;
  depensesMoisMillimes: number;
  moisPrecedent: string;
  depensesMoisPrecedentMillimes: number;
}

export interface AccueilCredits {
  /** As on the Crédits tab. */
  totaux: TotauxCredits;
  /** The two people who owe us most, and the two we owe most. */
  debiteurs: PartCredit[];
  crediteurs: PartCredit[];
  /** Every credit not settled, soonest due first (the Crédits tab's order). */
  ouverts: Credit[];
}

export interface AccueilVentes {
  nbSites: number;
  totalVentesMillimes: number;
  totalEncaisseMillimes: number;
}

export interface AccueilStock {
  nbProduits: number;
  /** Products whose stock (all sites) is below zero: a sortie without its entrée. */
  negatifs: { id: number; nom: string; unite: string; totalMilli: number }[];
}

export interface AccueilEmployes {
  nbEmployes: number;
  nbActifs: number;
  /** What the employees are still owed, as the Employés screen adds it (an avance counts as nothing owed). */
  aPayerMillimes: number;
  nbAPayer: number;
  /** Pointages recorded today. */
  pointesAujourdhui: number;
}

/** One line of "Dernières opérations": what moved money, newest date first. */
export type Activite =
  | { sorte: 'operation'; id: number; date: string; caisseId: number; caisseNom: string; designation: string; montantMillimes: number }
  | {
      sorte: 'vente';
      id: number;
      date: string;
      siteId: number;
      siteNom: string;
      clientNom: string | null;
      montantMillimes: number;
      creditMillimes: number;
    }
  | { sorte: 'achat'; id: number; date: string; source: SourceAppro; produit: string; fournisseurNom: string | null; montantMillimes: number }
  | { sorte: 'paiement'; id: number; date: string; creditId: number; type: CreditType; nom: string; montantMillimes: number };

export interface AccueilData {
  caisses: Bloc<AccueilCaisses>;
  credits: Bloc<AccueilCredits>;
  ventes: Bloc<AccueilVentes>;
  stock: Bloc<AccueilStock>;
  employes: Bloc<AccueilEmployes>;
  activite: Bloc<Activite[]>;
}

async function bloc<T>(lire: () => Promise<T>): Promise<Bloc<T>> {
  try {
    return { ok: true, data: await lire() };
  } catch (erreur) {
    return { ok: false, erreur };
  }
}

/** '2026-01' → '2025-12'. */
export function moisAvant(mois: string): string {
  const [annee, m] = mois.split('-').map(Number);
  return m === 1 ? `${annee - 1}-12` : `${annee}-${String(m - 1).padStart(2, '0')}`;
}

async function depensesDuMois(db: Db, mois: string): Promise<number> {
  const row = await db.getFirstAsync<{ total: number }>(
    'SELECT ifnull(SUM(depense_millimes), 0) AS total FROM transactions WHERE substr(date, 1, 7) = ?',
    [mois],
  );
  return row?.total ?? 0;
}

async function lireCaisses(db: Db, today: string): Promise<AccueilCaisses> {
  const { caisses, totalSoldeMillimes } = await getResumeCaisses(db);
  const mois = today.slice(0, 7);
  const moisPrecedent = moisAvant(mois);
  return {
    caisses,
    totalMillimes: totalSoldeMillimes,
    globales: caisses.filter((caisse) => caisse.globale).map(({ id, nom }) => ({ id, nom })),
    totauxGlobales: totauxParGlobale(caisses),
    mois,
    depensesMoisMillimes: await depensesDuMois(db, mois),
    moisPrecedent,
    depensesMoisPrecedentMillimes: await depensesDuMois(db, moisPrecedent),
  };
}

async function lireCredits(db: Db, today: string): Promise<AccueilCredits> {
  return {
    totaux: await getTotauxCredits(db, today),
    debiteurs: (await getDebiteurs(db, today)).lignes.slice(0, 2),
    crediteurs: (await getCrediteurs(db, today)).lignes.slice(0, 2),
    ouverts: await listCredits(db),
  };
}

async function lireVentes(db: Db): Promise<AccueilVentes> {
  const { sites, total } = await getVentesStats(db);
  return { nbSites: sites.length, totalVentesMillimes: total.totalVentesMillimes, totalEncaisseMillimes: total.totalEncaisseMillimes };
}

async function lireStock(db: Db): Promise<AccueilStock> {
  const produits = await listStock(db);
  return {
    nbProduits: produits.length,
    negatifs: produits.filter((p) => p.totalMilli < 0).map(({ id, nom, unite, totalMilli }) => ({ id, nom, unite, totalMilli })),
  };
}

async function lireEmployes(db: Db, today: string): Promise<AccueilEmployes> {
  const employes = await listEmployes(db);
  const pointes = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM pointages WHERE date = ?', [today]);
  return {
    nbEmployes: employes.length,
    nbActifs: employes.filter((e) => e.actif).length,
    aPayerMillimes: employes.reduce((somme, e) => somme + Math.max(e.resteMillimes, 0), 0),
    nbAPayer: employes.filter((e) => e.resteMillimes > 0).length,
    pointesAujourdhui: pointes?.n ?? 0,
  };
}

interface LigneActivite {
  sorte: Activite['sorte'];
  id: number;
  date: string;
  ref: number | null;
  nom: string;
  detail: string | null;
  montant: number;
  credit: number;
  extra: string | null;
}

/** The latest entries that moved money (caisse opérations, ventes, achats, paiements de crédit), by date. */
export async function getActiviteRecente(db: Db, limite = 5): Promise<Activite[]> {
  const lignes = await db.getAllAsync<LigneActivite>(
    `SELECT * FROM (
       SELECT 'operation' AS sorte, t.id, t.date, t.created_at AS cree, t.caisse_id AS ref, k.nom, t.designation AS detail,
              t.entree_millimes - t.depense_millimes AS montant, 0 AS credit, NULL AS extra
         FROM transactions t JOIN caisses k ON k.id = t.caisse_id
        WHERE t.entree_millimes > 0 OR t.depense_millimes > 0
       UNION ALL
       SELECT 'vente', v.id, v.date, v.created_at, v.site_id, s.nom, cl.nom, v.montant_millimes, v.montant_credit_millimes, NULL
         FROM ventes v JOIN sites_vente s ON s.id = v.site_id LEFT JOIN clients cl ON cl.id = v.client_id
       UNION ALL
       SELECT 'achat', a.id, a.date, a.created_at, NULL, a.produit, f.nom, a.valeur_millimes, 0, a.source
         FROM approvisionnements a LEFT JOIN fournisseurs f ON f.id = a.fournisseur_id
       UNION ALL
       SELECT 'paiement', p.id, p.date, p.created_at, p.credit_id, c.contrepartie_nom, NULL, p.montant_millimes, 0, c.type
         FROM paiements_credit p JOIN credits c ON c.id = p.credit_id
     )
     ORDER BY date DESC, cree DESC
     LIMIT ?`,
    [limite],
  );
  return lignes.map((l): Activite => {
    switch (l.sorte) {
      case 'operation':
        return { sorte: l.sorte, id: l.id, date: l.date, caisseId: l.ref as number, caisseNom: l.nom, designation: l.detail ?? '', montantMillimes: l.montant };
      case 'vente':
        return {
          sorte: l.sorte,
          id: l.id,
          date: l.date,
          siteId: l.ref as number,
          siteNom: l.nom,
          clientNom: l.detail,
          montantMillimes: l.montant,
          creditMillimes: l.credit,
        };
      case 'achat':
        return { sorte: l.sorte, id: l.id, date: l.date, source: l.extra as SourceAppro, produit: l.nom, fournisseurNom: l.detail, montantMillimes: l.montant };
      case 'paiement':
        return { sorte: l.sorte, id: l.id, date: l.date, creditId: l.ref as number, type: l.extra as CreditType, nom: l.nom, montantMillimes: l.montant };
    }
  });
}

/** Everything the Accueil shows, seen from `today` ('YYYY-MM-DD'). Blocks are read one after the other. */
export async function getAccueilData(db: Db, today: string): Promise<AccueilData> {
  return {
    caisses: await bloc(() => lireCaisses(db, today)),
    credits: await bloc(() => lireCredits(db, today)),
    ventes: await bloc(() => lireVentes(db)),
    stock: await bloc(() => lireStock(db)),
    employes: await bloc(() => lireEmployes(db, today)),
    activite: await bloc(() => getActiviteRecente(db)),
  };
}
