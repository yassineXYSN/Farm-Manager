import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { createApprovisionnement } from '../../../db/approvisionnement';
import { createCaisse, listCaisses } from '../../../db/caisses';
import { createStandaloneCredit, recordPaiement } from '../../../db/credits';
import { createEmploye, setPointage } from '../../../db/employes';
import { getTotauxCredits } from '../../../db/stats';
import { createMouvement, createProduit, trouverOuCreerSite } from '../../../db/stock';
import { createTransaction } from '../../../db/transactions';
import { createSite, createVente } from '../../../db/ventes';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { formatDinars } from '../../../utils/currency';
import { AccueilScreen } from '../AccueilScreen';
import { parle } from '../blocs';

// The Accueil on real SQLite, on 15/10/2026; only the backups folder is faked.

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/dates', () => ({ ...jest.requireActual('../../../utils/dates'), todayIso: () => '2026-10-15' }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockSauvegardes = { data: [] as { type: string; tri: string }[], isSuccess: true, refetch: jest.fn() };
jest.mock('../../sauvegarde/queries', () => ({ useSauvegardesLocales: () => mockSauvegardes }));
const mockNavigation = { addListener: jest.fn(() => () => undefined), goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

const DT = 1000;

async function renderAccueil() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <AccueilScreen />
    </QueryClientProvider>,
  );
}

/**
 * « Caisse » (globale): entrée 10 000 (01/10) → solde 10 000. « Céréales »: dépenses 1 000 (03/10),
 * 300 (05/09) → dépensé 1 300. Total caisses 8 700; dépenses d'octobre 1 000, septembre 300.
 * Karim owes 500 − 100 = 400, due 01/10 (14 days late); Chedly 1 200 on a sale, due 20/10 (5 days).
 * Achat Engrais 1 000 from Coop, due 12/10 (3 days late). Engrais stock −20 kg. Ali: one day today, 30 owed.
 */
async function remplir() {
  const caisse = await createCaisse(mockDb, { nom: 'Caisse', globale: true });
  const cereales = await createCaisse(mockDb, { nom: 'Céréales' });
  await createTransaction(mockDb, caisse, { date: '2026-10-01', designation: 'Alimentation', entreeMillimes: 10_000 * DT });
  await createTransaction(mockDb, cereales, { date: '2026-10-03', designation: 'Mazout', depenseMillimes: 1_000 * DT });
  await createTransaction(mockDb, cereales, { date: '2026-09-05', designation: 'Semences', depenseMillimes: 300 * DT });
  const site = await createSite(mockDb, 'Mehrine');
  await createVente(mockDb, site, { date: '2026-10-13', montantMillimes: 1_200 * DT, montantCreditMillimes: 1_200 * DT, clientNom: 'Chedly', dateEcheance: '2026-10-20' });
  const karim = await createStandaloneCredit(mockDb, {
    type: 'client',
    nom: 'Karim',
    montantMillimes: 500 * DT,
    motif: 'avance',
    date: '2026-09-01',
    dateEcheance: '2026-10-01',
  });
  await recordPaiement(mockDb, karim, { date: '2026-10-15', montantMillimes: 100 * DT });
  await createApprovisionnement(mockDb, {
    source: 'externe',
    date: '2026-10-11',
    produit: 'Engrais',
    valeurMillimes: 1_000 * DT,
    fournisseurNom: 'Coop',
    dateEcheance: '2026-10-12',
  });
  const hangar = await trouverOuCreerSite(mockDb, 'Hangar');
  const engrais = await createProduit(mockDb, { nom: 'Engrais', unite: 'kg' });
  await createMouvement(mockDb, { produitId: engrais, siteId: hangar, date: '2026-10-05', sens: 'sortie', quantiteMilli: 20_000 });
  const ali = await createEmploye(mockDb, { nom: 'Ali', salaireJourMillimes: 30 * DT });
  await setPointage(mockDb, ali, '2026-10-15', 2);
  return { caisse, cereales, site, karim, engrais };
}

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  mockSauvegardes.data = [];
  jest.clearAllMocks();
});
afterEach(() => mockDb.close());

describe('a new install', () => {
  it('shows the first steps instead of empty figures, and no backup reminder', async () => {
    await renderAccueil();

    expect(await screen.findByText('Bienvenue')).toBeTruthy();
    expect(screen.queryByText('Total caisses')).toBeNull();
    expect(screen.queryByText('Aucune sauvegarde')).toBeNull();
    await fireEvent.press(screen.getByText('Créer une caisse'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CaisseForm', {});
    await fireEvent.press(screen.getByText('Importer depuis Excel'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('ImportExcel');
    await fireEvent.press(screen.getByText('Restaurer une sauvegarde'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Restauration');
  });
});

describe('a farm with data', () => {
  let ids: Awaited<ReturnType<typeof remplir>>;
  beforeEach(async () => {
    ids = await remplir();
  });

  it('shows Total caisses and the month, the global caisse with its solde and the others with what they spent', async () => {
    await renderAccueil();

    expect(await screen.findByText('Total caisses')).toBeTruthy();
    // The big figure, and the global caisse's own total (its one attached caisse): the same 8 700.
    expect(screen.getAllByText(formatDinars(8_700 * DT))).toHaveLength(2);
    expect(screen.getByLabelText(`Total Caisse : ${parle(8_700 * DT)}, avec 1 caisse rattachée.`)).toBeTruthy();
    // The same figure as the Caisses tab adds up.
    const caisses = await listCaisses(mockDb);
    expect(caisses.reduce((total, c) => total + c.soldeMillimes, 0)).toBe(8_700 * DT);
    expect(screen.getByText("Dépenses d'octobre")).toBeTruthy();
    expect(screen.getByLabelText(`Dépenses d'octobre : ${parle(1_000 * DT)}. Septembre : ${parle(300 * DT)}.`)).toBeTruthy();
    expect(screen.getByText(`Septembre : ${formatDinars(300 * DT)}`)).toBeTruthy();

    expect(screen.getByLabelText(`Caisse, solde ${parle(10_000 * DT)}`)).toBeTruthy();
    expect(screen.getByLabelText(`Céréales, dépensé ${parle(1_300 * DT)}`)).toBeTruthy();
    expect(screen.queryByText(formatDinars(-1_300 * DT))).toBeNull();
  });

  it('lists what is late or due, most urgent first, three at a time', async () => {
    await renderAccueil();

    expect(await screen.findByText('À faire')).toBeTruthy();
    // Five things: the two most urgent, and the others one tap away.
    expect(screen.getByText('On nous doit · en retard de 14 jours')).toBeTruthy();
    expect(screen.getByText('Nous devons · en retard de 3 jours')).toBeTruthy();
    expect(screen.queryByText('Aucune sauvegarde')).toBeNull();

    await fireEvent.press(screen.getByText('Voir 3 autres'));
    expect(screen.getByText('Aucune sauvegarde')).toBeTruthy();
    expect(screen.getByText('On nous doit · échéance dans 5 jours')).toBeTruthy();
    expect(screen.getByText('Stock négatif : une entrée manque ?')).toBeTruthy();

    await fireEvent.press(screen.getByText('On nous doit · en retard de 14 jours'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CreditDetail', { creditId: ids.karim });
    await fireEvent.press(screen.getByText('Stock négatif : une entrée manque ?'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('ProduitDetail', { produitId: ids.engrais });
    await fireEvent.press(screen.getByText('Aucune sauvegarde'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Parametres');
  });

  it('hides the backup reminder after a recent backup', async () => {
    mockSauvegardes.data = [{ type: 'sauvegarde', tri: '2026-10-14 99h99' }];
    await renderAccueil();
    await screen.findByText('À faire');
    // Four things now: two shown, two behind the line.
    expect(screen.queryByText('Aucune sauvegarde')).toBeNull();
    expect(screen.getByText('Voir 2 autres')).toBeTruthy();
  });

  it('gives one figure per module, the credits as on the Crédits tab', async () => {
    await renderAccueil();
    await screen.findByText('Total caisses');

    const totaux = await getTotauxCredits(mockDb, '2026-10-15');
    expect(totaux).toMatchObject({ creancesMillimes: 1_600 * DT, dettesMillimes: 1_000 * DT });
    expect(screen.getByText(formatDinars(1_600 * DT))).toBeTruthy();
    expect(screen.getByText(`Chedly ${formatDinars(1_200 * DT)} · Karim ${formatDinars(400 * DT)}`)).toBeTruthy();
    expect(screen.getByText(`Coop ${formatDinars(1_000 * DT)}`)).toBeTruthy();
    expect(screen.getAllByText('1 en retard')).toHaveLength(2);
    expect(screen.getByText(`Encaissé ${formatDinars(0)} · 1 site`)).toBeTruthy();
    expect(screen.getByText('1 produit en stock négatif')).toBeTruthy();
    expect(screen.getByText(formatDinars(30 * DT))).toBeTruthy();
    expect(screen.getByText('À payer à 1 employé · pointage du jour fait')).toBeTruthy();

    await fireEvent.press(screen.getByText('Nous devons'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Onglets', { screen: 'Credits' });
    await fireEvent.press(screen.getByText('Ventes'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Onglets', { screen: 'Ventes' });
    await fireEvent.press(screen.getByText('Stock'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Stock');
    await fireEvent.press(screen.getByText('Employés'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Employes');
    await fireEvent.press(screen.getByText('Céréales'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CaisseDetail', { caisseId: ids.cereales });
    await fireEvent.press(screen.getByText('Bilan de la caisse globale'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('BilanGlobal', { caisseId: expect.any(Number) });
    await fireEvent.press(screen.getByText("Dépenses d'octobre"));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Statistiques', { vue: 'caisses' });
  });

  it('lists the last entries, newest first, each opening where it was made', async () => {
    await renderAccueil();
    await screen.findByText('Dernières opérations');

    expect(screen.getByText('Reçu de Karim')).toBeTruthy();
    expect(screen.getByText("Aujourd'hui · Paiement de crédit")).toBeTruthy();
    expect(screen.getByText('Vente Mehrine')).toBeTruthy();
    expect(screen.getByText('13/10/2026 · Chedly · à crédit')).toBeTruthy();
    expect(screen.getByText('11/10/2026 · Achat à crédit · Coop')).toBeTruthy();
    expect(screen.getByText('Mazout')).toBeTruthy();

    await fireEvent.press(screen.getByText('Reçu de Karim'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CreditDetail', { creditId: ids.karim });
    await fireEvent.press(screen.getByText('Vente Mehrine'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('SiteDetail', { siteId: ids.site });
    await fireEvent.press(screen.getByText('Mazout'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CaisseDetail', { caisseId: ids.cereales });
  });

  it('opens each daily job in one tap, and a payment on the credit picked', async () => {
    await renderAccueil();
    await screen.findByText('Total caisses');

    const appuyer = (label: string) => fireEvent.press(screen.getByLabelText(label));
    await appuyer('Ajouter à une caisse : dépense ou entrée');
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('AjoutCaisse');
    await appuyer('Nouvelle vente');
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('AjoutVente');
    await appuyer('Nouvel achat, à crédit');
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('AjoutAchat');
    await appuyer('Mouvement de stock');
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('AjoutStock');
    await appuyer('Pointage du jour');
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Pointage');
    await appuyer('Nouveau crédit');
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CreditForm', {});

    await appuyer("Paiement d'un crédit, reçu ou versé");
    expect(screen.getByText('Paiement de quel crédit ?')).toBeTruthy();
    expect(screen.getByText(`Coop — ${formatDinars(1_000 * DT)}`)).toBeTruthy();
    await fireEvent.press(screen.getByText(`Karim — ${formatDinars(400 * DT)}`));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('PaiementForm', { creditId: ids.karim });
  });

  it('reads its figures again each time he comes back to it', async () => {
    await renderAccueil();
    await screen.findByText('Total caisses');
    expect(mockNavigation.addListener).toHaveBeenCalledWith('focus', expect.any(Function));
  });

  it('keeps every other block when one cannot be read', async () => {
    await mockDb.execAsync('DROP TABLE mouvements_stock');
    await renderAccueil();

    expect(await screen.findByText('Total caisses')).toBeTruthy();
    expect(screen.getByText('Lecture impossible')).toBeTruthy();
    expect(screen.getByText(formatDinars(1_600 * DT))).toBeTruthy();
    expect(screen.getByText('Dernières opérations')).toBeTruthy();
  });
});
