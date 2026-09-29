import { createTestDb } from '../../test-utils/createTestDb';
import { configureDatabase, initDatabase } from '../client';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';

describe('configureDatabase', () => {
  it('turns on foreign key enforcement, which SQLite leaves off by default', async () => {
    const db = createTestDb();

    await configureDatabase(db);

    const row = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []);
    expect(row?.foreign_keys).toBe(1);
    db.close();
  });
});

describe('initDatabase before an update', () => {
  const version = async (db: ReturnType<typeof createTestDb>) =>
    (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version;

  it('lets the app copy his data while the database still has its old layout, then migrates', async () => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 5));
    await db.execAsync(`INSERT INTO caisses (nom, created_at) VALUES ('Vigne', '2026-09-27T10:00:00.000Z')`);
    const vues: { version: number; caisses: unknown[] }[] = [];

    await initDatabase(db, {
      avantMigration: async (base, versionActuelle) => {
        vues.push({ version: versionActuelle, caisses: await base.getAllAsync('SELECT nom FROM caisses', []) });
      },
    });

    expect(vues).toEqual([{ version: 5, caisses: [{ nom: 'Vigne' }] }]);
    expect(await version(db)).toBe(MIGRATIONS.length);
    db.close();
  });

  it('copies nothing on a first launch or when nothing changes', async () => {
    const avantMigration = jest.fn(async () => undefined);
    const db = createTestDb();
    await initDatabase(db, { avantMigration });
    await initDatabase(db, { avantMigration });
    expect(avantMigration).not.toHaveBeenCalled();
    db.close();
  });

  it('still opens the app when the copy fails', async () => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 5));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await initDatabase(db, {
      avantMigration: async () => {
        throw new Error('mémoire pleine');
      },
    });

    expect(await version(db)).toBe(MIGRATIONS.length);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    db.close();
  });
});
