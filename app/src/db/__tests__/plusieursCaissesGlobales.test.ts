import { createTestDb } from '../../test-utils/createTestDb';
import { listCaisses } from '../caisses';
import { configureDatabase } from '../client';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';

// Migration 11 (1.5.0): a caisse says which global caisse it falls under. An
// install that already has its global caisse keeps every caisse under it, with
// all its operations untouched; the unique index on `globale` is gone.
const now = '2026-12-01T10:00:00.000Z';

async function baseV10(avecGlobale: boolean) {
  const db = createTestDb();
  await configureDatabase(db);
  await migrate(db, MIGRATIONS.slice(0, 10));
  await db.runAsync("INSERT INTO caisses (id, nom, globale, a_part, created_at) VALUES (1, 'Alimentation caisse', ?, 0, ?)", [avecGlobale ? 1 : 0, now]);
  await db.runAsync("INSERT INTO caisses (id, nom, globale, a_part, created_at) VALUES (2, 'Céréales', 0, 0, ?), (3, 'SGR', 0, 1, ?)", [now, now]);
  await db.runAsync(
    "INSERT INTO transactions (caisse_id, date, designation, entree_millimes, depense_millimes, created_at) VALUES (2, '2026-10-01', 'mazout', 0, 5000, ?)",
    [now],
  );
  return db;
}

describe('migration 11, plusieurs caisses globales', () => {
  it('keeps his global caisse and attaches the others to it, operations untouched', async () => {
    const db = await baseV10(true);
    await migrate(db, MIGRATIONS);

    const caisses = await listCaisses(db);
    expect(caisses.map((c) => [c.nom, c.globale, c.groupeId])).toEqual([
      ['Alimentation caisse', true, null],
      ['Céréales', false, 1],
      ['SGR', false, 1],
    ]);
    expect(caisses.find((c) => c.nom === 'Céréales')).toMatchObject({ totalDepensesMillimes: 5000, nbOperations: 1 });
    expect(caisses.find((c) => c.nom === 'SGR')?.aPart).toBe(true);
  });

  it('lets a second global caisse be added afterwards', async () => {
    const db = await baseV10(true);
    await migrate(db, MIGRATIONS);

    await db.runAsync("INSERT INTO caisses (nom, globale, a_part, created_at) VALUES ('Deuxième', 1, 0, ?)", [now]);
    expect((await listCaisses(db)).filter((c) => c.globale)).toHaveLength(2);
  });

  it('attaches nothing when there was no global caisse', async () => {
    const db = await baseV10(false);
    await migrate(db, MIGRATIONS);

    expect((await listCaisses(db)).map((c) => c.groupeId)).toEqual([null, null, null]);
  });
});
