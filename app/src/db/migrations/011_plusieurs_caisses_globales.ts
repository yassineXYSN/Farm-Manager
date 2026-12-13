import type { Migration } from '../migrate';

// Several global caisses (1.5.0). Until now `globale` was unique and every other
// caisse fell under it automatically. Now a caisse says which global caisse it
// falls under: `groupe_id` (NULL = under none). The unique index goes, nothing
// else is touched: every row already on the phone is kept as it is.
// The caisses of an install that already has its global caisse are attached to
// it, so its bilan and its entrées/dépenses rules read exactly as before; only
// the caisses created after this update start free. Without a global caisse
// the backfill matches no row. The SQL is written out here: a shipped
// migration never changes.
export const plusieursCaissesGlobales: Migration = {
  version: 11,
  name: 'plusieurs_caisses_globales',
  up: (db) =>
    db.execAsync(`
      DROP INDEX IF EXISTS caisses_globale;
      ALTER TABLE caisses ADD COLUMN groupe_id INTEGER;
      UPDATE caisses
         SET groupe_id = (SELECT g.id FROM caisses g WHERE g.globale = 1 ORDER BY g.id LIMIT 1)
       WHERE globale = 0;
    `),
};
