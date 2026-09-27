import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createCaisse } from '../caisses';
import { DomainError } from '../errors';
import { createRubrique, deleteRubrique, listRubriques, renameRubrique } from '../rubriques';
import { createTransaction } from '../transactions';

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

  it('refuses to delete a rubrique still used, and says by how many entries', async () => {
    const caisse = await createCaisse(db, { nom: 'Vignes' });
    const [mazout] = (await listRubriques(db)).filter((r) => r.nom === 'Mazout');
    await createTransaction(db, caisse, { date: '2025-10-07', designation: 'mazout', rubriqueId: mazout.id, depenseMillimes: 1 });
    await createTransaction(db, caisse, { date: '2025-10-08', designation: 'mazout', rubriqueId: mazout.id, depenseMillimes: 1 });

    await expect(deleteRubrique(db, mazout.id)).rejects.toThrow(/2 opérations/);
  });
});
