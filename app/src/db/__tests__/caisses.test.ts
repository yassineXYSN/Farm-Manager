import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createCaisse, deleteCaisse, listCaisses, updateCaisse } from '../caisses';
import { DomainError } from '../errors';
import { createRubrique, listRubriques } from '../rubriques';
import { createTransaction, listTransactions } from '../transactions';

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
      },
      {
        id: vignes,
        nom: 'Vignes',
        description: null,
        totalEntreesMillimes: 0,
        totalDepensesMillimes: 500_500,
        soldeMillimes: -500_500,
        nbOperations: 2,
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
});
