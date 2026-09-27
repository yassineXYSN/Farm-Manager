import type { Migration } from '../migrate';

// Money columns hold whole millimes: the CHECKs reject anything that is not an
// integer, as a last line of defence behind the repositories.
const ISO_DATE = "GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'";
const millimes = (column: string) => `typeof(${column}) = 'integer'`;
const nonBlank = (column: string) => `length(trim(${column})) > 0`;

export const schema: Migration = {
  version: 1,
  name: 'schema',
  up: (db) =>
    db.execAsync(`
      CREATE TABLE caisses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL CHECK (${nonBlank('nom')}),
        description TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX caisses_nom_unique ON caisses (nom COLLATE NOCASE);

      CREATE TABLE rubriques (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL CHECK (${nonBlank('nom')}),
        sens TEXT NOT NULL CHECK (sens IN ('entree', 'depense', 'les_deux')),
        caisse_id INTEGER REFERENCES caisses (id),
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX rubriques_nom_unique ON rubriques (nom COLLATE NOCASE, ifnull(caisse_id, 0));

      CREATE TABLE transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        caisse_id INTEGER NOT NULL REFERENCES caisses (id),
        date TEXT NOT NULL CHECK (date ${ISO_DATE}),
        designation TEXT NOT NULL DEFAULT '',
        rubrique_id INTEGER REFERENCES rubriques (id),
        entree_millimes INTEGER NOT NULL DEFAULT 0 CHECK (${millimes('entree_millimes')} AND entree_millimes >= 0),
        depense_millimes INTEGER NOT NULL DEFAULT 0 CHECK (${millimes('depense_millimes')} AND depense_millimes >= 0),
        apporteur TEXT,
        note TEXT,
        photo_uri TEXT,
        created_at TEXT NOT NULL,
        CHECK (entree_millimes = 0 OR depense_millimes = 0)
      );
      CREATE INDEX transactions_caisse_date ON transactions (caisse_id, date, id);
      CREATE INDEX transactions_rubrique ON transactions (rubrique_id);

      CREATE TABLE sites_vente (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL CHECK (${nonBlank('nom')}),
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX sites_vente_nom_unique ON sites_vente (nom COLLATE NOCASE);

      CREATE TABLE clients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL CHECK (${nonBlank('nom')}),
        telephone TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX clients_nom_unique ON clients (nom COLLATE NOCASE);

      CREATE TABLE ventes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        site_id INTEGER NOT NULL REFERENCES sites_vente (id),
        date TEXT NOT NULL CHECK (date ${ISO_DATE}),
        montant_millimes INTEGER NOT NULL CHECK (${millimes('montant_millimes')} AND montant_millimes > 0),
        client_id INTEGER REFERENCES clients (id),
        montant_credit_millimes INTEGER NOT NULL DEFAULT 0 CHECK (${millimes('montant_credit_millimes')}),
        note TEXT,
        created_at TEXT NOT NULL,
        CHECK (montant_credit_millimes BETWEEN 0 AND montant_millimes),
        CHECK (montant_credit_millimes = 0 OR client_id IS NOT NULL)
      );
      CREATE INDEX ventes_site_date ON ventes (site_id, date, id);

      CREATE TABLE fournisseurs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL CHECK (${nonBlank('nom')}),
        telephone TEXT,
        adresse TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX fournisseurs_nom_unique ON fournisseurs (nom COLLATE NOCASE);

      CREATE TABLE approvisionnements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source TEXT NOT NULL CHECK (source IN ('interne', 'externe')),
        date TEXT NOT NULL CHECK (date ${ISO_DATE}),
        produit TEXT NOT NULL CHECK (${nonBlank('produit')}),
        quantite REAL CHECK (quantite IS NULL OR quantite > 0),
        unite TEXT,
        valeur_millimes INTEGER NOT NULL CHECK (${millimes('valeur_millimes')} AND valeur_millimes > 0),
        num_bon_livraison TEXT,
        fournisseur_id INTEGER REFERENCES fournisseurs (id),
        montant_credit_millimes INTEGER NOT NULL DEFAULT 0 CHECK (${millimes('montant_credit_millimes')}),
        photo_uri TEXT,
        ocr_raw_text TEXT,
        note TEXT,
        created_at TEXT NOT NULL,
        CHECK (montant_credit_millimes BETWEEN 0 AND valeur_millimes),
        CHECK (montant_credit_millimes = 0 OR fournisseur_id IS NOT NULL)
      );
      CREATE INDEX approvisionnements_source_date ON approvisionnements (source, date, id);

      CREATE TABLE credits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL CHECK (type IN ('client', 'fournisseur')),
        contrepartie_nom TEXT NOT NULL CHECK (${nonBlank('contrepartie_nom')}),
        client_id INTEGER REFERENCES clients (id),
        fournisseur_id INTEGER REFERENCES fournisseurs (id),
        source_type TEXT NOT NULL CHECK (source_type IN ('vente', 'approvisionnement')),
        source_id INTEGER NOT NULL,
        montant_total_millimes INTEGER NOT NULL CHECK (${millimes('montant_total_millimes')} AND montant_total_millimes > 0),
        montant_paye_millimes INTEGER NOT NULL DEFAULT 0 CHECK (${millimes('montant_paye_millimes')}),
        date_creation TEXT NOT NULL CHECK (date_creation ${ISO_DATE}),
        date_echeance TEXT CHECK (date_echeance IS NULL OR date_echeance ${ISO_DATE}),
        statut TEXT NOT NULL CHECK (statut IN ('ouvert', 'partiel', 'solde')),
        created_at TEXT NOT NULL,
        CHECK (montant_paye_millimes BETWEEN 0 AND montant_total_millimes),
        CHECK ((type = 'client') = (source_type = 'vente')),
        -- statut is stored for fast filtering but can never disagree with the amounts
        CHECK (statut = CASE
          WHEN montant_paye_millimes = 0 THEN 'ouvert'
          WHEN montant_paye_millimes = montant_total_millimes THEN 'solde'
          ELSE 'partiel' END),
        UNIQUE (source_type, source_id)
      );
      CREATE INDEX credits_statut_echeance ON credits (statut, date_echeance);

      CREATE TABLE paiements_credit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        credit_id INTEGER NOT NULL REFERENCES credits (id),
        date TEXT NOT NULL CHECK (date ${ISO_DATE}),
        montant_millimes INTEGER NOT NULL CHECK (${millimes('montant_millimes')} AND montant_millimes > 0),
        note TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX paiements_credit_credit ON paiements_credit (credit_id, date, id);
    `),
};
