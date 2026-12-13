import type { Migration } from '../migrate';

// Inventory (Stock) and personnel (Employés). Only CREATE TABLE / INDEX: every
// row already on the phone is kept as it is.
// The SQL is written out here, not imported: a shipped migration never changes.
//
// Quantities are whole thousandths (5,2 l = 5200), like money in millimes: a
// stock sum is then exact however many movements there are. A pointage counts
// in half days (1 = demi-journée, 2 = journée; absent = no row) and keeps the
// day rate it was recorded at, so a raise never rewrites the past.
const ISO_DATE = "GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'";
const nonBlank = (column: string) => `length(trim(${column})) > 0`;
const entier = (column: string) => `typeof(${column}) = 'integer'`;

export const stockEmployes: Migration = {
  version: 7,
  name: 'stock_employes',
  up: (db) =>
    db.execAsync(`
      CREATE TABLE produits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL CHECK (${nonBlank('nom')}),
        unite TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX produits_nom_unique ON produits (nom COLLATE NOCASE);

      CREATE TABLE sites_stock (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL CHECK (${nonBlank('nom')}),
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX sites_stock_nom_unique ON sites_stock (nom COLLATE NOCASE);

      CREATE TABLE mouvements_stock (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        produit_id INTEGER NOT NULL REFERENCES produits (id),
        site_id INTEGER NOT NULL REFERENCES sites_stock (id),
        date TEXT NOT NULL CHECK (date ${ISO_DATE}),
        sens TEXT NOT NULL CHECK (sens IN ('entree', 'sortie')),
        quantite_milli INTEGER NOT NULL CHECK (${entier('quantite_milli')} AND quantite_milli > 0),
        note TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX mouvements_stock_produit ON mouvements_stock (produit_id, date, id);
      CREATE INDEX mouvements_stock_site ON mouvements_stock (site_id);

      CREATE TABLE employes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL CHECK (${nonBlank('nom')}),
        telephone TEXT,
        poste TEXT,
        salaire_jour_millimes INTEGER NOT NULL CHECK (${entier('salaire_jour_millimes')} AND salaire_jour_millimes >= 0),
        actif INTEGER NOT NULL DEFAULT 1 CHECK (actif IN (0, 1)),
        note TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX employes_nom_unique ON employes (nom COLLATE NOCASE);

      CREATE TABLE pointages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employe_id INTEGER NOT NULL REFERENCES employes (id),
        date TEXT NOT NULL CHECK (date ${ISO_DATE}),
        demi_journees INTEGER NOT NULL CHECK (demi_journees IN (1, 2)),
        taux_millimes INTEGER NOT NULL CHECK (${entier('taux_millimes')} AND taux_millimes >= 0),
        UNIQUE (employe_id, date)
      );

      CREATE TABLE versements_employe (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employe_id INTEGER NOT NULL REFERENCES employes (id),
        date TEXT NOT NULL CHECK (date ${ISO_DATE}),
        type TEXT NOT NULL CHECK (type IN ('salaire', 'avance')),
        montant_millimes INTEGER NOT NULL CHECK (${entier('montant_millimes')} AND montant_millimes > 0),
        note TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX versements_employe_employe ON versements_employe (employe_id, date, id);
    `),
};
