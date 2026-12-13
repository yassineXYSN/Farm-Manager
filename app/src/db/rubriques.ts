import { DomainError } from './errors';
import { DEFAULT_RUBRIQUES, findDefaultRubrique, normalizeLabel, type Sens } from './seed/rubriques';
import type { Db } from './types';
import { nowIso, requiredText } from './validate';

export type { Sens };

export interface Rubrique {
  id: number;
  nom: string;
  sens: Sens;
  /** null = available in every caisse */
  caisseId: number | null;
}

export interface RubriqueAvecUsage extends Rubrique {
  nbOperations: number;
}

// SQLite would sort "Électricité" after "Zakat"; compare without accents instead.
const byNom = (a: { nom: string }, b: { nom: string }) => normalizeLabel(a.nom).localeCompare(normalizeLabel(b.nom));

export interface RubriqueFilter {
  /** Also include the rubriques specific to this caisse. */
  caisseId?: number;
  /** Only rubriques usable for this kind of entry (two-way ones always match). */
  sens?: 'entree' | 'depense';
}

export async function listRubriques(db: Db, { caisseId, sens }: RubriqueFilter = {}): Promise<Rubrique[]> {
  const rows = await db.getAllAsync<Rubrique>(
    `SELECT id, nom, sens, caisse_id AS caisseId
       FROM rubriques
      WHERE (caisse_id IS NULL OR caisse_id = ?)
        AND (? IS NULL OR sens = ? OR sens = 'les_deux')`,
    [caisseId ?? null, sens ?? null, sens ?? null],
  );
  return rows.sort(byNom);
}

/** Every rubrique, with how many entries use it (for the Rubriques screen). */
export async function listRubriquesAvecUsage(db: Db): Promise<RubriqueAvecUsage[]> {
  const rows = await db.getAllAsync<RubriqueAvecUsage>(
    `SELECT r.id, r.nom, r.sens, r.caisse_id AS caisseId, COUNT(t.id) AS nbOperations
       FROM rubriques r
       LEFT JOIN transactions t ON t.rubrique_id = r.id
      GROUP BY r.id`,
    [],
  );
  return rows.sort(byNom);
}

async function assertNameFree(db: Db, nom: string, caisseId: number | null, exceptId: number | null) {
  // A global rubrique must not clash with any other; a caisse's own one with
  // the globals and that caisse's others.
  const clash = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM rubriques
      WHERE nom = ? COLLATE NOCASE
        AND (? IS NULL OR caisse_id IS NULL OR caisse_id = ?)
        AND id IS NOT ?`,
    [nom, caisseId, caisseId, exceptId],
  );
  if (clash) {
    throw new DomainError(`La rubrique « ${nom} » existe déjà.`);
  }
}

export async function createRubrique(
  db: Db,
  input: { nom: string; sens: Sens; caisseId?: number | null },
): Promise<number> {
  const nom = requiredText(input.nom, 'Donnez un nom à la rubrique.');
  const caisseId = input.caisseId ?? null;
  await assertNameFree(db, nom, caisseId, null);
  const { lastInsertRowId } = await db.runAsync(
    'INSERT INTO rubriques (nom, sens, caisse_id, created_at) VALUES (?, ?, ?, ?)',
    [nom, input.sens, caisseId, nowIso()],
  );
  return lastInsertRowId;
}

export async function renameRubrique(db: Db, id: number, nouveauNom: string): Promise<void> {
  const nom = requiredText(nouveauNom, 'Donnez un nom à la rubrique.');
  const current = await db.getFirstAsync<{ caisseId: number | null }>(
    'SELECT caisse_id AS caisseId FROM rubriques WHERE id = ?',
    [id],
  );
  if (!current) {
    throw new Error(`rubrique ${id} not found`);
  }
  await assertNameFree(db, nom, current.caisseId, id);
  await db.runAsync('UPDATE rubriques SET nom = ? WHERE id = ?', [nom, id]);
}

async function getRubrique(db: Db, id: number): Promise<Rubrique> {
  const rubrique = await db.getFirstAsync<Rubrique>(
    'SELECT id, nom, sens, caisse_id AS caisseId FROM rubriques WHERE id = ?',
    [id],
  );
  if (!rubrique) {
    throw new Error(`rubrique ${id} not found`);
  }
  return rubrique;
}

/**
 * Moves every entry of `fromId` to `intoId`, then deletes `fromId`. The
 * target becomes two-way if the two were on different sides. Returns the
 * number of entries moved.
 */
export async function mergeRubrique(db: Db, fromId: number, intoId: number): Promise<number> {
  if (fromId === intoId) {
    throw new DomainError('Choisissez une autre rubrique.');
  }
  let moved = 0;
  await db.withTransactionAsync(async () => {
    const from = await getRubrique(db, fromId);
    const into = await getRubrique(db, intoId);
    // A caisse's own rubrique must never end up on another caisse's entries.
    if (into.caisseId !== null && into.caisseId !== from.caisseId) {
      throw new DomainError(`La rubrique « ${into.nom} » est propre à une autre caisse.`);
    }
    const sens: Sens = from.sens === into.sens ? into.sens : 'les_deux';
    ({ changes: moved } = await db.runAsync('UPDATE transactions SET rubrique_id = ? WHERE rubrique_id = ?', [
      intoId,
      fromId,
    ]));
    await db.runAsync('UPDATE rubriques SET sens = ? WHERE id = ?', [sens, intoId]);
    await db.runAsync('DELETE FROM rubriques WHERE id = ?', [fromId]);
  });
  return moved;
}

/**
 * The rubrique a label means: the same name whatever the case, accents or
 * stray spaces, or a spelling the default rubriques list as a variant
 * ("manœuvres" → Manœuvre, "Gasoil" → Mazout). With `motEntier`, also a
 * rubrique named by a whole word of the label, the longest name first
 * ("Engrais NPK 20 sacs" → Engrais). Undefined when nothing fits.
 */
export function trouverRubrique<R extends { nom: string }>(
  rubriques: R[],
  libelle: string,
  { motEntier = false }: { motEntier?: boolean } = {},
): R | undefined {
  const cherche = normalizeLabel(libelle);
  if (!cherche) {
    return undefined;
  }
  const exacte = rubriques.find((rubrique) => normalizeLabel(rubrique.nom) === cherche);
  if (exacte) {
    return exacte;
  }
  const parDefaut = findDefaultRubrique(libelle);
  const variante = parDefaut && rubriques.find((rubrique) => normalizeLabel(rubrique.nom) === normalizeLabel(parDefaut.nom));
  if (variante || !motEntier) {
    return variante;
  }
  const mots = ` ${cherche} `;
  // Each rubrique by its name and its default's other spellings, longest first.
  const orthographes = rubriques.flatMap((rubrique) => {
    const nom = normalizeLabel(rubrique.nom);
    const variantes = DEFAULT_RUBRIQUES.find((defaut) => normalizeLabel(defaut.nom) === nom)?.variantes ?? [];
    return [nom, ...variantes.map(normalizeLabel)].map((orthographe) => ({ rubrique, orthographe }));
  });
  return orthographes
    .sort((a, b) => b.orthographe.length - a.orthographe.length)
    .find(({ orthographe }) => mots.includes(` ${orthographe} `))?.rubrique;
}

/** The rubrique old purchases' dépenses were filed under (R20); no longer used by the data layer (R27). */
export const RUBRIQUE_APPROVISIONNEMENT = 'Approvisionnement';

/** Name of the rubrique a payment to an employee gets in a caisse (his word for day labour). */
export const RUBRIQUE_SALAIRES = 'Manœuvre';

/** The rubrique for a payment to an employee: his Manœuvre (whatever its case or accents), created if he deleted it. */
export async function rubriquePourSalaire(db: Db, caisseId: number): Promise<number> {
  const trouvee = trouverRubrique(await listRubriques(db, { caisseId, sens: 'depense' }), RUBRIQUE_SALAIRES);
  if (trouvee) {
    return trouvee.id;
  }
  const existante = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM rubriques WHERE nom = ? COLLATE NOCASE AND caisse_id IS NULL',
    [RUBRIQUE_SALAIRES],
  );
  return existante ? existante.id : createRubrique(db, { nom: RUBRIQUE_SALAIRES, sens: 'depense' });
}

/**
 * Deletes the rubrique. Its entries are kept, "sans rubrique": a rubrique is
 * a label on money records, never a container of them. Returns how many.
 */
export async function deleteRubrique(db: Db, id: number): Promise<number> {
  let unassigned = 0;
  await db.withTransactionAsync(async () => {
    ({ changes: unassigned } = await db.runAsync('UPDATE transactions SET rubrique_id = NULL WHERE rubrique_id = ?', [
      id,
    ]));
    await db.runAsync('DELETE FROM rubriques WHERE id = ?', [id]);
  });
  return unassigned;
}
