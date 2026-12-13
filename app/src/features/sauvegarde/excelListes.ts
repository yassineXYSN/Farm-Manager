import { listApprovisionnements } from '../../db/approvisionnement';
import { listMouvements, listStock, type SensStock } from '../../db/stock';
import type { Db } from '../../db/types';
import { millimesEnDecimal } from '../../utils/currency';
import { serieExcel } from '../../utils/dates';
import { ecrireClasseur, type Cellule, type Feuille, type Style } from '../../utils/xlsx';

// The stock and the approvisionnements as Excel workbooks. Their sheets use
// the very columns the app's importers read ("Mouvements" in features/stock/
// lectureStock.ts, "Appro interne" / "Appro externe" in features/
// approvisionnement/lectureAppro.ts), so a file exported here can be imported
// back on another phone — the manual multi-device route of CLAUDE.md.

const ENTETE: Style = { gras: true, fond: 'D9D9D9', alignement: 'centre', bordures: { bas: 'thin' } };

const texte = (value: string | null | undefined): Cellule | undefined => (value ? { valeur: { texte: value } } : undefined);
const nombre = (millimes: number, format?: Style['format']): Cellule => ({ valeur: { nombre: millimesEnDecimal(millimes) }, style: { format } });
const date = (iso: string): Cellule => ({ valeur: { date: serieExcel(iso) }, style: { format: 'date', alignement: 'centre' } });

/** A header row then one row per record. */
function tableau(nom: string, entetes: string[], largeurs: number[], rangees: (Cellule | undefined)[][]): Feuille {
  return {
    nom,
    largeurs,
    lignes: [
      { cellules: entetes.map((libelle): Cellule => ({ valeur: { texte: libelle }, style: ENTETE })) },
      ...rangees.map((cellules) => ({ cellules })),
    ],
    impression: { lignesTitres: [1, 1] },
  };
}

export interface DonneesStock {
  /** What is left per product and site; no site for a product that never moved. */
  stock: { produit: string; unite: string; site?: string; milli?: number }[];
  /** Every entrée and sortie, oldest first. */
  mouvements: { date: string; site: string; produit: string; unite: string; sens: SensStock; milli: number; note: string | null }[];
}

/** The stock, for the Excel workbook and the PDF alike. */
export async function donneesStock(db: Db): Promise<DonneesStock> {
  const stock: DonneesStock['stock'] = [];
  const mouvements: DonneesStock['mouvements'] = [];
  for (const produit of await listStock(db)) {
    const sites = produit.parSite.filter((site) => site.milli !== 0);
    for (const site of sites.length > 0 ? sites : [undefined]) {
      stock.push({ produit: produit.nom, unite: produit.unite, site: site?.siteNom, milli: site?.milli });
    }
    for (const m of await listMouvements(db, produit.id)) {
      mouvements.push({ date: m.date, site: m.siteNom, produit: produit.nom, unite: produit.unite, sens: m.sens, milli: m.quantiteMilli, note: m.note });
    }
  }
  mouvements.sort((a, b) => a.date.localeCompare(b.date));
  return { stock, mouvements };
}

/** "Stock" (what is left, per product and site) and "Mouvements" (every entrée and sortie). */
export async function classeurStock(db: Db, { cree }: { cree: Date }): Promise<Uint8Array> {
  const { stock, mouvements } = await donneesStock(db);
  return ecrireClasseur(
    [
      tableau(
        'Stock',
        ['Produit', 'Site', 'Quantité', 'Unité'],
        [34, 22, 14, 10],
        stock.map((s) => [texte(s.produit), texte(s.site), s.milli === undefined ? undefined : nombre(s.milli), texte(s.unite)]),
      ),
      tableau(
        'Mouvements',
        ['Date', 'Site', 'Produit', 'Mouvement', 'Quantité', 'Note'],
        [13, 22, 34, 12, 14, 24],
        // His Note column also carries the unit: the unit only when there is no real note.
        mouvements.map((m) => [
          date(m.date),
          texte(m.site),
          texte(m.produit),
          texte(m.sens === 'entree' ? 'Entree' : 'Sortie'),
          nombre(m.milli),
          texte(m.note || m.unite),
        ]),
      ),
    ],
    { cree },
  );
}

/** One sheet per source: "Appro interne" (de notre société) and "Appro externe" (hors société). */
export async function classeurAppro(db: Db, { cree }: { cree: Date }): Promise<Uint8Array> {
  const entetes = ['Date', 'Article / Produit acheté', 'Valeur (DT)', 'Fournisseur / Source', 'N° Bon de Livraison'];
  const largeurs = [13, 40, 14, 26, 20];
  const interne = await listApprovisionnements(db, 'interne');
  const externe = await listApprovisionnements(db, 'externe');
  const ligne = (a: (typeof interne)[number]) => [
    date(a.date),
    texte(a.produit),
    nombre(a.valeurMillimes, 'dinars'),
    texte(a.fournisseurNom),
    texte(a.numBonLivraison),
  ];
  return ecrireClasseur(
    [
      tableau('Appro interne', entetes, largeurs, interne.map(ligne)),
      tableau('Appro externe', entetes, largeurs, externe.map(ligne)),
    ],
    { cree },
  );
}
