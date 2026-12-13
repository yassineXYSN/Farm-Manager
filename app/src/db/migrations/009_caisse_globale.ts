import type { Migration } from '../migrate';

// His "Alimentation caisse" sheet is the global caisse: the money put in by
// the partners and the association, against which every project caisse's
// dépenses are reconciled. `globale` marks it (at most one); `a_part` marks a
// caisse whose dépenses are paid from the global cash but are not part of the
// project profit (his SGR and SICEB sheets). Only ADD COLUMN and CREATE INDEX:
// every row already on the phone is kept as it is, both flags start at 0.
// The SQL is written out here, not imported: a shipped migration never changes.
export const caisseGlobale: Migration = {
  version: 9,
  name: 'caisse_globale',
  up: (db) =>
    db.execAsync(`
      ALTER TABLE caisses ADD COLUMN globale INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE caisses ADD COLUMN a_part INTEGER NOT NULL DEFAULT 0;
      CREATE UNIQUE INDEX caisses_globale ON caisses (globale) WHERE globale = 1;
    `),
};
