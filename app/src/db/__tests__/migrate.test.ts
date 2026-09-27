import { createTestDb } from '../../test-utils/createTestDb';
import { migrate, type Migration } from '../migrate';

const createTable = (version: number, table: string): Migration => ({
  version,
  name: `create ${table}`,
  up: (db) => db.execAsync(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY)`),
});

const userVersion = async (db: ReturnType<typeof createTestDb>) =>
  (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version;

const tableNames = async (db: ReturnType<typeof createTestDb>) =>
  (
    await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      [],
    )
  ).map((row) => row.name);

describe('migrate', () => {
  let db: ReturnType<typeof createTestDb>;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('applies pending migrations in order and records the schema version', async () => {
    await migrate(db, [createTable(1, 'a'), createTable(2, 'b')]);

    expect(await tableNames(db)).toEqual(['a', 'b']);
    expect(await userVersion(db)).toBe(2);
  });

  it('only runs migrations the database has not seen yet', async () => {
    await migrate(db, [createTable(1, 'a')]);

    await migrate(db, [createTable(1, 'a'), createTable(2, 'b')]);

    expect(await tableNames(db)).toEqual(['a', 'b']);
  });

  it('rolls back a failing migration and keeps the last good version', async () => {
    const failing: Migration = {
      version: 2,
      name: 'half done',
      up: async (conn) => {
        await conn.execAsync('CREATE TABLE b (id INTEGER PRIMARY KEY)');
        throw new Error('boom');
      },
    };

    await expect(migrate(db, [createTable(1, 'a'), failing])).rejects.toThrow('boom');

    expect(await tableNames(db)).toEqual(['a']);
    expect(await userVersion(db)).toBe(1);
  });

  it('refuses to open a database written by a newer version of the app', async () => {
    await migrate(db, [createTable(1, 'a'), createTable(2, 'b')]);

    await expect(migrate(db, [createTable(1, 'a')])).rejects.toThrow(/plus récente/);
  });

  it('rejects a migration list with a gap, which would skip a schema change', async () => {
    await expect(migrate(db, [createTable(1, 'a'), createTable(3, 'c')])).rejects.toThrow(/version 2/);
  });
});
