import type { Migration } from '../migrate';

// An approvisionnement "de notre société" can be paid from a caisse: it then
// has a linked dépense in that caisse (transactions.approvisionnement_id).
// Only ADD COLUMN and CREATE INDEX: every row already on the phone is kept
// as it is, both columns start empty (no caisse, no link).
// The SQL is written out here, not imported: a shipped migration never changes.
export const approCaisse: Migration = {
  version: 6,
  name: 'appro_caisse',
  up: (db) =>
    db.execAsync(`
      ALTER TABLE approvisionnements ADD COLUMN caisse_id INTEGER REFERENCES caisses (id);
      ALTER TABLE transactions ADD COLUMN approvisionnement_id INTEGER REFERENCES approvisionnements (id);
      CREATE UNIQUE INDEX transactions_approvisionnement
        ON transactions (approvisionnement_id) WHERE approvisionnement_id IS NOT NULL;
    `),
};
