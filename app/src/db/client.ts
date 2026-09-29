import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import type { Db } from './types';

// The app's first name. Kept after the rename to Firemti: another name would
// open an empty database and leave his data in a file nothing reads.
export const DATABASE_NAME = 'gestion-ferme.db';

/** Connection settings; must run outside any transaction. */
export async function configureDatabase(db: Db): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
}

export interface InitOptions {
  /**
   * Called when an update of the app is about to change the layout of a
   * database that already holds his data (never on a first launch), with its
   * current version: the app keeps a copy of everything first. A failure is
   * logged and does not stop the app from opening — each migration runs in
   * its own transaction anyway.
   */
  avantMigration?: (db: Db, versionActuelle: number) => Promise<void>;
}

/** Runs once when the database is opened, before any screen renders. */
export async function initDatabase(db: Db, { avantMigration }: InitOptions = {}): Promise<void> {
  await configureDatabase(db);
  const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version ?? 0;
  if (avantMigration && version > 0 && version < MIGRATIONS.length) {
    try {
      await avantMigration(db, version);
    } catch (error) {
      console.warn('Copie avant mise à jour non écrite', error);
    }
  }
  await migrate(db, MIGRATIONS);
}
