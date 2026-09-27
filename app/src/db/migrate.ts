import type { Db } from './types';

export interface Migration {
  version: number;
  name: string;
  up(db: Db): Promise<void>;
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
    await db.withTransactionAsync(async () => {
      await migration.up(db);
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  }
}
