import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createTestDb } from '../../test-utils/createTestDb';
import {
  createApprovisionnement,
  deleteApprovisionnement,
  getApprovisionnement,
  updateApprovisionnement,
  type ApprovisionnementInput,
} from '../approvisionnement';
import { createCaisse, deleteCaisse } from '../caisses';
import { configureDatabase } from '../client';
import { DomainError } from '../errors';
import { migrate } from '../migrate';
import { listRubriques } from '../rubriques';
import { MIGRATIONS } from '../migrations';
import { deleteTransaction, listTransactions, updateTransaction } from '../transactions';

const now = '2026-09-29T10:00:00.000Z';

describe('migration 6 keeps what is on the phone', () => {
  it('upgrading a version 5 database changes no row and adds two empty columns', async () => {
    const db = createTestDb();
    await configureDatabase(db);
    await migrate(db, MIGRATIONS.slice(0, 5));
    await db.execAsync(`
      INSERT INTO caisses (id, nom, created_at) VALUES (1, 'Vigne', '${now}');
      INSERT INTO transactions (id, caisse_id, date, designation, depense_millimes, created_at)
        VALUES (1, 1, '2026-09-01', 'mazout', 400000, '${now}'), (2, 1, '2026-09-02', 'alimentation', 0, '${now}');
      INSERT INTO fournisseurs (id, nom, created_at) VALUES (1, 'Agil', '${now}');
      INSERT INTO approvisionnements (id, source, date, produit, valeur_millimes, fournisseur_id, montant_credit_millimes, created_at)
        VALUES (1, 'interne', '2026-09-03', 'Engrais', 900000, 1, 300000, '${now}');
    `);
    const avant = {
      t: await db.getAllAsync('SELECT * FROM transactions ORDER BY id', []),
      a: await db.getAllAsync('SELECT * FROM approvisionnements ORDER BY id', []),
      rubriques: await db.getAllAsync('SELECT * FROM rubriques ORDER BY id', []),
    };

    await migrate(db, MIGRATIONS);

    const apres = {
      t: await db.getAllAsync<Record<string, unknown>>('SELECT * FROM transactions ORDER BY id', []),
      a: await db.getAllAsync<Record<string, unknown>>('SELECT * FROM approvisionnements ORDER BY id', []),
      rubriques: await db.getAllAsync('SELECT * FROM rubriques ORDER BY id', []),
    };
    const sans = (rows: Record<string, unknown>[], colonne: string) =>
      rows.map(({ [colonne]: valeur, ...reste }) => {
        expect(valeur).toBeNull();
        return reste;
      });
    expect(sans(apres.t, 'approvisionnement_id')).toEqual(avant.t);
    expect(sans(apres.a, 'caisse_id')).toEqual(avant.a);
    expect(apres.rubriques).toEqual(avant.rubriques);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version).toBe(6);
    expect(await db.getAllAsync('PRAGMA foreign_key_check', [])).toEqual([]);
    db.close();
  });
});

const engrais: ApprovisionnementInput = {
  source: 'interne',
  date: '2026-09-10',
  produit: 'Engrais',
  valeurMillimes: 900_000,
  fournisseurNom: 'Agil',
};

describe('an approvisionnement de notre société paid from a caisse', () => {
  let db: TestDb;
  let caisseId: number;
  beforeEach(async () => {
    db = await createMigratedTestDb();
    caisseId = await createCaisse(db, { nom: 'Vignes' });
  });
  afterEach(() => db.close());

  const depenses = () => listTransactions(db, caisseId);

  it('adds its full value as a dépense in the caisse, under the rubrique its product names', async () => {
    const id = await createApprovisionnement(db, { ...engrais, caisseId });
    const [ligne] = await depenses();
    expect(ligne).toMatchObject({ date: '2026-09-10', designation: 'Engrais', depenseMillimes: 900_000, entreeMillimes: 0, rubriqueNom: 'Engrais' });
    expect(ligne.approvisionnementId).toBe(id);
    expect(ligne.soldeMillimes).toBe(-900_000);
    expect(await getApprovisionnement(db, id)).toMatchObject({ caisseId, caisseNom: 'Vignes', depenseId: ligne.id });
  });

  it('finds the rubrique from a word of the product, or uses the one chosen', async () => {
    await createApprovisionnement(db, { ...engrais, produit: 'Gasoil 200 L', caisseId });
    const semences = (await listRubriques(db)).find((r) => r.nom === 'Semences');
    await createApprovisionnement(db, { ...engrais, produit: 'Blé dur', caisseId, rubriqueId: semences?.id });
    expect((await depenses()).map((t) => t.rubriqueNom)).toEqual(['Mazout', 'Semences']);
  });

  it('counts the full value even when part of it is à crédit', async () => {
    await createApprovisionnement(db, { ...engrais, caisseId, montantCreditMillimes: 400_000 });
    expect((await depenses())[0].depenseMillimes).toBe(900_000);
  });

  it('adds nothing without a caisse, or for a purchase hors société', async () => {
    await createApprovisionnement(db, engrais);
    await createApprovisionnement(db, { ...engrais, source: 'externe', caisseId });
    expect(await depenses()).toHaveLength(0);
  });

  it('files a product no rubrique names under one Approvisionnement rubrique', async () => {
    await createApprovisionnement(db, { ...engrais, produit: 'Sacs plastique', caisseId });
    await createApprovisionnement(db, { ...engrais, produit: 'Fil de fer', caisseId });
    expect((await depenses()).map((t) => t.rubriqueNom)).toEqual(['Approvisionnement', 'Approvisionnement']);
    const rows = await db.getAllAsync('SELECT id FROM rubriques WHERE nom = ? COLLATE NOCASE', ['Approvisionnement']);
    expect(rows).toHaveLength(1);
  });

  it('follows the purchase when it is edited, moved to another caisse or made hors société', async () => {
    const autre = await createCaisse(db, { nom: 'Céréales' });
    const id = await createApprovisionnement(db, { ...engrais, caisseId });
    await updateApprovisionnement(db, id, { ...engrais, produit: 'Engrais NPK', valeurMillimes: 1_000_000, date: '2026-09-11', caisseId });
    expect(await depenses()).toMatchObject([{ designation: 'Engrais NPK', depenseMillimes: 1_000_000, date: '2026-09-11' }]);
    await updateApprovisionnement(db, id, { ...engrais, caisseId: autre });
    expect(await depenses()).toHaveLength(0);
    expect(await listTransactions(db, autre)).toHaveLength(1);
    await updateApprovisionnement(db, id, { ...engrais, source: 'externe', caisseId: autre });
    expect(await listTransactions(db, autre)).toHaveLength(0);
    expect(await db.getFirstAsync('SELECT caisse_id FROM approvisionnements WHERE id = ?', [id])).toEqual({ caisse_id: null });
  });

  it('is removed with the purchase', async () => {
    const id = await createApprovisionnement(db, { ...engrais, caisseId });
    await deleteApprovisionnement(db, id);
    expect(await depenses()).toHaveLength(0);
  });

  it('cannot be edited or deleted from the caisse', async () => {
    await createApprovisionnement(db, { ...engrais, caisseId });
    const [ligne] = await depenses();
    await expect(deleteTransaction(db, ligne.id)).rejects.toThrow(DomainError);
    await expect(updateTransaction(db, ligne.id, { date: '2026-09-10', designation: 'x', depenseMillimes: 1 })).rejects.toThrow(DomainError);
    expect(await depenses()).toHaveLength(1);
  });

  it('deleting the caisse keeps the purchase, now without a caisse', async () => {
    const id = await createApprovisionnement(db, { ...engrais, caisseId });
    await deleteCaisse(db, caisseId);
    expect(await db.getFirstAsync('SELECT caisse_id FROM approvisionnements WHERE id = ?', [id])).toEqual({ caisse_id: null });
    expect(await db.getAllAsync('PRAGMA foreign_key_check', [])).toEqual([]);
  });
});
