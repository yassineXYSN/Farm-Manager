import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { accepteEntrees, assertEntreeAutorisee, createCaisse, deleteCaisse, getCaisse, listCaisses, totauxParGlobale, updateCaisse } from '../caisses';
import { DomainError } from '../errors';
import { createRubrique, listRubriques } from '../rubriques';
import { createTransaction, listTransactions } from '../transactions';

const DT = 1000;

describe('caisses', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await createMigratedTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('lists each caisse with its totals and solde, negative when it only has dépenses', async () => {
    const alimentation = await createCaisse(db, { nom: 'Caisse', description: 'Alimentation caisse' });
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    await createTransaction(db, alimentation, { date: '2025-10-06', designation: 'alimentation', entreeMillimes: 950_000 });
    await createTransaction(db, vignes, { date: '2025-10-06', designation: 'manœuvre', depenseMillimes: 300_000 });
    await createTransaction(db, vignes, { date: '2025-10-07', designation: 'mazout', depenseMillimes: 200_500 });

    expect(await listCaisses(db)).toEqual([
      {
        id: alimentation,
        nom: 'Caisse',
        description: 'Alimentation caisse',
        totalEntreesMillimes: 950_000,
        totalDepensesMillimes: 0,
        soldeMillimes: 950_000,
        nbOperations: 1,
        globale: false,
        aPart: false,
        groupeId: null,
      },
      {
        id: vignes,
        nom: 'Vignes',
        description: null,
        totalEntreesMillimes: 0,
        totalDepensesMillimes: 500_500,
        soldeMillimes: -500_500,
        nbOperations: 2,
        globale: false,
        aPart: false,
        groupeId: null,
      },
    ]);
  });

  it('refuses two caisses with the same name, whatever the case', async () => {
    await createCaisse(db, { nom: 'Céréales' });

    await expect(createCaisse(db, { nom: ' céréales ' })).rejects.toThrow(DomainError);
  });

  it('refuses a caisse without a name', async () => {
    await expect(createCaisse(db, { nom: '  ' })).rejects.toThrow(DomainError);
  });

  it('renames a caisse', async () => {
    const id = await createCaisse(db, { nom: 'SGR' });

    await updateCaisse(db, id, { nom: 'Caisse SGR', description: 'chantier' });

    expect((await listCaisses(db))[0]).toMatchObject({ nom: 'Caisse SGR', description: 'chantier' });
  });

  it('refuses a rename onto the name of another caisse', async () => {
    await createCaisse(db, { nom: 'Vignes' });
    const sgr = await createCaisse(db, { nom: 'SGR' });

    await expect(updateCaisse(db, sgr, { nom: 'VIGNES' })).rejects.toThrow(DomainError);
  });

  it('deletes a caisse together with its entries and its own rubriques', async () => {
    const sgr = await createCaisse(db, { nom: 'SGR' });
    await createTransaction(db, sgr, { date: '2026-08-17', designation: 'trax', depenseMillimes: 1_800_000 });
    await createRubrique(db, { nom: 'Topographe', sens: 'depense', caisseId: sgr });

    await deleteCaisse(db, sgr);

    expect(await listCaisses(db)).toEqual([]);
    expect(await listTransactions(db, sgr)).toEqual([]);
    expect((await listRubriques(db, { caisseId: sgr })).map((r) => r.nom)).not.toContain('Topographe');
  });

  it('reads one caisse with its totals', async () => {
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    await createCaisse(db, { nom: 'Céréales' });
    await createTransaction(db, vignes, { date: '2026-01-01', designation: 'a', depenseMillimes: 3000 });

    expect(await getCaisse(db, vignes)).toEqual({
      id: vignes,
      nom: 'Vignes',
      description: null,
      totalEntreesMillimes: 0,
      totalDepensesMillimes: 3000,
      soldeMillimes: -3000,
      nbOperations: 1,
      globale: false,
      aPart: false,
      groupeId: null,
    });
    expect(await getCaisse(db, 999)).toBeNull();
  });

  it('returns the photos of the entries it deletes, so their files can be removed', async () => {
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    const autre = await createCaisse(db, { nom: 'Autre' });
    await createTransaction(db, vignes, { date: '2026-01-01', designation: 'a', depenseMillimes: 1, photoUri: 'file:///a.jpg' });
    await createTransaction(db, vignes, { date: '2026-01-01', designation: 'b', depenseMillimes: 1 });
    await createTransaction(db, autre, { date: '2026-01-01', designation: 'c', depenseMillimes: 1, photoUri: 'file:///c.jpg' });

    expect(await deleteCaisse(db, vignes)).toEqual(['file:///a.jpg']);
  });

  describe('which caisse takes entrées (R28)', () => {
    const g = { globale: true, groupeId: null };
    const sous = { globale: false, groupeId: 1 };
    const libre = { globale: false, groupeId: null };

    it('a global caisse, or one under no global caisse; not one attached to a global caisse', () => {
      expect(accepteEntrees(g)).toBe(true);
      expect(accepteEntrees(sous)).toBe(false);
      expect(accepteEntrees(libre)).toBe(true);
    });

    it('is checked from the database too, naming the global caisse', async () => {
      const vigne = await createCaisse(db, { nom: 'Vigne' });
      await expect(assertEntreeAutorisee(db, vigne)).resolves.toBeUndefined();
      const globale = await createCaisse(db, { nom: 'Alimentation caisse', globale: true, membres: [vigne] });

      await expect(assertEntreeAutorisee(db, globale)).resolves.toBeUndefined();
      await expect(assertEntreeAutorisee(db, vigne)).rejects.toThrow('« Alimentation caisse »');
    });
  });

  describe('several global caisses (1.5.0)', () => {
    it('lets a second global caisse exist, each with the caisses chosen for it', async () => {
      const a = await createCaisse(db, { nom: 'Caisse A', globale: true });
      const b = await createCaisse(db, { nom: 'Caisse B', globale: true });
      const vigne = await createCaisse(db, { nom: 'Vigne', groupeId: a });
      const ble = await createCaisse(db, { nom: 'Blé', groupeId: b });
      const libre = await createCaisse(db, { nom: 'Libre', groupeId: null });

      const par = Object.fromEntries((await listCaisses(db)).map((c) => [c.id, c.groupeId]));
      expect([par[a], par[b], par[vigne], par[ble], par[libre]]).toEqual([null, null, a, b, null]);
      await expect(assertEntreeAutorisee(db, vigne)).rejects.toThrow('« Caisse A »');
      await expect(assertEntreeAutorisee(db, ble)).rejects.toThrow('« Caisse B »');
      await expect(assertEntreeAutorisee(db, libre)).resolves.toBeUndefined();
    });

    it('puts a caisse created without a choice under the only global caisse, and under none when there are two', async () => {
      const a = await createCaisse(db, { nom: 'Caisse A', globale: true });
      const un = await createCaisse(db, { nom: 'Un' });
      await createCaisse(db, { nom: 'Caisse B', globale: true });
      const deux = await createCaisse(db, { nom: 'Deux' });

      expect((await getCaisse(db, un))?.groupeId).toBe(a);
      expect((await getCaisse(db, deux))?.groupeId).toBeNull();
    });

    it('refuses to attach a caisse to something that is not a global caisse', async () => {
      const simple = await createCaisse(db, { nom: 'Simple', groupeId: null });
      await expect(createCaisse(db, { nom: 'X', groupeId: simple })).rejects.toThrow(DomainError);
    });

    it('attaches and frees caisses from the global caisse itself, keeping the others', async () => {
      const a = await createCaisse(db, { nom: 'Caisse A', globale: true });
      const x = await createCaisse(db, { nom: 'X', groupeId: null });
      const y = await createCaisse(db, { nom: 'Y', groupeId: null });
      const b = await createCaisse(db, { nom: 'Caisse B', globale: true, membres: [x, y] });
      await updateCaisse(db, b, { nom: 'Caisse B', globale: true, membres: [y] });

      const par = Object.fromEntries((await listCaisses(db)).map((c) => [c.id, c.groupeId]));
      expect([par[x], par[y]]).toEqual([null, b]);
      expect(par[a]).toBeNull();
    });

    it('totals each global caisse: its own solde plus its attached caisses, the free ones in none', async () => {
      const a = await createCaisse(db, { nom: 'Caisse A', globale: true });
      const b = await createCaisse(db, { nom: 'Caisse B', globale: true });
      const vigne = await createCaisse(db, { nom: 'Vigne', groupeId: a });
      const ble = await createCaisse(db, { nom: 'Blé', groupeId: b });
      const libre = await createCaisse(db, { nom: 'Libre', groupeId: null });
      await createTransaction(db, a, { date: '2026-10-01', designation: 'apport', entreeMillimes: 1000 * DT });
      await createTransaction(db, b, { date: '2026-10-01', designation: 'apport', entreeMillimes: 400 * DT });
      await createTransaction(db, vigne, { date: '2026-10-02', designation: 'mazout', depenseMillimes: 150 * DT });
      await createTransaction(db, ble, { date: '2026-10-02', designation: 'semences', depenseMillimes: 500 * DT });
      await createTransaction(db, libre, { date: '2026-10-02', designation: 'divers', entreeMillimes: 70 * DT });

      expect(totauxParGlobale(await listCaisses(db))).toEqual([
        { id: a, nom: 'Caisse A', totalMillimes: 850 * DT, nbCaisses: 1 },
        { id: b, nom: 'Caisse B', totalMillimes: -100 * DT, nbCaisses: 1 },
      ]);
    });

    it('frees every caisse when the list of members is emptied', async () => {
      const x = await createCaisse(db, { nom: 'X', groupeId: null });
      const y = await createCaisse(db, { nom: 'Y', groupeId: null });
      const a = await createCaisse(db, { nom: 'Caisse A', globale: true, membres: [x, y] });
      expect((await getCaisse(db, x))?.groupeId).toBe(a);

      await updateCaisse(db, a, { nom: 'Caisse A', globale: true, membres: [] });

      expect((await getCaisse(db, x))?.groupeId).toBeNull();
      expect((await getCaisse(db, y))?.groupeId).toBeNull();
    });

    it('leaves the members alone when `membres` is left out, and the caisse where it is when `groupeId` is', async () => {
      const a = await createCaisse(db, { nom: 'Caisse A', globale: true });
      const x = await createCaisse(db, { nom: 'X', groupeId: a });

      await updateCaisse(db, a, { nom: 'Caisse A bis', globale: true });
      await updateCaisse(db, x, { nom: 'X renommée' });

      expect((await getCaisse(db, x))?.groupeId).toBe(a);
      expect((await getCaisse(db, a))?.nom).toBe('Caisse A bis');
    });

    it('moves a caisse from one global caisse to another by attaching it to the second', async () => {
      const a = await createCaisse(db, { nom: 'Caisse A', globale: true });
      const x = await createCaisse(db, { nom: 'X', groupeId: a });
      const b = await createCaisse(db, { nom: 'Caisse B', globale: true, membres: [x] });

      expect((await getCaisse(db, x))?.groupeId).toBe(b);
      await expect(assertEntreeAutorisee(db, x)).rejects.toThrow('« Caisse B »');
    });

    it('frees the caisses under a global caisse that is deleted or no longer global', async () => {
      const a = await createCaisse(db, { nom: 'Caisse A', globale: true });
      const b = await createCaisse(db, { nom: 'Caisse B', globale: true });
      const x = await createCaisse(db, { nom: 'X', groupeId: a });
      const y = await createCaisse(db, { nom: 'Y', groupeId: b });

      await deleteCaisse(db, a);
      await updateCaisse(db, b, { nom: 'Caisse B', globale: false });

      expect((await getCaisse(db, x))?.groupeId).toBeNull();
      expect((await getCaisse(db, y))?.groupeId).toBeNull();
    });
  });
});
