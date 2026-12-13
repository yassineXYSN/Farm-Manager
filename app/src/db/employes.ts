import { DomainError } from './errors';
import { rubriquePourSalaire } from './rubriques';
import type { Db } from './types';
import { assertIsoDate, assertMillimes, nowIso, optionalText, requiredText } from './validate';

// Personnel: employees, their daily attendance (pointage) and what is paid to
// them. What an employee is owed is never stored: it is what the pointages
// earned minus what the versements paid, so a correction anywhere recomputes
// it. A pointage counts in half days and keeps the day rate of the moment
// (migration 7); absent = no pointage. All sums are whole millimes. A
// versement paid from a caisse is also a dépense there (rubrique Manœuvre),
// kept in step with it like a purchase's (R20, migration 8).

/** 0 = absent, 1 = demi-journée, 2 = journée. */
export type Presence = 0 | 1 | 2;

export type TypeVersement = 'salaire' | 'avance';

export interface EmployeInput {
  nom: string;
  telephone?: string | null;
  poste?: string | null;
  salaireJourMillimes: number;
  actif?: boolean;
  note?: string | null;
}

export interface Employe {
  id: number;
  nom: string;
  telephone: string | null;
  poste: string | null;
  salaireJourMillimes: number;
  actif: boolean;
  note: string | null;
}

export interface EmployeResume extends Employe {
  /** Days worked, in half days. */
  demiJournees: number;
  gagneMillimes: number;
  verseMillimes: number;
  /** What he is still owed; negative when he has had more than he earned (an avance). */
  resteMillimes: number;
  nbVersements: number;
}

export interface PointageJour {
  employeId: number;
  nom: string;
  poste: string | null;
  /** The rate of that day: the one it was recorded at, else the employee's current one. */
  tauxMillimes: number;
  demi: Presence;
}

export interface PointageMois {
  date: string;
  demi: 1 | 2;
  tauxMillimes: number;
}

export interface VersementInput {
  date: string;
  type: TypeVersement;
  montantMillimes: number;
  note?: string | null;
  /** The caisse it was paid from: its amount is then a dépense there, kept in step with the payment. */
  caisseId?: number | null;
}

export interface Versement {
  id: number;
  employeId: number;
  date: string;
  type: TypeVersement;
  montantMillimes: number;
  note: string | null;
  caisseId: number | null;
  caisseNom: string | null;
}

/** Earned by pointages whose rate × half days add up to `sommeTauxDemi`, rounded to the millime. */
export const gagne = (sommeTauxDemi: number) => Math.floor((sommeTauxDemi + 1) / 2);

// --- Employees ---

async function validerEmploye(db: Db, input: EmployeInput, exceptId: number | null) {
  const nom = requiredText(input.nom, "Donnez un nom à l'employé.");
  assertMillimes(input.salaireJourMillimes, 'salaireJourMillimes');
  const clash = await db.getFirstAsync<{ id: number }>('SELECT id FROM employes WHERE nom = ? COLLATE NOCASE AND id IS NOT ?', [nom, exceptId]);
  if (clash) {
    throw new DomainError(`Un employé « ${nom} » existe déjà.`);
  }
  return {
    nom,
    telephone: optionalText(input.telephone),
    poste: optionalText(input.poste),
    actif: input.actif === false ? 0 : 1,
    note: optionalText(input.note),
  };
}

export async function createEmploye(db: Db, input: EmployeInput): Promise<number> {
  const { nom, telephone, poste, actif, note } = await validerEmploye(db, input, null);
  const { lastInsertRowId } = await db.runAsync(
    'INSERT INTO employes (nom, telephone, poste, salaire_jour_millimes, actif, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [nom, telephone, poste, input.salaireJourMillimes, actif, note, nowIso()],
  );
  return lastInsertRowId;
}

/** A new day rate applies from the next pointage: the days already recorded keep theirs. */
export async function updateEmploye(db: Db, id: number, input: EmployeInput): Promise<void> {
  const { nom, telephone, poste, actif, note } = await validerEmploye(db, input, id);
  await db.runAsync(
    'UPDATE employes SET nom = ?, telephone = ?, poste = ?, salaire_jour_millimes = ?, actif = ?, note = ? WHERE id = ?',
    [nom, telephone, poste, input.salaireJourMillimes, actif, note, id],
  );
  // His name is in the dépenses of his payments.
  await db.runAsync(
    `UPDATE transactions SET designation = ${DESIGNATION}
      WHERE versement_id IN (SELECT id FROM versements_employe WHERE employe_id = ?)`,
    [id],
  );
}

/** Deletes the employee with his pointages and versements. Irreversible: the screen confirms first. */
export async function deleteEmploye(db: Db, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM transactions WHERE versement_id IN (SELECT id FROM versements_employe WHERE employe_id = ?)', [id]);
    await db.runAsync('DELETE FROM pointages WHERE employe_id = ?', [id]);
    await db.runAsync('DELETE FROM versements_employe WHERE employe_id = ?', [id]);
    await db.runAsync('DELETE FROM employes WHERE id = ?', [id]);
  });
}

const RESUME = (where: string) => `
  SELECT e.id, e.nom, e.telephone, e.poste, e.salaire_jour_millimes AS salaireJourMillimes, e.actif, e.note,
         ifnull((SELECT SUM(demi_journees) FROM pointages WHERE employe_id = e.id), 0) AS demiJournees,
         ifnull((SELECT SUM(taux_millimes * demi_journees) FROM pointages WHERE employe_id = e.id), 0) AS sommeTauxDemi,
         ifnull((SELECT SUM(montant_millimes) FROM versements_employe WHERE employe_id = e.id), 0) AS verseMillimes,
         (SELECT COUNT(*) FROM versements_employe WHERE employe_id = e.id) AS nbVersements
    FROM employes e
   ${where}`;

type LigneResume = Omit<EmployeResume, 'actif' | 'gagneMillimes' | 'resteMillimes'> & { actif: number; sommeTauxDemi: number };

function enResume({ sommeTauxDemi, actif, ...ligne }: LigneResume): EmployeResume {
  const gagneMillimes = gagne(sommeTauxDemi);
  return { ...ligne, actif: actif === 1, gagneMillimes, resteMillimes: gagneMillimes - ligne.verseMillimes };
}

/** Active employees first, then by name. */
export async function listEmployes(db: Db): Promise<EmployeResume[]> {
  const lignes = (await db.getAllAsync<LigneResume>(RESUME(''), [])).map(enResume);
  return lignes.sort((a, b) => Number(b.actif) - Number(a.actif) || a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));
}

export async function getEmploye(db: Db, id: number): Promise<EmployeResume | null> {
  const ligne = await db.getFirstAsync<LigneResume>(RESUME('WHERE e.id = ?'), [id]);
  return ligne ? enResume(ligne) : null;
}

// --- Pointage ---

/** The day's attendance: every active employee (and anyone recorded that day), absent = 0. */
export async function listPointagesDuJour(db: Db, date: string): Promise<PointageJour[]> {
  assertIsoDate(date);
  const lignes = await db.getAllAsync<PointageJour>(
    `SELECT e.id AS employeId, e.nom, e.poste, ifnull(p.taux_millimes, e.salaire_jour_millimes) AS tauxMillimes,
            ifnull(p.demi_journees, 0) AS demi
       FROM employes e
       LEFT JOIN pointages p ON p.employe_id = e.id AND p.date = ?
      WHERE e.actif = 1 OR p.id IS NOT NULL`,
    [date],
  );
  return lignes.sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));
}

/** Sets the employee's presence on a day; a day already recorded keeps the rate it was recorded at. */
export async function setPointage(db: Db, employeId: number, date: string, demi: Presence): Promise<void> {
  assertIsoDate(date);
  if (demi === 0) {
    await db.runAsync('DELETE FROM pointages WHERE employe_id = ? AND date = ?', [employeId, date]);
    return;
  }
  await db.runAsync(
    `INSERT INTO pointages (employe_id, date, demi_journees, taux_millimes)
     SELECT id, ?, ?, salaire_jour_millimes FROM employes WHERE id = ?
     ON CONFLICT (employe_id, date) DO UPDATE SET demi_journees = excluded.demi_journees`,
    [date, demi, employeId],
  );
}

/** A full day for every active employee not yet recorded that day; returns how many were added. */
export async function pointerTous(db: Db, date: string): Promise<number> {
  assertIsoDate(date);
  const { changes } = await db.runAsync(
    `INSERT INTO pointages (employe_id, date, demi_journees, taux_millimes)
     SELECT id, ?, 2, salaire_jour_millimes FROM employes WHERE actif = 1
     ON CONFLICT (employe_id, date) DO NOTHING`,
    [date],
  );
  return changes;
}

/** One employee's pointages in a month ('YYYY-MM'), oldest first. */
export async function listPointagesMois(db: Db, employeId: number, mois: string): Promise<PointageMois[]> {
  return db.getAllAsync<PointageMois>(
    `SELECT date, demi_journees AS demi, taux_millimes AS tauxMillimes
       FROM pointages WHERE employe_id = ? AND substr(date, 1, 7) = ? ORDER BY date`,
    [employeId, mois],
  );
}

// --- Versements ---

/** A payment's dépense in its caisse reads "Salaire — Ali" / "Avance — Ali". */
const DESIGNATION = `(SELECT CASE v.type WHEN 'avance' THEN 'Avance' ELSE 'Salaire' END || ' — ' || e.nom
    FROM versements_employe v JOIN employes e ON e.id = v.employe_id WHERE v.id = transactions.versement_id)`;

async function validerVersement(db: Db, input: VersementInput) {
  assertIsoDate(input.date);
  assertMillimes(input.montantMillimes, 'montantMillimes');
  if (input.montantMillimes === 0) {
    throw new DomainError('Entrez un montant supérieur à zéro.');
  }
  const caisseId = input.caisseId ?? null;
  if (caisseId !== null && !(await db.getFirstAsync('SELECT id FROM caisses WHERE id = ?', [caisseId]))) {
    throw new DomainError("Cette caisse n'existe plus : choisissez-en une autre.");
  }
  return { note: optionalText(input.note), caisseId };
}

/**
 * The payment's dépense in its caisse: written, moved or updated to match
 * it, or removed when it has no caisse.
 */
async function syncDepense(db: Db, id: number, caisseId: number | null, input: VersementInput) {
  const existante = await db.getFirstAsync<{ id: number }>('SELECT id FROM transactions WHERE versement_id = ?', [id]);
  if (caisseId === null) {
    if (existante) {
      await db.runAsync('DELETE FROM transactions WHERE id = ?', [existante.id]);
    }
    return;
  }
  const rubriqueId = await rubriquePourSalaire(db, caisseId);
  const colonnes = [caisseId, input.date, rubriqueId, input.montantMillimes, optionalText(input.note)];
  if (existante) {
    await db.runAsync(
      `UPDATE transactions
          SET caisse_id = ?, date = ?, rubrique_id = ?, depense_millimes = ?, note = ?, entree_millimes = 0
        WHERE id = ?`,
      [...colonnes, existante.id],
    );
  } else {
    await db.runAsync(
      `INSERT INTO transactions (caisse_id, date, designation, rubrique_id, depense_millimes, note, versement_id, created_at)
       VALUES (?, ?, '', ?, ?, ?, ?, ?)`,
      [colonnes[0], colonnes[1], colonnes[2], colonnes[3], colonnes[4], id, nowIso()],
    );
  }
  await db.runAsync(`UPDATE transactions SET designation = ${DESIGNATION} WHERE versement_id = ?`, [id]);
}

export async function createVersement(db: Db, employeId: number, input: VersementInput): Promise<number> {
  let id = 0;
  await db.withTransactionAsync(async () => {
    const { note, caisseId } = await validerVersement(db, input);
    const { lastInsertRowId } = await db.runAsync(
      'INSERT INTO versements_employe (employe_id, date, type, montant_millimes, note, caisse_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [employeId, input.date, input.type, input.montantMillimes, note, caisseId, nowIso()],
    );
    id = lastInsertRowId;
    await syncDepense(db, id, caisseId, input);
  });
  return id;
}

export async function updateVersement(db: Db, id: number, input: VersementInput): Promise<void> {
  await db.withTransactionAsync(async () => {
    const { note, caisseId } = await validerVersement(db, input);
    await db.runAsync(
      'UPDATE versements_employe SET date = ?, type = ?, montant_millimes = ?, note = ?, caisse_id = ? WHERE id = ?',
      [input.date, input.type, input.montantMillimes, note, caisseId, id],
    );
    await syncDepense(db, id, caisseId, input);
  });
}

export async function deleteVersement(db: Db, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM transactions WHERE versement_id = ?', [id]);
    await db.runAsync('DELETE FROM versements_employe WHERE id = ?', [id]);
  });
}

const VERSEMENT = `
  SELECT v.id, v.employe_id AS employeId, v.date, v.type, v.montant_millimes AS montantMillimes, v.note,
         v.caisse_id AS caisseId, k.nom AS caisseNom
    FROM versements_employe v
    LEFT JOIN caisses k ON k.id = v.caisse_id`;

/** The caisse the latest payment that had one was paid from: where the next one is likely paid from. */
export async function getDerniereCaisseVersement(db: Db): Promise<number | null> {
  const row = await db.getFirstAsync<{ caisseId: number }>(
    'SELECT caisse_id AS caisseId FROM versements_employe WHERE caisse_id IS NOT NULL ORDER BY id DESC LIMIT 1',
    [],
  );
  return row?.caisseId ?? null;
}

export async function getVersement(db: Db, id: number): Promise<Versement | null> {
  return db.getFirstAsync<Versement>(`${VERSEMENT} WHERE v.id = ?`, [id]);
}

/** An employee's versements, the latest first. */
export async function listVersements(db: Db, employeId: number): Promise<Versement[]> {
  return db.getAllAsync<Versement>(`${VERSEMENT} WHERE v.employe_id = ? ORDER BY v.date DESC, v.id DESC`, [employeId]);
}
