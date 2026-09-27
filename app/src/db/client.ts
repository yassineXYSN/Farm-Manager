import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import type { Db } from './types';

export const DATABASE_NAME = 'gestion-ferme.db';

/** Connection settings; must run outside any transaction. */
export async function configureDatabase(db: Db): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
}

/** Runs once when the database is opened, before any screen renders. */
export async function initDatabase(db: Db): Promise<void> {
  await configureDatabase(db);
  await migrate(db, MIGRATIONS);
}
