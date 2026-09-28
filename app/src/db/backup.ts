import { sommeMillimes } from '../utils/currency';
import { configureDatabase } from './client';
import { DomainError } from './errors';
import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import type { Db } from './types';

// Backup and restore (Phase 8). A backup is every table of the schema, read
// generically, so a table added by a later migration is carried with no
// change here. A restore replaces the whole database, never merges (see
// docs/superpowers/specs/2026-09-28-phase8-sauvegarde-design.md, "Why no
// merge"), and only after the file went through a scratch database built by
// the app's own migrations, where every constraint applies.

// Kept after the rename to Firemti: every backup already made carries it.
export const FORMAT_SAUVEGARDE = 'gestion-ferme-sauvegarde';
/** The file's own layout. Raise it only for a change old apps cannot read. */
export const VERSION_FORMAT = 1;

/** The database check's own log: not his data, never backed up or replaced. */
const TABLES_EXCLUES = new Set(['diagnostic_ping']);

/** Keeps each INSERT under SQLite's oldest limit on bound values (999). */
const MAX_VALEURS_PAR_INSERT = 900;

export type Valeur = string | number | null;
export type Ligne = Record<string, Valeur>;

export interface ControleTable {
  lignes: number;
  /** The sum of each `_millimes` column. */
  montants: Record<string, number>;
}

export interface Sauvegarde {
  format: typeof FORMAT_SAUVEGARDE;
  versionFormat: number;
  /** `PRAGMA user_version` of the database it was read from. */
  versionSchema: number;
  versionApplication: string;
  plateforme: string;
  exporteLe: string;
  controle: Record<string, ControleTable>;
  /** AUTOINCREMENT counters (`sqlite_sequence`). */
  sequences: Record<string, number>;
  /** Parents before children. */
  tables: Record<string, Ligne[]>;
}

export interface InfosSauvegarde {
  exporteLe: string;
  versionApplication: string;
  plateforme: string;
  versionSchema: number;
}

/** A backup that passed every check, its rows brought to the app's schema. */
export interface SauvegardeVerifiee {
  infos: InfosSauvegarde;
  tables: Record<string, Ligne[]>;
  colonnes: Record<string, string[]>;
  sequences: Record<string, number>;
  /** Rows per table, for the preview. */
  compte: Record<string, number>;
}

/** An empty database of its own: ':memory:' on a new connection on the phone. */
export type OuvrirBaseVide = () => Promise<{ db: Db; fermer: () => Promise<void> }>;

// --- The schema, read from the database itself ---

const ident = (nom: string) => `"${nom.replace(/"/g, '""')}"`;

interface Schema {
  /** Parents before children; ties in creation order. */
  ordre: string[];
  colonnes: Record<string, string[]>;
  autoincrement: Set<string>;
}

async function lireSchema(db: Db): Promise<Schema> {
  const tables = (
    await db.getAllAsync<{ name: string; sql: string }>(
      "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
      [],
    )
  ).filter((table) => !TABLES_EXCLUES.has(table.name));

  const colonnes: Record<string, string[]> = {};
  const parents = new Map<string, Set<string>>();
  for (const { name } of tables) {
    const infos = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${ident(name)})`, []);
    colonnes[name] = infos.map((info) => info.name);
    const cles = await db.getAllAsync<{ table: string }>(`PRAGMA foreign_key_list(${ident(name)})`, []);
    parents.set(name, new Set(cles.map((cle) => cle.table).filter((parent) => parent !== name)));
  }

  const ordre: string[] = [];
  const restantes = tables.map((table) => table.name);
  while (restantes.length > 0) {
    const index = restantes.findIndex((table) => [...(parents.get(table) ?? [])].every((parent) => ordre.includes(parent)));
    if (index < 0) {
      throw new Error(`Foreign keys form a cycle between ${restantes.join(', ')}`);
    }
    ordre.push(...restantes.splice(index, 1));
  }

  return {
    ordre,
    colonnes,
    autoincrement: new Set(tables.filter((table) => /AUTOINCREMENT/i.test(table.sql)).map((table) => table.name)),
  };
}

async function lireVersion(db: Db): Promise<number> {
  return (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version ?? 0;
}

async function lireLignes(db: Db, table: string): Promise<Ligne[]> {
  return db.getAllAsync<Ligne>(`SELECT * FROM ${ident(table)} ORDER BY rowid`, []);
}

async function lireSequences(db: Db, schema: Schema): Promise<Record<string, number>> {
  const rows = await db.getAllAsync<{ name: string; seq: number }>('SELECT name, seq FROM sqlite_sequence ORDER BY name', []);
  return Object.fromEntries(rows.filter((row) => schema.autoincrement.has(row.name)).map((row) => [row.name, row.seq]));
}

function controler(tables: Record<string, Ligne[]>): Record<string, ControleTable> {
  const controle: Record<string, ControleTable> = {};
  for (const [table, lignes] of Object.entries(tables)) {
    const colonnes = new Set(lignes.flatMap((ligne) => Object.keys(ligne)).filter((colonne) => colonne.endsWith('_millimes')));
    const montants: Record<string, number> = {};
    for (const colonne of colonnes) {
      montants[colonne] = sommeMillimes(lignes.map((ligne) => ligne[colonne] as number));
    }
    controle[table] = { lignes: lignes.length, montants };
  }
  return controle;
}

// --- Export ---

export async function creerSauvegarde(
  db: Db,
  { versionApplication, plateforme, maintenant }: { versionApplication: string; plateforme: string; maintenant: Date },
): Promise<Sauvegarde> {
  let sauvegarde: Sauvegarde | undefined;
  // One transaction: one consistent snapshot of every table.
  await db.withTransactionAsync(async () => {
    const schema = await lireSchema(db);
    const tables: Record<string, Ligne[]> = {};
    for (const table of schema.ordre) {
      tables[table] = await lireLignes(db, table);
    }
    sauvegarde = {
      format: FORMAT_SAUVEGARDE,
      versionFormat: VERSION_FORMAT,
      versionSchema: await lireVersion(db),
      versionApplication,
      plateforme,
      exporteLe: maintenant.toISOString(),
      controle: controler(tables),
      sequences: await lireSequences(db, schema),
      tables,
    };
  });
  return sauvegarde as unknown as Sauvegarde;
}

/** The file's text: the envelope indented, then one row per line. */
export function sauvegardeEnJson(sauvegarde: Sauvegarde): string {
  const j = (value: unknown) => JSON.stringify(value);
  const bloc = (entrees: string[], fin: string) => (entrees.length > 0 ? `{\n${entrees.join(',\n')}\n  }${fin}` : `{}${fin}`);
  const tables = Object.entries(sauvegarde.tables).map(([table, lignes]) =>
    lignes.length > 0 ? `    ${j(table)}: [\n${lignes.map((ligne) => `      ${j(ligne)}`).join(',\n')}\n    ]` : `    ${j(table)}: []`,
  );
  return [
    '{',
    `  "format": ${j(sauvegarde.format)},`,
    `  "versionFormat": ${j(sauvegarde.versionFormat)},`,
    `  "versionSchema": ${j(sauvegarde.versionSchema)},`,
    `  "versionApplication": ${j(sauvegarde.versionApplication)},`,
    `  "plateforme": ${j(sauvegarde.plateforme)},`,
    `  "exporteLe": ${j(sauvegarde.exporteLe)},`,
    `  "controle": ${bloc(Object.entries(sauvegarde.controle).map(([table, c]) => `    ${j(table)}: ${j(c)}`), ',')}`,
    `  "sequences": ${j(sauvegarde.sequences)},`,
    `  "tables": ${bloc(tables, '')}`,
    '}',
    '',
  ].join('\n');
}

// --- Reading a file ---

const PAS_UNE_SAUVEGARDE = "Ce fichier n'est pas une sauvegarde de Firemti.";
const RIEN_MODIFIE = "Rien n'a été modifié.";

const abimee = (detail: string) =>
  new DomainError(`Cette sauvegarde est incomplète ou abîmée : ${detail}. ${RIEN_MODIFIE}`);

const plusRecente = (detail: string) =>
  new DomainError(
    `Cette sauvegarde a été faite par une version plus récente de l'application (${detail}). ` +
      `Mettez l'application à jour avant de la restaurer. ${RIEN_MODIFIE}`,
  );

const estObjet = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const estValeur = (value: unknown): value is Valeur =>
  value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));

const texteOuVide = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * Parses and checks a backup file's text: what it is, which versions made
 * it, that every table is a list of rows of plain values, and that the rows
 * add up to the control written with them. Throws a DomainError in French.
 */
export function lireJsonSauvegarde(texte: string): Sauvegarde {
  let brut: unknown;
  try {
    brut = JSON.parse(texte.replace(/^﻿/, ''));
  } catch {
    throw new DomainError(`${PAS_UNE_SAUVEGARDE} ${RIEN_MODIFIE}`);
  }
  if (!estObjet(brut) || brut.format !== FORMAT_SAUVEGARDE) {
    throw new DomainError(`${PAS_UNE_SAUVEGARDE} ${RIEN_MODIFIE}`);
  }

  const { versionFormat, versionSchema } = brut;
  if (!Number.isInteger(versionFormat) || (versionFormat as number) < 1) {
    throw abimee('version du format illisible');
  }
  if ((versionFormat as number) > VERSION_FORMAT) {
    throw plusRecente(`format ${versionFormat}, cette application lit le format ${VERSION_FORMAT}`);
  }
  if (!Number.isInteger(versionSchema) || (versionSchema as number) < 1) {
    throw abimee('version de la base illisible');
  }
  if ((versionSchema as number) > MIGRATIONS.length) {
    throw plusRecente(`base v${versionSchema}, cette application connaît la v${MIGRATIONS.length}`);
  }

  if (!estObjet(brut.tables)) {
    throw abimee('les tables manquent');
  }
  const tables: Record<string, Ligne[]> = {};
  for (const [table, lignes] of Object.entries(brut.tables)) {
    if (!Array.isArray(lignes)) {
      throw abimee(`la table « ${table} » n'est pas une liste`);
    }
    lignes.forEach((ligne, index) => {
      if (!estObjet(ligne) || !Object.values(ligne).every(estValeur)) {
        throw abimee(`la ligne ${index + 1} de la table « ${table} » est illisible`);
      }
    });
    tables[table] = lignes as Ligne[];
  }

  const sequences: Record<string, number> = {};
  if (estObjet(brut.sequences)) {
    for (const [table, seq] of Object.entries(brut.sequences)) {
      if (!Number.isSafeInteger(seq) || (seq as number) < 0) {
        throw abimee(`le compteur de la table « ${table} » est illisible`);
      }
      sequences[table] = seq as number;
    }
  }

  if (!estObjet(brut.controle)) {
    throw abimee('le contrôle manque');
  }
  const attendu = brut.controle;
  for (const table of Object.keys(attendu)) {
    if (!(table in tables)) {
      throw abimee(`le contrôle cite une table « ${table} » absente`);
    }
  }
  for (const table of Object.keys(tables)) {
    let calcule: ControleTable;
    try {
      calcule = controler({ [table]: tables[table] })[table];
    } catch {
      throw abimee(`un montant de la table « ${table} » n'est pas un nombre entier de millimes`);
    }
    if (JSON.stringify(normaliser(attendu[table])) !== JSON.stringify(normaliser(calcule))) {
      throw abimee(`la table « ${table} » ne correspond pas à son contrôle`);
    }
  }

  return {
    format: FORMAT_SAUVEGARDE,
    versionFormat: versionFormat as number,
    versionSchema: versionSchema as number,
    versionApplication: texteOuVide(brut.versionApplication),
    plateforme: texteOuVide(brut.plateforme),
    exporteLe: texteOuVide(brut.exporteLe),
    controle: attendu as Record<string, ControleTable>,
    sequences,
    tables,
  };
}

/** A control in a canonical shape (sorted amounts), or null when it is not one. */
function normaliser(value: unknown): unknown {
  if (!estObjet(value) || !estObjet(value.montants)) {
    return null;
  }
  const montants = Object.keys(value.montants)
    .sort()
    .map((colonne) => [colonne, (value.montants as Record<string, unknown>)[colonne]]);
  return { lignes: value.lignes, montants };
}

// --- Writing rows ---

async function insererLignes(db: Db, table: string, colonnes: string[], lignes: Ligne[]): Promise<void> {
  const parInsert = Math.max(1, Math.floor(MAX_VALEURS_PAR_INSERT / colonnes.length));
  const tuple = `(${colonnes.map(() => '?').join(', ')})`;
  for (let debut = 0; debut < lignes.length; debut += parInsert) {
    const lot = lignes.slice(debut, debut + parInsert);
    await db.runAsync(
      `INSERT INTO ${ident(table)} (${colonnes.map(ident).join(', ')}) VALUES ${lot.map(() => tuple).join(', ')}`,
      lot.flatMap((ligne) => colonnes.map((colonne) => ligne[colonne] ?? null)),
    );
  }
}

/** Each counter as in the backup, never below the largest id restored. */
async function ecrireSequences(db: Db, schema: Schema, sequences: Record<string, number>, tables: Record<string, Ligne[]>) {
  for (const table of schema.ordre.filter((nom) => schema.autoincrement.has(nom))) {
    const ids = (tables[table] ?? []).map((ligne) => Number(ligne.id)).filter(Number.isSafeInteger);
    const plusGrand = ids.length > 0 ? Math.max(...ids) : 0;
    await db.runAsync('DELETE FROM sqlite_sequence WHERE name = ?', [table]);
    if (table in sequences || plusGrand > 0) {
      await db.runAsync('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)', [table, Math.max(sequences[table] ?? 0, plusGrand)]);
    }
  }
}

/** The first difference between what was written and what the database gives back, or null. */
function difference(table: string, colonnes: string[], attendues: Ligne[], lues: Ligne[]): string | null {
  if (attendues.length !== lues.length) {
    return `la table « ${table} » a ${lues.length} lignes au lieu de ${attendues.length}`;
  }
  for (let index = 0; index < attendues.length; index += 1) {
    for (const colonne of colonnes) {
      if ((attendues[index][colonne] ?? null) !== (lues[index][colonne] ?? null)) {
        return `la table « ${table} », ligne ${index + 1}, colonne « ${colonne} » ne se relit pas à l'identique`;
      }
    }
  }
  return null;
}

// --- Checking a backup ---

/**
 * Loads the backup into a scratch database migrated to the backup's own
 * schema version — every CHECK, UNIQUE and foreign key applies — reads every
 * row back, then brings it up to the app's schema with the app's migrations.
 * The phone's database is not touched. Throws a DomainError in French.
 */
export async function verifierSauvegarde(sauvegarde: Sauvegarde, ouvrirBaseVide: OuvrirBaseVide): Promise<SauvegardeVerifiee> {
  const base = await ouvrirBaseVide();
  try {
    const { db } = base;
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, sauvegarde.versionSchema));
    const schema = await lireSchema(db);

    for (const table of schema.ordre) {
      if (!(table in sauvegarde.tables)) {
        throw abimee(`il manque la table « ${table} »`);
      }
    }
    for (const table of Object.keys(sauvegarde.tables)) {
      if (!schema.ordre.includes(table)) {
        throw abimee(`table inconnue « ${table} »`);
      }
    }
    for (const table of schema.ordre) {
      const attendues = new Set(schema.colonnes[table]);
      sauvegarde.tables[table].forEach((ligne, index) => {
        const cles = Object.keys(ligne);
        const manquante = schema.colonnes[table].find((colonne) => !(colonne in ligne));
        const inconnue = cles.find((cle) => !attendues.has(cle));
        if (manquante || inconnue) {
          throw abimee(
            `la ligne ${index + 1} de la table « ${table} » ${manquante ? `n'a pas de colonne « ${manquante} »` : `a une colonne inconnue « ${inconnue} »`}`,
          );
        }
      });
    }

    let tableEnCours = '';
    try {
      await db.withTransactionAsync(async () => {
        for (const table of [...schema.ordre].reverse()) {
          await db.runAsync(`DELETE FROM ${ident(table)}`, []);
        }
        for (const table of schema.ordre) {
          tableEnCours = table;
          await insererLignes(db, table, schema.colonnes[table], sauvegarde.tables[table]);
        }
        tableEnCours = '';
        await ecrireSequences(db, schema, sauvegarde.sequences, sauvegarde.tables);
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw abimee(`la table « ${tableEnCours || 'sqlite_sequence'} » ne passe pas les contrôles de la base (${detail})`);
    }

    for (const table of schema.ordre) {
      const ecart = difference(table, schema.colonnes[table], sauvegarde.tables[table], await lireLignes(db, table));
      if (ecart) {
        throw abimee(ecart);
      }
    }

    // An older backup: the same migrations that upgraded the phone upgrade it.
    await migrate(db, MIGRATIONS);
    const actuel = await lireSchema(db);
    const tables: Record<string, Ligne[]> = {};
    for (const table of actuel.ordre) {
      tables[table] = await lireLignes(db, table);
    }
    return {
      infos: {
        exporteLe: sauvegarde.exporteLe,
        versionApplication: sauvegarde.versionApplication,
        plateforme: sauvegarde.plateforme,
        versionSchema: sauvegarde.versionSchema,
      },
      tables,
      colonnes: actuel.colonnes,
      sequences: await lireSequences(db, actuel),
      compte: Object.fromEntries(actuel.ordre.map((table) => [table, tables[table].length])),
    };
  } finally {
    await base.fermer();
  }
}

// --- Replacing the phone's data ---

/**
 * Replaces every backed-up table with the checked backup, in one
 * transaction: delete (children first), insert (parents first), counters,
 * then every table read back and compared. Any error or difference rolls the
 * whole thing back. Foreign keys stay on throughout.
 */
export async function remplacerDonnees(db: Db, verifiee: SauvegardeVerifiee): Promise<void> {
  await db.withTransactionAsync(async () => {
    const schema = await lireSchema(db);
    const memeSchema =
      schema.ordre.length === Object.keys(verifiee.tables).length &&
      schema.ordre.every((table) => JSON.stringify(schema.colonnes[table]) === JSON.stringify(verifiee.colonnes[table]));
    if (!memeSchema) {
      throw new Error('The checked backup does not have the shape of this database');
    }
    for (const table of [...schema.ordre].reverse()) {
      await db.runAsync(`DELETE FROM ${ident(table)}`, []);
    }
    for (const table of schema.ordre) {
      await insererLignes(db, table, schema.colonnes[table], verifiee.tables[table]);
    }
    await ecrireSequences(db, schema, verifiee.sequences, verifiee.tables);
    for (const table of schema.ordre) {
      const ecart = difference(table, schema.colonnes[table], verifiee.tables[table], await lireLignes(db, table));
      if (ecart) {
        throw new Error(`Restore read back differently: ${ecart}`);
      }
    }
  });
}

/** Rows per backed-up table, for the preview's "Téléphone" column. */
export async function compterDonnees(db: Db): Promise<Record<string, number>> {
  const schema = await lireSchema(db);
  const compte: Record<string, number> = {};
  for (const table of schema.ordre) {
    compte[table] = (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${ident(table)}`, []))?.n ?? 0;
  }
  return compte;
}
