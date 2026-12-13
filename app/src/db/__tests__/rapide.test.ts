import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createCaisse } from '../caisses';
import { getDerniersChoix, getSuggestionsCaisse, setDerniersChoix } from '../rapide';
import { listRubriques } from '../rubriques';
import { createTransaction } from '../transactions';

describe('quick add', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createMigratedTestDb();
  });
  afterEach(() => db.close());

  it('remembers the last choices, and forgets one set to null', async () => {
    expect(await getDerniersChoix(db)).toEqual({ caisseId: null, siteId: null, sourceAchat: null, siteStockId: null });
    await setDerniersChoix(db, { caisseId: 3, sourceAchat: 'interne', siteStockId: 5 });
    await setDerniersChoix(db, { siteId: 2, sourceAchat: null });
    expect(await getDerniersChoix(db)).toEqual({ caisseId: 3, siteId: 2, sourceAchat: null, siteStockId: 5 });
  });

  it('suggests what he types most in the caisse on that side, with its last rubrique', async () => {
    const vignes = await createCaisse(db, { nom: 'Vignes' });
    const autre = await createCaisse(db, { nom: 'Céréales' });
    const rubrique = Object.fromEntries((await listRubriques(db)).map((r) => [r.nom, r.id]));
    const depense = (designation: string, rubriqueId: number | null, caisseId = vignes) =>
      createTransaction(db, caisseId, { date: '2026-09-01', designation, rubriqueId, depenseMillimes: 1000 });
    await depense('mazout', rubrique['Divers']);
    await depense('Mazout ', rubrique['Mazout']);
    await depense('mazout', rubrique['Mazout']);
    await depense('ouvriers', rubrique['Manœuvre']);
    await depense('ouvriers', rubrique['Manœuvre']);
    await depense('électricien', null);
    await depense('tracteur', rubrique['Location'], autre);
    await createTransaction(db, vignes, { date: '2026-09-02', designation: 'alimentation', entreeMillimes: 5000 });

    const { designations, rubriques } = await getSuggestionsCaisse(db, vignes, 'depense');
    expect(designations).toEqual([
      { designation: 'mazout', rubriqueId: rubrique['Mazout'] },
      { designation: 'ouvriers', rubriqueId: rubrique['Manœuvre'] },
      { designation: 'électricien', rubriqueId: null },
    ]);
    expect(rubriques.map((r) => r.nom)).toEqual(['Manœuvre', 'Mazout', 'Divers']);
    expect((await getSuggestionsCaisse(db, vignes, 'entree')).designations).toEqual([{ designation: 'alimentation', rubriqueId: null }]);
  });
});
