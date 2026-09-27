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

  describe('with foreign keys off (decision R2)', () => {
    const foreignKeys = async () =>
      (await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []))?.foreign_keys;

    // A parent with a child pointing to it, like credits and paiements_credit.
    const parentChild: Migration = {
      version: 1,
      name: 'parent and child',
      up: (conn) =>
        conn.execAsync(`
          CREATE TABLE parent (id INTEGER PRIMARY KEY, a TEXT NOT NULL);
          CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES parent (id));
          INSERT INTO parent VALUES (1, 'x');
          INSERT INTO child VALUES (1, 1);`),
    };

    // SQLite's way of changing a column: build a new table, copy, drop, rename.
    const rebuildParent = (foreignKeysOff: boolean): Migration => ({
      version: 2,
      name: 'rebuild parent',
      foreignKeysOff,
      up: (conn) =>
        conn.execAsync(`
          CREATE TABLE parent_new (id INTEGER PRIMARY KEY, a TEXT);
          INSERT INTO parent_new SELECT id, a FROM parent;
          DROP TABLE parent;
          ALTER TABLE parent_new RENAME TO parent;`),
    });

    it('rebuilds a table other rows point to, then turns foreign keys back on', async () => {
      await db.execAsync('PRAGMA foreign_keys = ON');

      await migrate(db, [parentChild, rebuildParent(true)]);

      expect(await db.getAllAsync('SELECT * FROM child', [])).toEqual([{ id: 1, parent_id: 1 }]);
      expect(await db.getAllAsync('SELECT * FROM parent', [])).toEqual([{ id: 1, a: 'x' }]);
      expect(await foreignKeys()).toBe(1);
      expect(await userVersion(db)).toBe(2);
    });

    it('is needed: the same rebuild with foreign keys on fails and changes nothing', async () => {
      await db.execAsync('PRAGMA foreign_keys = ON');

      await expect(migrate(db, [parentChild, rebuildParent(false)])).rejects.toThrow();

      expect(await userVersion(db)).toBe(1);
      expect(await db.getAllAsync('SELECT * FROM child', [])).toEqual([{ id: 1, parent_id: 1 }]);
    });

    it('rolls back a migration that leaves rows pointing nowhere, and still turns foreign keys back on', async () => {
      await db.execAsync('PRAGMA foreign_keys = ON');
      const orphaning: Migration = {
        version: 2,
        name: 'orphan the child',
        foreignKeysOff: true,
        up: (conn) => conn.execAsync('DELETE FROM parent'),
      };

      await expect(migrate(db, [parentChild, orphaning])).rejects.toThrow(/child → parent/);

      expect(await db.getAllAsync('SELECT id FROM parent', [])).toEqual([{ id: 1 }]);
      expect(await userVersion(db)).toBe(1);
      expect(await foreignKeys()).toBe(1);
    });

    it('leaves foreign keys off on a database that had them off', async () => {
      // better-sqlite3 turns them on by default; expo-sqlite by configureDatabase.
      await db.execAsync('PRAGMA foreign_keys = OFF');

      await migrate(db, [parentChild, rebuildParent(true)]);

      expect(await foreignKeys()).toBe(0);
    });

    it('refuses to run inside a transaction, where SQLite would ignore turning them off', async () => {
      await db.execAsync('PRAGMA foreign_keys = ON');
      await migrate(db, [parentChild]);

      await expect(
        db.withTransactionAsync(() => migrate(db, [parentChild, rebuildParent(true)])),
      ).rejects.toThrow(/inside a transaction/);
    });
  });
});
