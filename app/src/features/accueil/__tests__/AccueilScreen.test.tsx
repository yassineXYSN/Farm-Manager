import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { getSourceTotals } from '../../../db/approvisionnement';
import { listCaisses } from '../../../db/caisses';
import { listCredits } from '../../../db/credits';
import { createSite, getSiteTotals, listSites } from '../../../db/ventes';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { remplirFerme } from '../../../test-utils/fermeDeTest';
import { formatDinars } from '../../../utils/currency';
import { totauxCredits } from '../../credits/echeance';
import { AccueilScreen } from '../AccueilScreen';

// The Accueil on real SQLite: its numbers must be the ones the Caisses,
// Ventes, Approvisionnement and Crédits screens show.

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/dates', () => ({ ...jest.requireActual('../../../utils/dates'), todayIso: () => '2026-09-28' }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockNavigation = { addListener: jest.fn(() => () => undefined), goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

async function renderAccueil() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AccueilScreen />
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
});

afterEach(() => {
  mockDb.close();
});

describe('on an empty database', () => {
  it('shows zeros, offers to create a caisse, and each quick-add creates what it needs first', async () => {
    await renderAccueil();

    expect(await screen.findByText('Aucune caisse.')).toBeTruthy();
    expect(screen.getAllByText('Aucun crédit en cours')).toHaveLength(2);
    expect(screen.getAllByText(formatDinars(0))).toHaveLength(5);

    await fireEvent.press(screen.getByText('Créer une caisse'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CaisseForm', {});
    await fireEvent.press(screen.getByText('Nouvelle opération'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CaisseForm', {});
    await fireEvent.press(screen.getByText('Nouvelle vente'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('SiteForm', {});
  });

  it('goes straight to the sale form when there is only one site', async () => {
    const site = await createSite(mockDb, 'Test site');
    await renderAccueil();

    await fireEvent.press(await screen.findByText('Nouvelle vente'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('VenteForm', { siteId: site });
  });
});

describe('on a farm with data', () => {
  let ids: Awaited<ReturnType<typeof remplirFerme>>;

  beforeEach(async () => {
    ids = await remplirFerme(mockDb);
  });

  it("shows each caisse's solde and Total caisses, as worked out by hand", async () => {
    await renderAccueil();

    const caisses = within(await screen.findByLabelText('Ouvrir les caisses')).getByText('Caisses');
    expect(caisses).toBeTruthy();
    expect(screen.getByText(formatDinars(3_500_000))).toBeTruthy();
    expect(screen.getByText(formatDinars(-999_000))).toBeTruthy();
    expect(screen.getByText('Total caisses')).toBeTruthy();
    expect(screen.getByText(formatDinars(2_501_000))).toBeTruthy();
    expect(screen.getByText('Somme des soldes de toutes les caisses')).toBeTruthy();
    // Créances and dettes, with how many are late.
    expect(screen.getByText(formatDinars(5_600_000))).toBeTruthy();
    expect(screen.getByText('2 en retard')).toBeTruthy();
    expect(screen.getByText(formatDinars(1_800_000))).toBeTruthy();
    expect(screen.getByText('1 en retard')).toBeTruthy();
    expect(screen.getByText(formatDinars(10_310_000))).toBeTruthy();
    expect(screen.getByText(formatDinars(5_210_000))).toBeTruthy();
    expect(screen.getByText(formatDinars(7_700_500))).toBeTruthy();
  });

  it('agrees with the Caisses, Ventes, Approvisionnement and Crédits screens', async () => {
    await renderAccueil();
    await screen.findByText('Total caisses');

    // Each caisse's card on the Caisses tab.
    for (const caisse of await listCaisses(mockDb)) {
      expect(screen.getAllByText(formatDinars(caisse.soldeMillimes)).length).toBeGreaterThan(0);
    }
    // The Crédits tab's totals card.
    const credits = totauxCredits(await listCredits(mockDb));
    expect(screen.getByText(formatDinars(credits.onNousDoitMillimes))).toBeTruthy();
    expect(screen.getByText(formatDinars(credits.nousDevonsMillimes))).toBeTruthy();
    // The sites' own screens, added up.
    let ventes = 0;
    let encaisse = 0;
    for (const site of await listSites(mockDb)) {
      const totals = await getSiteTotals(mockDb, site.id);
      ventes += totals.totalVentesMillimes;
      encaisse += totals.totalEncaisseMillimes;
    }
    expect(screen.getByText(formatDinars(ventes))).toBeTruthy();
    expect(screen.getByText(formatDinars(encaisse))).toBeTruthy();
    // The two sides of the Approvisionnement tab, added up.
    const achats = (await getSourceTotals(mockDb, 'interne')).totalMillimes + (await getSourceTotals(mockDb, 'externe')).totalMillimes;
    expect(screen.getByText(formatDinars(achats))).toBeTruthy();
  });

  it('opens each module, each caisse, the statistics, and the right form from each quick-add button', async () => {
    await renderAccueil();
    await screen.findByText('Total caisses');

    await fireEvent.press(screen.getByLabelText('Ouvrir les crédits'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Onglets', { screen: 'Credits' });
    await fireEvent.press(screen.getByLabelText('Ouvrir les ventes'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Onglets', { screen: 'Ventes' });
    await fireEvent.press(screen.getByText('Vignes'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CaisseDetail', { caisseId: ids.vignes });
    await fireEvent.press(screen.getByText('Statistiques'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('Statistiques');
    await fireEvent.press(screen.getByText('Nouvel approvisionnement'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('ApproForm', { source: 'interne' });
    await fireEvent.press(screen.getByText('Nouveau crédit'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CreditForm', {});

    // Three caisses: asks which one.
    await fireEvent.press(screen.getByText('Nouvelle opération'));
    expect(screen.getByText('Dans quelle caisse ?')).toBeTruthy();
    await fireEvent.press(within(screen.getByText('Dans quelle caisse ?').parent!.parent!).getByText('Céréales'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('TransactionForm', { caisseId: ids.cereales });

    await fireEvent.press(screen.getByText('Nouvelle vente'));
    expect(screen.getByText('Pour quel site ?')).toBeTruthy();
    await fireEvent.press(within(screen.getByText('Pour quel site ?').parent!.parent!).getByText('Borj Touta'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('VenteForm', { siteId: ids.borjTouta });
  });
});
