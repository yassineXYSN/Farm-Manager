import type { Migration } from '../migrate';

// The farmer's settings (from Phase 5: when credit reminders arrive), kept in
// the database rather than elsewhere on the phone so a backup carries them.
// No rows: a setting never changed keeps its default.
// The SQL is written out here, not imported: a shipped migration never changes.
export const parametres: Migration = {
  version: 5,
  name: 'parametres',
  up: (db) =>
    db.execAsync(`
      CREATE TABLE parametres (
        cle TEXT PRIMARY KEY,
        valeur TEXT NOT NULL
      );
    `),
};
