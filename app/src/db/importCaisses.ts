import { createCaisse } from './caisses';
import { DomainError } from './errors';
import { createRubrique, listRubriques, trouverRubrique, type Rubrique, type Sens } from './rubriques';
import { findDefaultRubrique, normalizeLabel } from './seed/rubriques';
import { insertTransaction } from './transactions';
import type { Db } from './types';

// Writing the operations of his old Excel caisses (features/import reads the
// file). Everything in one transaction: a problem anywhere writes nothing.
// Rubriques are matched by name and old spelling (trouverRubrique), the
// missing ones created once; an operation already in the target caisse (same
// day, désignation and amounts) is not written twice, so importing the same
// sheet again adds only what is new.

export interface LigneImport {
  /** Row of the sheet, for the preview. */
  ligneExcel: number;
  date: string;
  designation: string;
  /** As typed in the sheet. */
  rubrique: string | null;
  entreeMillimes: number;
  depenseMillimes: number;
  apporteur: string | null;
  note: string | null;
}

export type CibleImport = { type: 'nouvelle'; nom: string } | { type: 'existante'; caisseId: number };

export interface FeuilleAImporter {
  cible: CibleImport;
  lignes: LigneImport[];
}

export interface PlanFeuille {
  /** Operations to write, in the sheet's order. */
  aEcrire: LigneImport[];
  /** Already in the target caisse: not written again. */
  doublons: number;
  /** Rubriques of the sheet that exist, by their name in the app. */
  rubriquesTrouvees: string[];
  /** Rubriques to create (their name in the app). */
  rubriquesNouvelles: string[];
}

export interface ResultatImport {
  caisses: { caisseId: number; nom: string; nbImportees: number; nbDoublons: number }[];
}

type Resolution = { type: 'existante'; rubrique: Rubrique } | { type: 'nouvelle'; nom: string };

const cleDoublon = (ligne: { date: string; designation: string; entreeMillimes: number; depenseMillimes: number }) =>
  `${ligne.date}|${normalizeLabel(ligne.designation)}|${ligne.entreeMillimes}|${ligne.depenseMillimes}`;

/** A new rubrique's name: the default's when it is one he deleted, else as typed, capitalised. */
function nomNouvelle(libelle: string): string {
  const propre = libelle.replace(/\s+/g, ' ').trim();
  return findDefaultRubrique(propre)?.nom ?? propre[0].toLocaleUpperCase('fr') + propre.slice(1);
}

interface Plan {
  feuilles: PlanFeuille[];
  /** Per sheet: rubrique label (normalized) → resolution. */
  resolutions: Map<string, Resolution>[];
  /** New rubriques by normalized name, with the sides they are used on. */
  nouvelles: Map<string, { nom: string; entree: boolean; depense: boolean }>;
  /** Existing rubriques used on a side they are not for. */
  aElargir: Set<number>;
}

async function planifier(db: Db, feuilles: FeuilleAImporter[]): Promise<Plan> {
  const nouvelles = new Map<string, { nom: string; entree: boolean; depense: boolean }>();
  const aElargir = new Set<number>();
  /** Target → operations already there (or written by an earlier sheet), by key. */
  const presentes = new Map<string, Map<string, number>>();
  const plans: PlanFeuille[] = [];
  const resolutions: Map<string, Resolution>[] = [];

  for (const feuille of feuilles) {
    const caisseId = feuille.cible.type === 'existante' ? feuille.cible.caisseId : undefined;
    if (caisseId !== undefined && !(await db.getFirstAsync('SELECT id FROM caisses WHERE id = ?', [caisseId]))) {
      throw new DomainError("Une des caisses choisies n'existe plus. Rien n'a été importé.");
    }
    const cible = caisseId !== undefined ? `id:${caisseId}` : `nom:${normalizeLabel(feuille.cible.type === 'nouvelle' ? feuille.cible.nom : '')}`;
    let compte = presentes.get(cible);
    if (!compte) {
      compte = new Map();
      if (caisseId !== undefined) {
        const existantes = await db.getAllAsync<{ date: string; designation: string; entreeMillimes: number; depenseMillimes: number }>(
          `SELECT date, designation, entree_millimes AS entreeMillimes, depense_millimes AS depenseMillimes
             FROM transactions WHERE caisse_id = ?`,
          [caisseId],
        );
        for (const ligne of existantes) {
          compte.set(cleDoublon(ligne), (compte.get(cleDoublon(ligne)) ?? 0) + 1);
        }
      }
      presentes.set(cible, compte);
    }

    const rubriques = await listRubriques(db, { caisseId });
    const resolution = new Map<string, Resolution>();
    const trouvees = new Set<string>();
    const aCreer = new Set<string>();
    const aEcrire: LigneImport[] = [];
    let doublons = 0;
    for (const ligne of feuille.lignes) {
      const cle = cleDoublon(ligne);
      const deja = compte.get(cle) ?? 0;
      if (deja > 0) {
        compte.set(cle, deja - 1);
        doublons += 1;
        continue;
      }
      aEcrire.push(ligne);
      if (!ligne.rubrique) {
        continue;
      }
      const libelle = normalizeLabel(ligne.rubrique);
      let resolue = resolution.get(libelle);
      if (!resolue) {
        const existante = trouverRubrique(rubriques, ligne.rubrique);
        resolue = existante ? { type: 'existante', rubrique: existante } : { type: 'nouvelle', nom: nomNouvelle(ligne.rubrique) };
        resolution.set(libelle, resolue);
      }
      const entree = ligne.entreeMillimes > 0;
      if (resolue.type === 'existante') {
        trouvees.add(resolue.rubrique.nom);
        if (resolue.rubrique.sens !== 'les_deux' && resolue.rubrique.sens !== (entree ? 'entree' : 'depense')) {
          aElargir.add(resolue.rubrique.id);
        }
      } else {
        const cleNom = normalizeLabel(resolue.nom);
        const nouvelle = nouvelles.get(cleNom) ?? { nom: resolue.nom, entree: false, depense: false };
        nouvelle[entree ? 'entree' : 'depense'] = true;
        nouvelles.set(cleNom, nouvelle);
        aCreer.add(nouvelles.get(cleNom)!.nom);
      }
    }
    // Only what was in the caisse before the import counts as already there:
    // two sheets going to the same caisse both write their rows.
    plans.push({
      aEcrire,
      doublons,
      rubriquesTrouvees: [...trouvees].sort((a, b) => a.localeCompare(b, 'fr')),
      rubriquesNouvelles: [...aCreer].sort((a, b) => a.localeCompare(b, 'fr')),
    });
    resolutions.push(resolution);
  }
  return { feuilles: plans, resolutions, nouvelles, aElargir };
}

/** What the import would do, sheet by sheet, without writing anything. */
export async function apercuImport(db: Db, feuilles: FeuilleAImporter[]): Promise<PlanFeuille[]> {
  return (await planifier(db, feuilles)).feuilles;
}

/** Writes the sheets: new caisses, missing rubriques, then the operations. All or nothing. */
export async function importerCaisses(db: Db, feuilles: FeuilleAImporter[]): Promise<ResultatImport> {
  const resultat: ResultatImport = { caisses: [] };
  await db.withTransactionAsync(async () => {
    const plan = await planifier(db, feuilles);
    const creees = new Map<string, number>();
    for (const [cle, nouvelle] of plan.nouvelles) {
      const sens: Sens = nouvelle.entree && nouvelle.depense ? 'les_deux' : nouvelle.entree ? 'entree' : 'depense';
      creees.set(cle, await createRubrique(db, { nom: nouvelle.nom, sens }));
    }
    for (const id of plan.aElargir) {
      await db.runAsync("UPDATE rubriques SET sens = 'les_deux' WHERE id = ?", [id]);
    }
    const caissesCreees = new Map<string, number>();
    for (const [index, feuille] of feuilles.entries()) {
      const { aEcrire, doublons } = plan.feuilles[index];
      let caisseId: number;
      if (feuille.cible.type === 'existante') {
        caisseId = feuille.cible.caisseId;
      } else {
        const cle = normalizeLabel(feuille.cible.nom);
        caisseId = caissesCreees.get(cle) ?? (await createCaisse(db, { nom: feuille.cible.nom }));
        caissesCreees.set(cle, caisseId);
      }
      for (const ligne of aEcrire) {
        const resolue = ligne.rubrique ? plan.resolutions[index].get(normalizeLabel(ligne.rubrique)) : undefined;
        const rubriqueId =
          resolue === undefined ? null : resolue.type === 'existante' ? resolue.rubrique.id : creees.get(normalizeLabel(resolue.nom))!;
        // History: R28's rule (entrées only in the global caisse) does not apply to what he already wrote.
        await insertTransaction(db, caisseId, {
          date: ligne.date,
          designation: ligne.designation,
          rubriqueId,
          entreeMillimes: ligne.entreeMillimes,
          depenseMillimes: ligne.depenseMillimes,
          apporteur: ligne.apporteur,
          note: ligne.note,
        });
      }
      const nom = (await db.getFirstAsync<{ nom: string }>('SELECT nom FROM caisses WHERE id = ?', [caisseId]))?.nom ?? '';
      resultat.caisses.push({ caisseId, nom, nbImportees: aEcrire.length, nbDoublons: doublons });
    }
  });
  return resultat;
}
