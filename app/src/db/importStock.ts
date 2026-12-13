import { normalizeLabel } from './seed/rubriques';
import { createMouvement, createProduit, trouverOuCreerSite, type SensStock } from './stock';
import type { Db } from './types';

// Writing the movements of his stock workbook (features/stock reads the
// file). Everything in one transaction: a problem anywhere writes nothing.
// Products and sites are matched by name (case, accents and spaces ignored),
// the missing ones created once. A movement already on the phone (same day,
// site, product, sens and quantity) is not written twice, so importing the
// updated workbook again adds only what is new; two identical rows in the
// file are two movements, and both are written when none is on the phone yet.

export interface LigneStock {
  /** Row of the sheet, for the preview. */
  ligneExcel: number;
  date: string;
  site: string;
  produit: string;
  sens: SensStock;
  quantiteMilli: number;
  /** The unit his sheet gives in its Note column (l, kg…), as typed. */
  unite: string | null;
  note: string | null;
}

export interface StockNegatif {
  produit: string;
  site: string;
  milli: number;
  unite: string;
}

export interface PlanStock {
  /** Movements to write, in the sheet's order. */
  aEcrire: LigneStock[];
  /** Already on the phone: not written again. */
  doublons: number;
  produitsNouveaux: string[];
  sitesNouveaux: string[];
  /** Product / site pairs left below zero once the import is done (a sortie with no entrée before it). */
  negatifs: StockNegatif[];
}

export interface ResultatImportStock {
  nbImportes: number;
  nbDoublons: number;
  nbProduitsCrees: number;
  nbSitesCrees: number;
}

const cle = normalizeLabel;
const propre = (texte: string) => texte.replace(/\s+/g, ' ').trim();
const cleMouvement = (m: { date: string; site: string; produit: string; sens: SensStock; quantiteMilli: number }) =>
  `${m.date}|${cle(m.site)}|${cle(m.produit)}|${m.sens}|${m.quantiteMilli}`;

interface Produit {
  id: number;
  nom: string;
  unite: string;
}

async function planifier(db: Db, lignes: LigneStock[]): Promise<PlanStock & { produits: Map<string, Produit> }> {
  const produits = new Map((await db.getAllAsync<Produit>('SELECT id, nom, unite FROM produits', [])).map((p) => [cle(p.nom), p]));
  const sites = new Set((await db.getAllAsync<{ nom: string }>('SELECT nom FROM sites_stock', [])).map((s) => cle(s.nom)));

  const presents = new Map<string, number>();
  const soldes = new Map<string, number>();
  const existants = await db.getAllAsync<{ date: string; site: string; produit: string; sens: SensStock; quantiteMilli: number }>(
    `SELECT m.date, s.nom AS site, p.nom AS produit, m.sens, m.quantite_milli AS quantiteMilli
       FROM mouvements_stock m JOIN produits p ON p.id = m.produit_id JOIN sites_stock s ON s.id = m.site_id`,
    [],
  );
  const signe = (m: { sens: SensStock; quantiteMilli: number }) => (m.sens === 'entree' ? m.quantiteMilli : -m.quantiteMilli);
  for (const m of existants) {
    presents.set(cleMouvement(m), (presents.get(cleMouvement(m)) ?? 0) + 1);
    const paire = `${cle(m.produit)}|${cle(m.site)}`;
    soldes.set(paire, (soldes.get(paire) ?? 0) + signe(m));
  }

  const aEcrire: LigneStock[] = [];
  const produitsNouveaux = new Map<string, string>();
  const sitesNouveaux = new Map<string, string>();
  const touchees = new Map<string, { produit: string; site: string; unite: string }>();
  let doublons = 0;
  for (const ligne of lignes) {
    const deja = presents.get(cleMouvement(ligne)) ?? 0;
    if (deja > 0) {
      presents.set(cleMouvement(ligne), deja - 1);
      doublons += 1;
      continue;
    }
    aEcrire.push(ligne);
    const produit = produits.get(cle(ligne.produit));
    if (!produit && !produitsNouveaux.has(cle(ligne.produit))) {
      produitsNouveaux.set(cle(ligne.produit), propre(ligne.produit));
    }
    if (!sites.has(cle(ligne.site)) && !sitesNouveaux.has(cle(ligne.site))) {
      sitesNouveaux.set(cle(ligne.site), propre(ligne.site));
    }
    const paire = `${cle(ligne.produit)}|${cle(ligne.site)}`;
    soldes.set(paire, (soldes.get(paire) ?? 0) + signe(ligne));
    touchees.set(paire, { produit: produit?.nom ?? propre(ligne.produit), site: propre(ligne.site), unite: produit?.unite || ligne.unite || '' });
  }
  const negatifs = [...touchees]
    .map(([paire, t]) => ({ ...t, milli: soldes.get(paire) ?? 0 }))
    .filter((t) => t.milli < 0)
    .sort((a, b) => a.produit.localeCompare(b.produit, 'fr'));
  return {
    aEcrire,
    doublons,
    produitsNouveaux: [...produitsNouveaux.values()].sort((a, b) => a.localeCompare(b, 'fr')),
    sitesNouveaux: [...sitesNouveaux.values()],
    negatifs,
    produits,
  };
}

/** What the import would do against the phone's data now, without writing anything. */
export async function apercuImportStock(db: Db, lignes: LigneStock[]): Promise<PlanStock> {
  const { produits: _produits, ...plan } = await planifier(db, lignes);
  return plan;
}

/** Writes the movements: missing products and sites first, then the movements. All or nothing. */
export async function importerStock(db: Db, lignes: LigneStock[]): Promise<ResultatImportStock> {
  let resultat: ResultatImportStock = { nbImportes: 0, nbDoublons: 0, nbProduitsCrees: 0, nbSitesCrees: 0 };
  await db.withTransactionAsync(async () => {
    const plan = await planifier(db, lignes);
    const produits = plan.produits;
    for (const ligne of plan.aEcrire) {
      let produit = produits.get(cle(ligne.produit));
      if (!produit) {
        const nom = propre(ligne.produit);
        produit = { id: await createProduit(db, { nom, unite: ligne.unite }), nom, unite: ligne.unite ?? '' };
        produits.set(cle(nom), produit);
      } else if (!produit.unite && ligne.unite) {
        // A product he created without a unit takes the one his sheet gives.
        await db.runAsync('UPDATE produits SET unite = ? WHERE id = ?', [ligne.unite, produit.id]);
        produit.unite = ligne.unite;
      }
      await createMouvement(db, {
        produitId: produit.id,
        siteId: await trouverOuCreerSite(db, ligne.site),
        date: ligne.date,
        sens: ligne.sens,
        quantiteMilli: ligne.quantiteMilli,
        note: ligne.note,
      });
    }
    resultat = {
      nbImportes: plan.aEcrire.length,
      nbDoublons: plan.doublons,
      nbProduitsCrees: plan.produitsNouveaux.length,
      nbSitesCrees: plan.sitesNouveaux.length,
    };
  });
  return resultat;
}
