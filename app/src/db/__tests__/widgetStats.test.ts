import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createTestDb } from '../../test-utils/createTestDb';
import { createStandaloneCredit as creerCredit, recordPaiement, type StandaloneCreditInput } from '../credits';
import { getResumeCaisses, getTotauxCredits } from '../stats';
import type { Db } from '../types';
import { lireChiffresFerme } from '../widgetStats';

const DT = 1000;
const AUJOURDHUI = '2026-10-15';

// Raw SQL, so these rows do not depend on which caisse the app lets take an entrée.
async function caisse(db: Db, nom: string, globale = false): Promise<number> {
  const { lastInsertRowId } = await db.runAsync('INSERT INTO caisses (nom, globale, created_at) VALUES (?, ?, ?)', [
    nom,
    globale ? 1 : 0,
    '2026-01-01T00:00:00.000Z',
  ]);
  return lastInsertRowId;
}

async function mouvement(db: Db, caisseId: number, date: string, { entree = 0, depense = 0 }: { entree?: number; depense?: number }) {
  await db.runAsync(
    'INSERT INTO transactions (caisse_id, date, designation, entree_millimes, depense_millimes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [caisseId, date, 'test', entree, depense, '2026-01-01T00:00:00.000Z'],
  );
}

const credit = (db: Db, input: Omit<StandaloneCreditInput, 'motif'>) => creerCredit(db, { motif: 'test', ...input });

let db: TestDb;

beforeEach(async () => {
  db = await createMigratedTestDb();
});

afterEach(() => {
  db.close();
});

describe('lireChiffresFerme', () => {
  it('computes the four figures of a small farm worked out by hand', async () => {
    // Caisse « Alimentation » (globale): 10 000 in, 100 out on 08/10 → solde 9 900.
    // Caisse « Céréales »: 2 500 on 10/09 and 400 on 02/10 → solde −2 900.
    // Caisse « Vignes »: 1 250,500 on 03/10 and 300 on 20/10/2025 → solde −1 550,500.
    // Total caisses = 9 900 − 2 900 − 1 550,500 = 5 449,500.
    // Dépenses of October 2026 only (not September, not October 2025): 100 + 400 + 1 250,500 = 1 750,500.
    const alimentation = await caisse(db, 'Alimentation', true);
    const cereales = await caisse(db, 'Céréales');
    const vignes = await caisse(db, 'Vignes');
    await mouvement(db, alimentation, '2026-09-02', { entree: 10_000 * DT });
    await mouvement(db, alimentation, '2026-10-08', { depense: 100 * DT });
    await mouvement(db, cereales, '2026-09-10', { depense: 2_500 * DT });
    await mouvement(db, cereales, '2026-10-02', { depense: 400 * DT });
    await mouvement(db, vignes, '2026-10-03', { depense: 1_250_500 });
    await mouvement(db, vignes, '2025-10-20', { depense: 300 * DT });

    // Créances: Karim 1 700 − 700 repaid = 1 000 (due 01/10: overdue), Chedly 500 (due 01/11), Anis 300 settled → 1 500.
    // Dettes: Coop 800 (due 10/10: overdue), Station Agil 250 (no due date) → 1 050.
    const karim = await credit(db, { type: 'client', nom: 'Karim', montantMillimes: 1_700 * DT, date: '2026-09-02', dateEcheance: '2026-10-01' });
    await recordPaiement(db, karim, { date: '2026-09-20', montantMillimes: 700 * DT });
    await credit(db, { type: 'client', nom: 'Chedly', montantMillimes: 500 * DT, date: '2026-09-05', dateEcheance: '2026-11-01' });
    const anis = await credit(db, { type: 'client', nom: 'Anis', montantMillimes: 300 * DT, date: '2026-09-06' });
    await recordPaiement(db, anis, { date: '2026-09-07', montantMillimes: 300 * DT });
    await credit(db, { type: 'fournisseur', nom: 'Coop', montantMillimes: 800 * DT, date: '2026-09-08', dateEcheance: '2026-10-10' });
    await credit(db, { type: 'fournisseur', nom: 'Station Agil', montantMillimes: 250 * DT, date: '2026-09-09' });

    expect(await lireChiffresFerme(db, AUJOURDHUI)).toEqual({
      totalCaissesMillimes: 5_449_500,
      creancesMillimes: 1_500 * DT,
      dettesMillimes: 1_050 * DT,
      nbCreancesEnRetard: 1,
      nbDettesEnRetard: 1,
      depensesMoisMillimes: 1_750_500,
    });
  });

  it('gives the same numbers as the Accueil and the Crédits screen', async () => {
    const globale = await caisse(db, 'Alimentation', true);
    const vignes = await caisse(db, 'Vignes');
    await mouvement(db, globale, '2026-10-01', { entree: 800 * DT });
    await mouvement(db, vignes, '2026-10-02', { depense: 1_250 * DT });
    await credit(db, { type: 'client', nom: 'Karim', montantMillimes: 90 * DT, date: '2026-10-03', dateEcheance: '2026-10-04' });

    const chiffres = await lireChiffresFerme(db, AUJOURDHUI);
    const credits = await getTotauxCredits(db, AUJOURDHUI);

    expect(chiffres?.totalCaissesMillimes).toBe((await getResumeCaisses(db)).totalSoldeMillimes);
    expect(chiffres?.creancesMillimes).toBe(credits.creancesMillimes);
    expect(chiffres?.nbCreancesEnRetard).toBe(1);
  });

  it('keeps a negative total negative', async () => {
    const vignes = await caisse(db, 'Vignes');
    await mouvement(db, vignes, '2026-10-02', { depense: 1_250 * DT });

    expect(await lireChiffresFerme(db, AUJOURDHUI)).toMatchObject({ totalCaissesMillimes: -1_250 * DT, depensesMoisMillimes: 1_250 * DT });
  });

  it('is all zeros on a farm with nothing recorded', async () => {
    expect(await lireChiffresFerme(db, AUJOURDHUI)).toEqual({
      totalCaissesMillimes: 0,
      creancesMillimes: 0,
      dettesMillimes: 0,
      nbCreancesEnRetard: 0,
      nbDettesEnRetard: 0,
      depensesMoisMillimes: 0,
    });
  });

  it('returns null, writing nothing, for a database that has not been migrated', async () => {
    const vide = createTestDb();
    try {
      expect(await lireChiffresFerme(vide, AUJOURDHUI)).toBeNull();
      expect(await vide.getAllAsync('SELECT name FROM sqlite_master', [])).toEqual([]);
    } finally {
      vide.close();
    }
  });
});
