import { listCaisses } from './caisses';
import { normalizeLabel } from './seed/rubriques';
import type { Db } from './types';
import { getAssocies } from './parametres';

// The analysis at the foot of his `Caisse` sheet ("Alimentation caisse"),
// computed from the phone's data, never stored:
//   Alimentation caisse      what each apporteur put in (his SUMIFS by name)
//   DEPENSES <project>       each project caisse's dépenses, then their TOTAL
//   reste                    alimentation − dépenses
//   CAISSE SGR / SICEB       the caisses "à part", paid from the same cash
//   TOTAL CAISSES            reste − the caisses à part
//   Part de chacun           the partners: what each put in plus half (÷ n)
//                            of the bénéfice = recette after reimbursing the
//                            partners − dépenses
// Amounts are whole millimes; a split that does not divide gives the odd
// millimes to the first partner, so the parts always add up to the bénéfice.

export interface LigneBilan {
  nom: string;
  millimes: number;
}

export interface PartAssocie {
  nom: string;
  /** What he put in (the "Dépenses" column of his table). */
  apportMillimes: number;
  beneficeMillimes: number;
  totalMillimes: number;
}

export interface BilanGlobal {
  caisseId: number;
  caisseNom: string;
  alimentation: LigneBilan[];
  totalAlimentationMillimes: number;
  depenses: LigneBilan[];
  totalDepensesMillimes: number;
  resteMillimes: number;
  caissesAPart: LigneBilan[];
  /** reste − the caisses à part. */
  totalCaissesMillimes: number;
  associes: PartAssocie[];
  /** Alimentation − what the partners put in: the money to share. */
  recetteApresRemboursementMillimes: number;
  beneficesMillimes: number;
}

const SANS_APPORTEUR = 'Sans apporteur';

/** Whether an apporteur typed "amine" is the partner "Amine Chtourou" (one is the start of the other). */
function memePersonne(apporteur: string, associe: string): boolean {
  const a = normalizeLabel(apporteur);
  const b = normalizeLabel(associe);
  return a !== '' && (b.startsWith(a) || a.startsWith(b));
}

/** The analysis of one global caisse (the first one without `globaleId`), or null when there is none. */
export async function getBilanGlobal(db: Db, globaleId?: number): Promise<BilanGlobal | null> {
  const caisses = await listCaisses(db);
  const globale = caisses.find((c) => c.globale && (globaleId === undefined || c.id === globaleId));
  if (!globale) {
    return null;
  }
  const lignes = await db.getAllAsync<{ apporteur: string | null; total: number }>(
    // His SUMIFS read the Désignation ("association", "amine"): an entrée with no apporteur is counted under it.
    `SELECT ifnull(nullif(trim(apporteur), ''), trim(designation)) AS apporteur, SUM(entree_millimes) AS total FROM transactions
      WHERE caisse_id = ? AND entree_millimes > 0 GROUP BY 1`,
    [globale.id],
  );
  // One line per person whatever the case or spelling ("Amine", "amine ").
  const parPersonne = new Map<string, LigneBilan>();
  for (const ligne of lignes) {
    const nom = ligne.apporteur?.trim() || SANS_APPORTEUR;
    const cle = normalizeLabel(nom);
    const existante = parPersonne.get(cle);
    parPersonne.set(cle, { nom: existante?.nom ?? nom, millimes: (existante?.millimes ?? 0) + ligne.total });
  }
  const alimentation = [...parPersonne.values()].sort((a, b) => b.millimes - a.millimes || a.nom.localeCompare(b.nom, 'fr'));
  const totalAlimentationMillimes = alimentation.reduce((somme, l) => somme + l.millimes, 0);

  // Only the caisses that fall under this global caisse count in its bilan.
  const autres = caisses.filter((c) => c.groupeId === globale.id);
  const depenses = autres.filter((c) => !c.aPart).map((c) => ({ nom: c.nom, millimes: -c.soldeMillimes }));
  const caissesAPart = autres.filter((c) => c.aPart).map((c) => ({ nom: c.nom, millimes: -c.soldeMillimes }));
  const totalDepensesMillimes = depenses.reduce((somme, l) => somme + l.millimes, 0);
  const resteMillimes = totalAlimentationMillimes - totalDepensesMillimes;
  const totalCaissesMillimes = caissesAPart.reduce((reste, l) => reste - l.millimes, resteMillimes);

  const noms = await getAssocies(db);
  const apports = noms.map((nom) => alimentation.filter((l) => memePersonne(l.nom, nom)).reduce((somme, l) => somme + l.millimes, 0));
  const recetteApresRemboursementMillimes = totalAlimentationMillimes - apports.reduce((somme, a) => somme + a, 0);
  const beneficesMillimes = recetteApresRemboursementMillimes - totalDepensesMillimes;
  const associes: PartAssocie[] = noms.map((nom, i) => {
    const part = Math.trunc(beneficesMillimes / noms.length);
    const beneficeMillimes = i === 0 ? beneficesMillimes - part * (noms.length - 1) : part;
    return { nom, apportMillimes: apports[i], beneficeMillimes, totalMillimes: apports[i] + beneficeMillimes };
  });

  return {
    caisseId: globale.id,
    caisseNom: globale.nom,
    alimentation,
    totalAlimentationMillimes,
    depenses,
    totalDepensesMillimes,
    resteMillimes,
    caissesAPart,
    totalCaissesMillimes,
    associes,
    recetteApresRemboursementMillimes,
    beneficesMillimes,
  };
}
