import { createTestDb } from '../../test-utils/createTestDb';
import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { initDatabase } from '../client';
import { runSqliteRoundTrip } from '../diagnostics';
import { DEFAULT_RUBRIQUES, findDefaultRubrique } from '../seed/rubriques';

// Every rubrique spelling in reference/caisse 2025 - 2026.xlsx: the values typed
// in the rows, the SUMIFS criteria and the labels of the "Répartition des
// dépenses" footers (see scripts/inspect_reference.py), plus the
// "alientation caisse" lines of vente vigne 2026.xlsx → Depense recette.
const REFERENCE_SPELLINGS = [
  // céréales rows
  'Manœuvre ', 'reparation et entretien ', 'mazout', 'divers ', "main-d'œuvre ", 'location ',
  'mazout ', 'divert', 'zakat ', 'divers', 'transport ', 'steg', 'eau pour ttt',
  'investissement ', 'ammonitre', 'électricité ',
  // Vignes rows
  'manœuvres ', 'construction depot', 'irrigation ', 'equipement', 'alimentation caisse am Md',
  'fumier ', 'fumier', 'fertilisation ', 'location engin ', 'matériel ', 'palissage ', 'steg ',
  'amenagement studio ', 'eau ',
  // Caisse rows / Depense recette
  'alimentation caisse', 'alientation caisse ',
  // footer SUMIFS criteria
  'Matériels', 'Gazoil', "Main d'oeuvre", 'location Engins', 'Réparation', 'Divers', 'Extra',
  'Engrais', 'Entretien', 'pièces de rechanges', 'Construction', 'Transport', 'Semences',
  'Pesticides', 'location parcelle', 'frais moisson', 'zaket', "Eau d'irrigation", 'plantes',
  'palissage', 'plantation', 'loyer', 'sondage', 'station',
  // footer labels
  'Gasoil', "Main d'œuvre", 'Location Engins', 'Achats Divers', 'Dépenses extra',
  'Pièces de rechange', 'STEG', 'pesticides', 'frais Moisson', 'Zaket', 'Plantation', 'satation',
];

const tableNames = async (db: TestDb) =>
  (
    await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      [],
    )
  ).map((row) => row.name);

describe('schema', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await createMigratedTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('creates every table of the data model', async () => {
    expect(await tableNames(db)).toEqual([
      'approvisionnements',
      'caisses',
      'clients',
      'credits',
      'employes',
      'fournisseurs',
      'mouvements_stock',
      'paiements_credit',
      'parametres',
      'pointages',
      'produits',
      'rubriques',
      'sites_stock',
      'sites_vente',
      'transactions',
      'ventes',
      'versements_employe',
    ]);
  });

  it('refuses an amount that is not whole millimes, even if a repository bug lets one through', async () => {
    const { lastInsertRowId: caisseId } = await db.runAsync(
      "INSERT INTO caisses (nom, created_at) VALUES ('Céréales', '2026-09-27T10:00:00Z')",
      [],
    );

    await expect(
      db.runAsync(
        "INSERT INTO transactions (caisse_id, date, designation, depense_millimes, created_at) VALUES (?, '2026-09-27', 'mazout', 1.5, '2026-09-27T10:00:00Z')",
        [caisseId],
      ),
    ).rejects.toThrow(/CHECK/);
  });

  it('seeds the default rubriques, with only "Alimentation caisse" as an entrée', async () => {
    const rows = await db.getAllAsync<{ nom: string; sens: string }>(
      'SELECT nom, sens FROM rubriques ORDER BY id',
      [],
    );

    expect(rows).toHaveLength(DEFAULT_RUBRIQUES.length);
    expect(rows.filter((row) => row.sens === 'entree').map((row) => row.nom)).toEqual(['Alimentation caisse']);
  });

  it('does not bring back a default rubrique he deleted when the app restarts', async () => {
    await db.runAsync("DELETE FROM rubriques WHERE nom = 'Sondage'", []);

    await initDatabase(db);

    const row = await db.getFirstAsync("SELECT id FROM rubriques WHERE nom = 'Sondage'", []);
    expect(row).toBeNull();
  });
});

describe('default rubriques', () => {
  it.each(REFERENCE_SPELLINGS)('file every spelling from his sheets, %j, under one default', (spelling) => {
    expect(findDefaultRubrique(spelling)).toBeDefined();
  });

  it('merge the variants the son asked to merge', () => {
    const nomOf = (spelling: string) => findDefaultRubrique(spelling)?.nom;

    expect(new Set(['mazout ', 'Gasoil', 'Gazoil'].map(nomOf))).toEqual(new Set(['Mazout']));
    expect(new Set(['Manœuvre ', 'manœuvres ', "main-d'œuvre ", "Main d'oeuvre"].map(nomOf))).toEqual(
      new Set(['Manœuvre']),
    );
    expect(new Set(['divers ', 'divert', 'Achats Divers'].map(nomOf))).toEqual(new Set(['Divers']));
  });

  it('have unique names', () => {
    const noms = DEFAULT_RUBRIQUES.map((rubrique) => rubrique.nom.toLowerCase());
    expect(new Set(noms).size).toBe(noms.length);
  });
});

describe('initDatabase on the Phase 0 database already on the phone', () => {
  it('migrates a database that only holds the diagnostic table', async () => {
    const db = createTestDb();
    await runSqliteRoundTrip(db);

    await initDatabase(db);

    expect(await tableNames(db)).toContain('transactions');
    expect((await runSqliteRoundTrip(db)).totalPings).toBe(2);
    db.close();
  });
});
