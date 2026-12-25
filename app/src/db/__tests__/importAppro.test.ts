import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { listApprovisionnements } from '../approvisionnement';
import { createCaisse } from '../caisses';
import { apercuImportAppro, importerAppro, type LigneAppro } from '../importAppro';
import { listTransactions } from '../transactions';

const ligne = (surcharge: Partial<LigneAppro>): LigneAppro => ({
  ligneExcel: 4,
  source: 'interne',
  date: '2026-09-01',
  produit: 'Dap 30 tonnes',
  valeurMillimes: 23700000,
  fournisseur: 'abcd',
  numBonLivraison: 'BL-1',
  ...surcharge,
});

let db: TestDb;
beforeEach(async () => {
  db = await createMigratedTestDb();
});

it('imports inside one transaction as history already paid, touches no caisse, and skips a second import', async () => {
  const caisseId = await createCaisse(db, { nom: 'Céréales' });
  const lignes = [ligne({}), ligne({ produit: 'Soufre', valeurMillimes: 382400 }), ligne({ source: 'externe', produit: '30 sécateurs', valeurMillimes: 180000, fournisseur: null, numBonLivraison: null })];
  expect(await importerAppro(db, lignes)).toEqual({ nbImportes: 3, nbDoublons: 0 });
  expect(await listApprovisionnements(db, 'interne')).toHaveLength(2);
  expect(await listApprovisionnements(db, 'externe')).toHaveLength(1);
  // R27: comptant (no credit, no supplier required), and no dépense in any caisse.
  expect((await listApprovisionnements(db, 'externe'))[0]).toMatchObject({ montantCreditMillimes: 0, creditId: null, fournisseurNom: null });
  expect(await listTransactions(db, caisseId)).toHaveLength(0);
  expect(await db.getAllAsync('SELECT * FROM transactions', [])).toEqual([]);
  expect(await apercuImportAppro(db, lignes)).toMatchObject({ doublons: 3, aEcrire: [] });
  expect(await importerAppro(db, lignes)).toEqual({ nbImportes: 0, nbDoublons: 3 });
});
