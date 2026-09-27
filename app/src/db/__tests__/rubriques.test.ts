import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createCaisse } from '../caisses';
import { DomainError } from '../errors';
import {
  createRubrique,
  deleteRubrique,
  listRubriques,
  listRubriquesAvecUsage,
  mergeRubrique,
  renameRubrique,
} from '../rubriques';
import { createTransaction, listTransactions } from '../transactions';

describe('rubriques', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await createMigratedTestDb();
  });

  afterEach(() => {
    db.close();
  });

  const noms = async (options?: Parameters<typeof listRubriques>[1]) =>
    (await listRubriques(db, options)).map((rubrique) => rubrique.nom);

  const idOf = async (nom: string) => {
    const rubrique = (await listRubriques(db)).find((r) => r.nom === nom);
    if (!rubrique) throw new Error(`no rubrique ${nom}`);
    return rubrique.id;
  };

  it('sorts alphabetically the French way, accented initials included', async () => {
    const all = await noms();

    expect(all.indexOf('Électricité')).toBeGreaterThan(all.indexOf('Eau'));
    expect(all.indexOf('Électricité')).toBeLessThan(all.indexOf('Engrais'));
  });

  it('offers only dépense rubriques (and two-way ones) for a dépense', async () => {
    await createRubrique(db, { nom: 'Vente paille', sens: 'les_deux' });

    const depenses = await noms({ sens: 'depense' });

    expect(depenses).toContain('Mazout');
    expect(depenses).toContain('Vente paille');
    expect(depenses).not.toContain('Alimentation caisse');
  });

  it("includes a caisse's own rubriques only for that caisse", async () => {
    const sgr = await createCaisse(db, { nom: 'SGR' });
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    await createRubrique(db, { nom: 'Topographe', sens: 'depense', caisseId: sgr });

    expect(await noms({ caisseId: sgr })).toContain('Topographe');
    expect(await noms({ caisseId: vignes })).not.toContain('Topographe');
    expect(await noms()).not.toContain('Topographe');
  });

  it('refuses a duplicate name, whatever the case', async () => {
    await expect(createRubrique(db, { nom: 'mazout', sens: 'depense' })).rejects.toThrow(DomainError);
  });

  it('refuses renaming onto an existing rubrique', async () => {
    const [transport] = (await listRubriques(db)).filter((r) => r.nom === 'Transport');

    await expect(renameRubrique(db, transport.id, 'MAZOUT')).rejects.toThrow(DomainError);
  });

  it('deletes a rubrique nobody uses', async () => {
    const [sondage] = (await listRubriques(db)).filter((r) => r.nom === 'Sondage');

    await deleteRubrique(db, sondage.id);

    expect(await noms()).not.toContain('Sondage');
  });

  it('lists every rubrique with how many entries use it', async () => {
    const caisse = await createCaisse(db, { nom: 'Vignes' });
    const mazout = await idOf('Mazout');
    await createTransaction(db, caisse, { date: '2026-01-01', designation: 'a', rubriqueId: mazout, depenseMillimes: 1000 });
    await createTransaction(db, caisse, { date: '2026-01-02', designation: 'b', rubriqueId: mazout, depenseMillimes: 1000 });

    const usage = await listRubriquesAvecUsage(db);

    expect(usage.find((r) => r.nom === 'Mazout')?.nbOperations).toBe(2);
    expect(usage.find((r) => r.nom === 'Zakat')?.nbOperations).toBe(0);
    expect(usage.map((r) => r.nom)).toEqual(await noms());
  });

  it('deletes a used rubrique and leaves its entries without a rubrique', async () => {
    const caisse = await createCaisse(db, { nom: 'Vignes' });
    await createTransaction(db, caisse, {
      date: '2026-01-01',
      designation: 'fuel',
      rubriqueId: await idOf('Mazout'),
      depenseMillimes: 5000,
    });

    expect(await deleteRubrique(db, await idOf('Mazout'))).toBe(1);

    const [entry] = await listTransactions(db, caisse);
    expect(entry).toMatchObject({ designation: 'fuel', rubriqueId: null, rubriqueNom: null, soldeMillimes: -5000 });
    expect(await noms()).not.toContain('Mazout');
  });

  it('merges a rubrique into another, moving its entries', async () => {
    const caisse = await createCaisse(db, { nom: 'Vignes' });
    const electricite = await idOf('Électricité');
    const steg = await idOf('STEG');
    await createTransaction(db, caisse, { date: '2026-01-01', designation: 'x', rubriqueId: electricite, depenseMillimes: 1000 });
    await createTransaction(db, caisse, { date: '2026-01-02', designation: 'y', rubriqueId: steg, depenseMillimes: 2000 });

    expect(await mergeRubrique(db, electricite, steg)).toBe(1);

    const usage = await listRubriquesAvecUsage(db);
    expect(usage.find((r) => r.nom === 'Électricité')).toBeUndefined();
    expect(usage.find((r) => r.nom === 'STEG')).toMatchObject({ nbOperations: 2, sens: 'depense' });
    expect((await listTransactions(db, caisse)).map((t) => t.rubriqueNom)).toEqual(['STEG', 'STEG']);
  });

  it('makes the target two-way when merging an entrée rubrique into a dépense one', async () => {
    await mergeRubrique(db, await idOf('Alimentation caisse'), await idOf('Divers'));

    expect((await listRubriques(db)).find((r) => r.nom === 'Divers')?.sens).toBe('les_deux');
  });

  it('refuses to merge a rubrique into itself', async () => {
    const mazout = await idOf('Mazout');

    await expect(mergeRubrique(db, mazout, mazout)).rejects.toThrow(DomainError);
  });

  it("refuses to merge into another caisse's own rubrique", async () => {
    const a = await createCaisse(db, { nom: 'A' });
    const b = await createCaisse(db, { nom: 'B' });
    const ownA = await createRubrique(db, { nom: 'Propre A', sens: 'depense', caisseId: a });
    const ownB = await createRubrique(db, { nom: 'Propre B', sens: 'depense', caisseId: b });

    await expect(mergeRubrique(db, ownA, ownB)).rejects.toThrow(DomainError);
    await expect(mergeRubrique(db, await idOf('Mazout'), ownB)).rejects.toThrow(DomainError);
    expect(await noms({ caisseId: a })).toContain('Propre A');
  });
});
