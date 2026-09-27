import type { Db } from './types';

export const DATABASE_NAME = 'gestion-ferme.db';

/** Runs once when the database is opened, before any screen renders. */
export async function configureDatabase(db: Db): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
}
