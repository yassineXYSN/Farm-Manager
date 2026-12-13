import { insertApprovisionnement, listApprovisionnements, type SourceAppro } from './approvisionnement';
import { normalizeLabel } from './seed/rubriques';
import type { Db } from './types';

// Writing the purchases of an approvisionnement workbook (features/
// approvisionnement reads the file). One transaction: a problem anywhere
// writes nothing. A purchase already on the phone (same source, day, article,
// valeur and bon de livraison) is not written twice, so importing an updated
// workbook adds only what is new. Every imported row is history already paid
// (comptant, no credit, supplier optional), as before R27; a caisse written in
// the workbook is ignored: an achat is no longer linked to a caisse.

export interface LigneAppro {
  /** Row of the sheet, for the preview. */
  ligneExcel: number;
  source: SourceAppro;
  date: string;
  produit: string;
  valeurMillimes: number;
  fournisseur: string | null;
  numBonLivraison: string | null;
}

export interface PlanAppro {
  aEcrire: LigneAppro[];
  /** Already on the phone: not written again. */
  doublons: number;
}

export interface ResultatImportAppro {
  nbImportes: number;
  nbDoublons: number;
}

const cle = normalizeLabel;
const cleLigne = (l: { source: string; date: string; produit: string; valeurMillimes: number; numBonLivraison: string | null }) =>
  `${l.source}|${l.date}|${cle(l.produit)}|${l.valeurMillimes}|${cle(l.numBonLivraison ?? '')}`;

async function planifier(db: Db, lignes: LigneAppro[]) {
  const presents = new Map<string, number>();
  for (const source of ['interne', 'externe'] as SourceAppro[]) {
    for (const a of await listApprovisionnements(db, source)) {
      presents.set(cleLigne(a), (presents.get(cleLigne(a)) ?? 0) + 1);
    }
  }
  const aEcrire: LigneAppro[] = [];
  let doublons = 0;
  for (const ligne of lignes) {
    const deja = presents.get(cleLigne(ligne)) ?? 0;
    if (deja > 0) {
      presents.set(cleLigne(ligne), deja - 1);
      doublons += 1;
      continue;
    }
    aEcrire.push(ligne);
  }
  return { aEcrire, doublons };
}

/** What the import would do against the phone's data now, without writing anything. */
export async function apercuImportAppro(db: Db, lignes: LigneAppro[]): Promise<PlanAppro> {
  return planifier(db, lignes);
}

/** Writes the purchases. All or nothing. */
export async function importerAppro(db: Db, lignes: LigneAppro[]): Promise<ResultatImportAppro> {
  let resultat: ResultatImportAppro = { nbImportes: 0, nbDoublons: 0 };
  await db.withTransactionAsync(async () => {
    const plan = await planifier(db, lignes);
    for (const ligne of plan.aEcrire) {
      await insertApprovisionnement(
        db,
        {
          source: ligne.source,
          date: ligne.date,
          produit: ligne.produit,
          valeurMillimes: ligne.valeurMillimes,
          numBonLivraison: ligne.numBonLivraison,
          fournisseurNom: ligne.fournisseur,
        },
        0,
      );
    }
    resultat = { nbImportes: plan.aEcrire.length, nbDoublons: plan.doublons };
  });
  return resultat;
}
