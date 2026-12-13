import type { Migration } from '../migrate';

// R27: an achat is no longer linked to a caisse. If he pays cash he writes a
// dépense in the caisse; an achat in Approvisionnement is a credit. The links
// of the purchases paid from a caisse (R20) are cut here: the dépense stays in
// its caisse as an ordinary one (same amount, caisse, date, rubrique, so every
// solde is unchanged) and the purchase keeps its own credit / comptant status
// as it is — no debt is invented for a purchase he paid cash. Data only: the
// two columns stay in the schema (a column is never dropped), now always NULL.
// The SQL is written out here, not imported: a shipped migration never changes.
export const achatsDetaches: Migration = {
  version: 10,
  name: 'achats_detaches',
  up: (db) =>
    db.execAsync(`
      UPDATE transactions SET approvisionnement_id = NULL WHERE approvisionnement_id IS NOT NULL;
      UPDATE approvisionnements SET caisse_id = NULL WHERE caisse_id IS NOT NULL;
    `),
};
