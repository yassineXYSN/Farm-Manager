import { createTestDb } from '../../test-utils/createTestDb';
import { runSqliteRoundTrip } from '../diagnostics';

describe('runSqliteRoundTrip', () => {
  let db: ReturnType<typeof createTestDb>;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('reads back the row it just wrote', async () => {
    const now = new Date('2026-09-27T10:00:00.000Z');

    const result = await runSqliteRoundTrip(db, now);

    expect(result.id).toBeGreaterThan(0);
    expect(result.createdAt).toBe('2026-09-27T10:00:00.000Z');
  });

  it('counts every ping written so far, so persistence across restarts is visible', async () => {
    await runSqliteRoundTrip(db);
    await runSqliteRoundTrip(db);

    const third = await runSqliteRoundTrip(db);

    expect(third.totalPings).toBe(3);
  });

  it('reports the SQLite engine version', async () => {
    const result = await runSqliteRoundTrip(db);

    expect(result.sqliteVersion).toMatch(/^3\.\d+\.\d+/);
  });
});
