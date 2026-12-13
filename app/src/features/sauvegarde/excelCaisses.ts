import { getBilanGlobal, type BilanGlobal } from '../../db/bilanGlobal';
import { listCaisses, type CaisseResume } from '../../db/caisses';
import { DomainError } from '../../db/errors';
import { getDepensesParRubrique, type DepensesRubrique } from '../../db/stats';
import { listTransactions, type TransactionAvecSolde } from '../../db/transactions';
import type { Db } from '../../db/types';
import { millimesEnDecimal } from '../../utils/currency';
import { formatDateFr, serieExcel } from '../../utils/dates';
import { colonne, ecrireClasseur, nomsFeuilles, type Bordure, type Cellule, type Feuille, type Style } from '../../utils/xlsx';

// The caisses as his `caisse 2025 - 2026.xlsx` laid them out (ARCHITECTURE.md
// → "Reference workbooks"): title in B3, the period where his season line
// was (E5), the description where his remark was (C6), the header in row 7,
// columns B–I as in his `Caisse` sheet, then a Total row and his
// "Répartition des dépenses". Every amount comes from the repositories and
// goes through currency.ts: the running solde is listTransactions', the
// totals are SQL sums.

const LIGNE_ENTETE = 7;
const PREMIERE_LIGNE = LIGNE_ENTETE + 1;
/** Empty rows between the Total and the répartition, as in his sheets. */
const ECART_REPARTITION = 3;

// Column indexes (0 = A).
const B = 1; // Date
const C = 2; // Désignation
const D = 3; // Rubrique
const E = 4; // Apporteur (his Caisse sheet: who put the money in)
const F = 5; // Entrée
const G = 6; // Dépenses
const H = 7; // Solde
const I = 8; // Note (his Caisse sheet: the origin of the money)

const ENTETES: [number, string][] = [
  [B, 'Date'],
  [C, 'Désignation'],
  [D, 'Rubrique'],
  [E, 'Apporteur'],
  [F, 'Entrée'],
  [G, 'Dépenses'],
  [H, 'Solde'],
  [I, 'Note'],
];

/** His widths (Caisse sheet), the amounts a little wider for six-figure soldes. */
const LARGEURS = [3, 13, 48, 20.3, 14.7, 15, 15, 15, 22];

/** The thin grid of his table, medium on its outer edges. */
function bordures(col: number, haut: Bordure = 'thin', bas: Bordure = 'thin'): Style['bordures'] {
  return { gauche: col === B ? 'medium' : 'thin', droite: col === I ? 'medium' : 'thin', haut, bas };
}

const cellule = (valeur: Cellule['valeur'], style: Style): Cellule => (valeur ? { valeur, style } : { style });
const texte = (value: string | null | undefined) => (value ? { texte: value } : undefined);
const montant = (millimes: number) => (millimes !== 0 ? { nombre: millimesEnDecimal(millimes) } : undefined);

/** A text inside a formula's quotes. */
const guillemets = (value: string) => `"${value.replace(/"/g, '""')}"`;

function titre(nom: string): string {
  // "Alimentation caisse" is already a caisse's name, as his sheet titled it.
  const libelle = /\bcaisse\b/i.test(nom) ? nom : `Caisse ${nom}`;
  return `${libelle.toUpperCase()} — DÉPENSES ET RECETTES`;
}

export interface DonneesCaisse {
  caisse: CaisseResume;
  /** In (date, id) order with the running solde, as the caisse screen lists them. */
  operations: TransactionAvecSolde[];
  repartition: DepensesRubrique[];
  aujourdhui: string;
  /** The global caisse's analysis, laid out under its table as on his `Caisse` sheet. */
  bilan?: BilanGlobal | null;
}

const nb = (millimes: number) => ({ nombre: millimesEnDecimal(millimes) });
const calcul = (formule: string, millimes: number) => ({ formule, resultat: millimesEnDecimal(millimes) });

/**
 * The analysis of the global caisse, from row `depart` in his order and his
 * words (C = label, D = amount; the partners' table spreads over D–H):
 * Alimentation Caisse → DEPENSES … → TOTAL → reste → CAISSE … → TOTAL CAISSES
 * → Part de … → Solde recette apres remboursement → Dépenses → Bénéfices.
 * Sums and differences are formulas over this sheet; each caisse's total and
 * each apporteur's amount are written as numbers (his went to other sheets).
 */
function ajouterBilan(poser: (ligne: number, cellules: [number, Cellule][], hauteur?: number) => void, depart: number, bilan: BilanGlobal) {
  const souligne: Style = { gras: true, bordures: { bas: 'double' } };
  const montants: Style = { format: 'dinars' };
  const total: Style = { gras: true, format: 'dinars', bordures: { haut: 'thin', bas: 'double' } };
  let r = depart;
  const ligne = (libelle: string, valeur: Cellule['valeur'], style: Style = montants) => {
    poser(r, [[C, cellule(texte(libelle), style === montants ? {} : { gras: true })], [D, cellule(valeur, style)]]);
    return r++;
  };

  poser(r++, [[C, cellule(texte('Alimentation Caisse'), souligne)], [D, cellule(texte('Montant'), souligne)]]);
  const premiereAlim = r;
  for (const a of bilan.alimentation) {
    ligne(a.nom, nb(a.millimes));
  }
  const totalAlim = ligne('Total', calcul(`SUM(D${premiereAlim}:D${Math.max(r - 1, premiereAlim)})`, bilan.totalAlimentationMillimes), total);
  r += 2;

  const premiereDep = r;
  for (const d of bilan.depenses) {
    ligne(`DEPENSES ${d.nom.toUpperCase()}`, nb(d.millimes));
  }
  const totalDep = ligne('TOTAL', calcul(`SUM(D${premiereDep}:D${Math.max(r - 1, premiereDep)})`, bilan.totalDepensesMillimes), total);
  r += 1;

  const reste = ligne('reste', calcul(`D${totalAlim}-D${totalDep}`, bilan.resteMillimes), total);
  if (bilan.caissesAPart.length > 0) {
    const premiere = r;
    for (const p of bilan.caissesAPart) {
      ligne(`CAISSE  ${p.nom.toUpperCase()}`, nb(p.millimes));
    }
    ligne('TOTAL CAISSES', calcul(`D${reste}-SUM(D${premiere}:D${r - 1})`, bilan.totalCaissesMillimes), total);
  }

  if (bilan.associes.length > 0) {
    r += 1;
    const entetes: [number, string][] = [[D, 'Dépenses'], [E, 'Bénéfice'], [F, 'Total'], [G, 'Avances'], [H, 'Part de chacun']];
    poser(r++, entetes.map(([col, libelle]) => [col, cellule(texte(libelle), { gras: true, alignement: 'centre' })]));
    const recette = r + bilan.associes.length + 1;
    const benefices = recette + 4;
    for (const a of bilan.associes) {
      poser(r, [
        [C, cellule(texte(`Part de ${a.nom}`), {})],
        [D, cellule(nb(a.apportMillimes), montants)],
        [E, cellule(calcul(`D${benefices}/${bilan.associes.length}`, a.beneficeMillimes), montants)],
        [F, cellule(calcul(`SUM(D${r}:E${r})`, a.totalMillimes), montants)],
        [G, cellule(undefined, montants)],
        [H, cellule(calcul(`F${r}-G${r}`, a.totalMillimes), montants)],
      ]);
      r += 1;
    }
    r += 1;
    const apports = bilan.associes.map((_, i) => `D${r - 1 - bilan.associes.length + i}`).join('-');
    ligne('Solde recette apres remboursement', calcul(`D${totalAlim}-${apports}`, bilan.recetteApresRemboursementMillimes));
    r += 1;
    const dep = ligne('Dépenses', calcul(`D${totalDep}`, bilan.totalDepensesMillimes));
    r += 1;
    ligne('Bénéfices', calcul(`D${recette}-D${dep}`, bilan.beneficesMillimes), total);
  }
}

/** One caisse's sheet, pure: the layout of his workbook filled with the app's numbers. */
export function feuilleCaisse(nom: string, { caisse, operations, repartition, aujourdhui, bilan }: DonneesCaisse): Feuille {
  const lignes: Feuille['lignes'] = [];
  const poser = (ligne: number, cellules: [number, Cellule][], hauteur?: number) => {
    const rangee: (Cellule | undefined)[] = [];
    for (const [col, contenu] of cellules) {
      rangee[col] = contenu;
    }
    lignes[ligne - 1] = { cellules: rangee, hauteur };
  };

  poser(3, [[B, cellule(texte(titre(caisse.nom)), { gras: true, taille: 14 })]], 18);
  const exporte = `exporté le ${formatDateFr(aujourdhui)}`;
  const periode =
    operations.length > 0
      ? `Du ${formatDateFr(operations[0].date)} au ${formatDateFr(operations[operations.length - 1].date)} · ${exporte}`
      : `Aucune opération · ${exporte}`;
  poser(5, [[E, cellule(texte(periode), { taille: 11 })]]);
  if (caisse.description) {
    poser(6, [[C, cellule(texte(caisse.description), {})]]);
  }

  poser(
    LIGNE_ENTETE,
    ENTETES.map(([col, libelle]) => [
      col,
      cellule(texte(libelle), { gras: true, taille: 14, fond: 'D9D9D9', alignement: 'centre', bordures: bordures(col, 'medium') }),
    ]),
    25.9,
  );

  operations.forEach((operation, index) => {
    const ligne = PREMIERE_LIGNE + index;
    const solde = index === 0 ? `F${ligne}-G${ligne}` : `F${ligne}-G${ligne}+H${ligne - 1}`;
    poser(ligne, [
      [B, cellule({ date: serieExcel(operation.date) }, { format: 'date', alignement: 'centre', bordures: bordures(B) })],
      [C, cellule(texte(operation.designation), { bordures: bordures(C) })],
      [D, cellule(texte(operation.rubriqueNom), { bordures: bordures(D) })],
      [E, cellule(texte(operation.apporteur), { bordures: bordures(E) })],
      [F, cellule(montant(operation.entreeMillimes), { format: 'dinars', bordures: bordures(F) })],
      [G, cellule(montant(operation.depenseMillimes), { format: 'dinars', bordures: bordures(G) })],
      [H, cellule({ formule: solde, resultat: millimesEnDecimal(operation.soldeMillimes) }, { format: 'dinars', gras: true, bordures: bordures(H) })],
      [I, cellule(texte(operation.note), { bordures: bordures(I) })],
    ]);
  });

  const derniere = PREMIERE_LIGNE + operations.length - 1;
  const total = PREMIERE_LIGNE + operations.length;
  const somme = (col: string, millimes: number) =>
    operations.length > 0
      ? { formule: `SUM(${col}${PREMIERE_LIGNE}:${col}${derniere})`, resultat: millimesEnDecimal(millimes) }
      : { nombre: millimesEnDecimal(millimes) };
  const styleTotal = (col: number, format?: 'dinars'): Style => ({ gras: true, format, bordures: bordures(col, 'medium', 'medium') });
  poser(total, [
    [B, cellule(undefined, styleTotal(B))],
    [C, cellule(texte('Total'), styleTotal(C))],
    [D, cellule(undefined, styleTotal(D))],
    [E, cellule(undefined, styleTotal(E))],
    [F, cellule(somme('F', caisse.totalEntreesMillimes), styleTotal(F, 'dinars'))],
    [G, cellule(somme('G', caisse.totalDepensesMillimes), styleTotal(G, 'dinars'))],
    [
      H,
      cellule(
        operations.length > 0
          ? { formule: `F${total}-G${total}`, resultat: millimesEnDecimal(caisse.soldeMillimes) }
          : { nombre: millimesEnDecimal(caisse.soldeMillimes) },
        styleTotal(H, 'dinars'),
      ),
    ],
    [I, cellule(undefined, styleTotal(I))],
  ]);

  if (repartition.length > 0) {
    const entete = total + ECART_REPARTITION + 1;
    const souligne: Style = { gras: true, bordures: { bas: 'double' } };
    poser(entete, [
      [C, cellule(texte('Répartition des dépenses'), souligne)],
      [D, cellule(texte('Montant'), souligne)],
    ]);
    const rubriques = `D${PREMIERE_LIGNE}:D${derniere}`;
    const depenses = `G${PREMIERE_LIGNE}:G${derniere}`;
    repartition.forEach((rubrique, index) => {
      // EXACT, not SUMIFS: no wildcard in a name, and "Électricité" never counts "électricité" too.
      const formule =
        rubrique.nom === null
          ? `SUMPRODUCT((${rubriques}="")*${depenses})`
          : `SUMPRODUCT(EXACT(${rubriques},${guillemets(rubrique.nom)})*${depenses})`;
      poser(entete + 1 + index, [
        [C, cellule(texte(rubrique.nom ?? 'Sans rubrique'), {})],
        [D, cellule({ formule, resultat: millimesEnDecimal(rubrique.totalMillimes) }, { format: 'dinars' })],
      ]);
    });
    const fin = entete + repartition.length;
    const styleFin: Style = { gras: true, taille: 14, bordures: { bas: 'double' } };
    poser(fin + 1, [
      [C, cellule(texte('Total'), styleFin)],
      [
        D,
        cellule(
          { formule: `SUM(D${entete + 1}:D${fin})`, resultat: millimesEnDecimal(caisse.totalDepensesMillimes) },
          { ...styleFin, format: 'dinars' },
        ),
      ],
    ]);
  }

  if (bilan) {
    ajouterBilan(poser, lignes.length + ECART_REPARTITION + 1, bilan);
  }

  return { nom, largeurs: LARGEURS, lignes, impression: { lignesTitres: [LIGNE_ENTETE, LIGNE_ENTETE] } };
}

/** What the given caisses hold (in the Caisses tab's order), for the Excel workbook and the PDF alike. */
export async function donneesCaisses(db: Db, caisseIds: number[], aujourdhui: string): Promise<DonneesCaisse[]> {
  const caisses = (await listCaisses(db)).filter((caisse) => caisseIds.includes(caisse.id));
  if (caisses.length === 0) {
    throw new DomainError("Aucune caisse à exporter : elle a peut-être été supprimée entre-temps.");
  }
  const donnees: DonneesCaisse[] = [];
  for (const caisse of caisses) {
    donnees.push({
      caisse,
      operations: await listTransactions(db, caisse.id),
      repartition: await getDepensesParRubrique(db, caisse.id),
      aujourdhui,
      bilan: caisse.globale ? await getBilanGlobal(db, caisse.id) : null,
    });
  }
  return donnees;
}

/** The workbook of the given caisses (one sheet each, in the Caisses tab's order), as .xlsx bytes. */
export async function classeurCaisses(
  db: Db,
  caisseIds: number[],
  { aujourdhui, cree }: { aujourdhui: string; cree: Date },
): Promise<Uint8Array> {
  const donnees = await donneesCaisses(db, caisseIds, aujourdhui);
  const noms = nomsFeuilles(donnees.map(({ caisse }) => caisse.nom));
  return ecrireClasseur(
    donnees.map((d, index) => feuilleCaisse(noms[index], d)),
    { cree },
  );
}

/** For the self-check: the column letters of the solde and the first data row. */
export const DISPOSITION = { colonneSolde: colonne(H), premiereLigne: PREMIERE_LIGNE };
