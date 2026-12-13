import type { Migration } from '../migrate';

// A payment to an employee can be paid from a caisse: it then has a linked
// dépense in that caisse (transactions.versement_id), like a purchase has
// (migration 6). Only ADD COLUMN and CREATE INDEX: every row already on the
// phone is kept as it is, both columns start empty (no caisse, no link).
// The SQL is written out here, not imported: a shipped migration never changes.
export const versementCaisse: Migration = {
  version: 8,
  name: 'versement_caisse',
  up: (db) =>
    db.execAsync(`
      ALTER TABLE versements_employe ADD COLUMN caisse_id INTEGER REFERENCES caisses (id);
      ALTER TABLE transactions ADD COLUMN versement_id INTEGER REFERENCES versements_employe (id);
      CREATE UNIQUE INDEX transactions_versement
        ON transactions (versement_id) WHERE versement_id IS NOT NULL;
    `),
};
