import type { Db } from './types';

export interface Migration {
  version: number;
  name: string;
  up(db: Db): Promise<void>;
  /**
   * Runs with foreign keys off (decision R2): the only way to rebuild a table
   * other rows point to, which SQLite otherwise rejects at COMMIT. Before
   * committing, the runner checks that every reference still resolves.
   */
  foreignKeysOff?: boolean;
}

const readForeignKeys = async (db: Db) =>
  (await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []))?.foreign_keys ?? 0;

async function applyInTransaction(db: Db, migration: Migration): Promise<void> {
  await db.withTransactionAsync(async () => {
    await migration.up(db);
    await db.execAsync(`PRAGMA user_version = ${migration.version}`);
  });
}

/** SQLite's documented procedure for schema changes that rebuild a table. */
async function applyWithForeignKeysOff(db: Db, migration: Migration): Promise<void> {
  const before = await readForeignKeys(db);
  await db.execAsync('PRAGMA foreign_keys = OFF');
  try {
    if ((await readForeignKeys(db)) !== 0) {
      // SQLite silently ignores the pragma inside a transaction: never rebuild unprotected.
      throw new Error(
        `Migration ${migration.version} needs foreign keys off, which is impossible inside a transaction`,
      );
    }
    await db.withTransactionAsync(async () => {
      await migration.up(db);
      const broken = await db.getAllAsync<{ table: string; parent: string }>('PRAGMA foreign_key_check', []);
      if (broken.length > 0) {
        const links = [...new Set(broken.map((row) => `${row.table} → ${row.parent}`))].join(', ');
        throw new Error(`Migration ${migration.version} left rows pointing nowhere: ${links}`);
      }
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  } finally {
    await db.execAsync(`PRAGMA foreign_keys = ${before ? 'ON' : 'OFF'}`);
  }
}

/**
 * Brings the schema up to date. The applied version lives in SQLite's
 * `PRAGMA user_version`; each migration runs in its own transaction together
 * with the version bump, so a failure leaves the previous version intact.
 */
export async function migrate(db: Db, migrations: Migration[]): Promise<void> {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(`Migrations must be numbered 1, 2, 3…: expected version ${index + 1}, got ${migration.version}`);
    }
  });

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const current = row?.user_version ?? 0;
  if (current > migrations.length) {
    throw new Error(
      `La base de données est plus récente que l'application (version ${current}, ` +
        `l'application connaît la version ${migrations.length}). Mettez l'application à jour.`,
    );
  }

  for (const migration of migrations.slice(current)) {
    if (migration.foreignKeysOff) {
      await applyWithForeignKeysOff(db, migration);
    } else {
      await applyInTransaction(db, migration);
    }
  }
}
