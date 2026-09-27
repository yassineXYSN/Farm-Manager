import { createTestDb } from '../../test-utils/createTestDb';
import { configureDatabase } from '../client';

describe('configureDatabase', () => {
  it('turns on foreign key enforcement, which SQLite leaves off by default', async () => {
    const db = createTestDb();

    await configureDatabase(db);

    const row = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []);
    expect(row?.foreign_keys).toBe(1);
    db.close();
  });
});
