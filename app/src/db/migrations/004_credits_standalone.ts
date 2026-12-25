import type { Migration } from '../migrate';

// Decision R2: a credit can stand alone ("Karim nous doit 1 700 DT", a verbal
// debt), tied to no vente or approvisionnement. SQLite cannot drop a NOT NULL
// in place, so the table is rebuilt: source_type / source_id become nullable
// (both set or both empty) and `motif` says what the debt is for.
// Foreign keys must be off: paiements_credit points to credits, and with them
// on SQLite rejects the COMMIT once repayments exist (probe of 2026-09-27).
// The SQL is written out here, not imported: a shipped migration never changes.
export const creditsStandalone: Migration = {
  version: 4,
  name: 'credits that stand alone',
  foreignKeysOff: true,
  up: (db) =>
    db.execAsync(`
      CREATE TABLE credits_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL CHECK (type IN ('client', 'fournisseur')),
        contrepartie_nom TEXT NOT NULL CHECK (length(trim(contrepartie_nom)) > 0),
        client_id INTEGER REFERENCES clients (id),
        fournisseur_id INTEGER REFERENCES fournisseurs (id),
        source_type TEXT CHECK (source_type IN ('vente', 'approvisionnement')),
        source_id INTEGER,
        motif TEXT,
        montant_total_millimes INTEGER NOT NULL
          CHECK (typeof(montant_total_millimes) = 'integer' AND montant_total_millimes > 0),
        montant_paye_millimes INTEGER NOT NULL DEFAULT 0 CHECK (typeof(montant_paye_millimes) = 'integer'),
        date_creation TEXT NOT NULL CHECK (date_creation GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        date_echeance TEXT
          CHECK (date_echeance IS NULL OR date_echeance GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        statut TEXT NOT NULL CHECK (statut IN ('ouvert', 'partiel', 'solde')),
        created_at TEXT NOT NULL,
        CHECK (montant_paye_millimes BETWEEN 0 AND montant_total_millimes),
        -- tied to a vente / approvisionnement, or to nothing: never half of each
        CHECK ((source_type IS NULL) = (source_id IS NULL)),
        CHECK (source_type IS NULL OR (type = 'client') = (source_type = 'vente')),
        -- statut is stored for fast filtering but can never disagree with the amounts
        CHECK (statut = CASE
          WHEN montant_paye_millimes = 0 THEN 'ouvert'
          WHEN montant_paye_millimes = montant_total_millimes THEN 'solde'
          ELSE 'partiel' END),
        UNIQUE (source_type, source_id)
      );

      INSERT INTO credits_new
        (id, type, contrepartie_nom, client_id, fournisseur_id, source_type, source_id,
         montant_total_millimes, montant_paye_millimes, date_creation, date_echeance, statut, created_at)
      SELECT id, type, contrepartie_nom, client_id, fournisseur_id, source_type, source_id,
             montant_total_millimes, montant_paye_millimes, date_creation, date_echeance, statut, created_at
        FROM credits;

      -- Keep the id counter, so the id of a credit deleted before is never handed out again.
      DELETE FROM sqlite_sequence WHERE name = 'credits_new';
      INSERT INTO sqlite_sequence (name, seq) SELECT 'credits_new', seq FROM sqlite_sequence WHERE name = 'credits';

      DROP TABLE credits;
      ALTER TABLE credits_new RENAME TO credits;
      CREATE INDEX credits_statut_echeance ON credits (statut, date_echeance);
    `),
};
