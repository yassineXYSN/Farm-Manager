import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { createCaisse } from '../../../db/caisses';
import { createSite } from '../../../db/ventes';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { remplirFerme } from '../../../test-utils/fermeDeTest';
import { StatistiquesScreen } from '../StatistiquesScreen';

// The Statistiques screen on real SQLite with the real chart library: what a
// walkthrough checks on the phone, minus the phone. The numbers expected are
// the ones worked out by hand in test-utils/fermeDeTest.ts.

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/dates', () => ({ ...jest.requireActual('../../../utils/dates'), todayIso: () => '2026-09-28' }));
// Icons load fonts through expo-asset, which Jest does not have: nothing to see in a test anyway.
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
const mockNavigation = { addListener: jest.fn(() => () => undefined), goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

const NBSP = ' ';
/** "3 500,000 DT" as formatDinars writes it. */
const dt = (text: string) => `${text.replace(/ /g, NBSP)}${NBSP}DT`;

type Params = Parameters<typeof StatistiquesScreen>[0]['route']['params'];

async function renderScreen(params?: Params) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  const props = {
    navigation: mockNavigation,
    route: { key: 'Statistiques-1', name: 'Statistiques', params },
  } as unknown as Parameters<typeof StatistiquesScreen>[0];
  return render(
    <QueryClientProvider client={client}>
      <StatistiquesScreen {...props} />
    </QueryClientProvider>,
  );
}

/** The chart is drawn once its card is measured; Jest has no layout pass. */
async function mesurerGraphiques() {
  for (const chart of screen.getAllByLabelText(/Graphique mois par mois/)) {
    await fireEvent(chart, 'layout', { nativeEvent: { layout: { width: 340, height: 300 } } });
  }
}

beforeEach(async () => {
  // The chart library leaves a label-fade timer running after unmount.
  jest.useFakeTimers();
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  mockDb.close();
});

describe('on an empty database', () => {
  it('says there is nothing yet in each view, instead of drawing empty charts', async () => {
    await renderScreen();
    expect(await screen.findByText('Aucune caisse')).toBeTruthy();
    await fireEvent.press(screen.getByText('Créer une caisse'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('CaisseForm', {});

    await fireEvent.press(screen.getByText('Ventes'));
    expect(await screen.findByText('Aucun site de vente')).toBeTruthy();
    await fireEvent.press(screen.getByText('Créer un site'));
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('SiteForm', {});
    expect(screen.getByText('Personne ne nous doit rien.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Appro.'));
    expect(await screen.findByText('Nous ne devons rien.')).toBeTruthy();
    expect(screen.getAllByText('Aucun achat.')).toHaveLength(3);
    expect(screen.getAllByText('Aucun achat')).toHaveLength(2);
    expect(screen.queryByLabelText(/Graphique mois par mois/)).toBeNull();
  });

  it('shows a caisse and a site without any entry at zero, with no chart', async () => {
    await createCaisse(mockDb, { nom: 'Test caisse vide' });
    await createSite(mockDb, 'Test site vide');
    await renderScreen();

    expect(await screen.findByText('Aucune dépense dans cette caisse.')).toBeTruthy();
    expect(screen.getByText('Aucune opération dans cette caisse.')).toBeTruthy();
    expect(screen.getByText('Aucune opération')).toBeTruthy();
    expect(screen.getAllByText(dt('0,000'))).toHaveLength(3);

    await fireEvent.press(screen.getByText('Ventes'));
    expect(await screen.findByText('Test site vide')).toBeTruthy();
    // Under "Tous les sites" and on the site's row.
    expect(screen.getAllByText('Aucune vente')).toHaveLength(2);
    expect(screen.getByText('Aucune vente.')).toBeTruthy();
    expect(screen.queryByLabelText(/Graphique mois par mois/)).toBeNull();
  });
});

describe('on a farm with data', () => {
  let ids: Awaited<ReturnType<typeof remplirFerme>>;

  beforeEach(async () => {
    ids = await remplirFerme(mockDb);
  });

  it("shows the first caisse's solde, its dépenses by rubrique and its months, with the chart drawn", async () => {
    await renderScreen();

    expect(await screen.findByText(dt('3 500,000'))).toBeTruthy();
    expect(screen.getByText(dt('40 000,000'))).toBeTruthy();
    expect(screen.getAllByText(dt('36 500,000')).length).toBeGreaterThan(0);
    expect(screen.getByText('7 opérations')).toBeTruthy();
    // Rubriques, largest first, with their share.
    expect(screen.getByText('Location')).toBeTruthy();
    expect(screen.getByText(dt('31 000,000'))).toBeTruthy();
    expect(screen.getByText(`85${NBSP}%`)).toBeTruthy();
    expect(screen.getByText('Sans rubrique')).toBeTruthy();
    expect(screen.getByText('2 opérations')).toBeTruthy();
    // The months' table, newest first, the empty month included.
    const mois = screen.getAllByText(/^(Octobre|Novembre|Décembre|Janvier) 20\d\d$/).map((node) => node.props.children);
    expect(mois).toEqual(['Janvier 2026', 'Décembre 2025', 'Novembre 2025', 'Octobre 2025']);
    expect(screen.getByText('34 770,000'.replace(/ /g, NBSP))).toBeTruthy();
    expect(screen.getByText('Montants en dinars (DT)')).toBeTruthy();

    await mesurerGraphiques();
    // The axis, in round whole dinars up to the largest month (40 000 DT of entrées).
    expect(screen.getByText(`40${NBSP}000`)).toBeTruthy();
    expect(screen.getByText(`10${NBSP}000`)).toBeTruthy();
    expect(screen.getByText('oct.\n2025')).toBeTruthy();
    expect(screen.getByText('janv.\n2026')).toBeTruthy();
    expect(screen.queryByText(/Graphique indisponible/)).toBeNull();
  });

  it('switches caisse with the chips', async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByText('Vignes'));
    expect(await screen.findByText(dt('−999,000'))).toBeTruthy();
    expect(screen.queryByText('Location')).toBeNull();
  });

  it('opens on the caisse it was asked for (the chart icon of a caisse)', async () => {
    await renderScreen({ vue: 'caisses', caisseId: ids.vignes });
    expect(await screen.findByText(dt('−999,000'))).toBeTruthy();
  });

  it('shows every site, the months and who owes us the most', async () => {
    await renderScreen({ vue: 'ventes' });

    expect(await screen.findByText(dt('10 310,000'))).toBeTruthy();
    // Total encaissé of all sites, and of Mehrine (Borj Touta collected nothing yet).
    expect(screen.getAllByText(dt('5 210,000'))).toHaveLength(2);
    expect(screen.getByText(dt('5 100,000'))).toBeTruthy();
    expect(screen.getByText(dt('7 310,000'))).toBeTruthy();
    expect(screen.getByText(dt('2 100,000'))).toBeTruthy();
    expect(screen.getByText('Aucune vente')).toBeTruthy(); // L0
    // Debtors: Karim's sale and standalone credits together, late.
    expect(screen.getByText(dt('4 500,000'))).toBeTruthy();
    expect(screen.getByText('3 crédits')).toBeTruthy();
    expect(screen.getAllByText('En retard')).toHaveLength(1);
    expect(screen.getByText(dt('5 600,000'))).toBeTruthy();

    await fireEvent.press(screen.getByText('Voir les crédits'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Onglets', { screen: 'Credits' });
    await fireEvent.press(screen.getByLabelText(/^Mehrine : total ventes/));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('SiteDetail', { siteId: ids.mehrine });
  });

  it("opens the ventes on the site it was asked for, that site's months only", async () => {
    await renderScreen({ vue: 'ventes', siteId: ids.borjTouta });

    expect(await screen.findByText('Septembre 2026')).toBeTruthy();
    expect(screen.queryByText('Août 2026')).toBeNull();
    expect(screen.getByText(`3${NBSP}000,000`)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Tous les sites' }));
    expect(await screen.findByText('Août 2026')).toBeTruthy();
  });

  it('shows the purchases by source, whom we owe, and narrows the breakdowns to one side', async () => {
    await renderScreen({ vue: 'appro' });

    expect(await screen.findByText(dt('7 700,500'))).toBeTruthy();
    // De notre société's tile, Coop among the fournisseurs, « semences » among the produits.
    expect(screen.getAllByText(dt('3 000,000'))).toHaveLength(3);
    expect(screen.getByText(dt('4 700,500'))).toBeTruthy();
    expect(screen.getByText(dt('1 800,000'))).toBeTruthy();
    expect(screen.getByText('Sans fournisseur')).toBeTruthy();
    expect(screen.getByText('semences')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Hors société' }));
    await waitFor(() => expect(screen.queryByText('semences')).toBeNull());
    expect(screen.getByText('Engrais')).toBeTruthy();
    expect(screen.getByText('Mazout')).toBeTruthy();
  });
});
