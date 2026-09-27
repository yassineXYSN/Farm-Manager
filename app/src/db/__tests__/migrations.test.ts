import { createTestDb } from '../../test-utils/createTestDb';
import { configureDatabase } from '../client';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';

describe('migration 3: clients left without any sale', () => {
  it('removes the clients no sale or credit refers to, and only those', async () => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 2));
    const now = '2026-09-27T00:00:00.000Z';
    await db.runAsync("INSERT INTO sites_vente (nom, created_at) VALUES ('Test site', ?)", [now]);
    await db.runAsync("INSERT INTO clients (id, nom, created_at) VALUES (1, 'Test Kefi', ?), (2, 'Kefi', ?)", [now, now]);
    await db.runAsync(
      "INSERT INTO ventes (site_id, date, montant_millimes, client_id, created_at) VALUES (1, '2026-09-27', 1000, 2, ?)",
      [now],
    );

    await migrate(db, MIGRATIONS);

    expect(await db.getAllAsync('SELECT id, nom FROM clients', [])).toEqual([{ id: 2, nom: 'Kefi' }]);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(3);
    db.close();
  });
});
