import type { Migration } from '../migrate';
import { DEFAULT_RUBRIQUES } from '../seed/rubriques';

// A migration, not a startup check, so a default the farmer deletes stays deleted.
export const seedRubriques: Migration = {
  version: 2,
  name: 'seed rubriques',
  up: async (db) => {
    const createdAt = new Date().toISOString();
    for (const { nom, sens } of DEFAULT_RUBRIQUES) {
      await db.runAsync('INSERT INTO rubriques (nom, sens, created_at) VALUES (?, ?, ?)', [nom, sens, createdAt]);
    }
  },
};
