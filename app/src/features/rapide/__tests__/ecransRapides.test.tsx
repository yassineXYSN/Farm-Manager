import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';

import { listApprovisionnements } from '../../../db/approvisionnement';
import { createCaisse } from '../../../db/caisses';
import { getDerniersChoix, setDerniersChoix } from '../../../db/rapide';
import { listRubriques } from '../../../db/rubriques';
import { createTransaction, listTransactions } from '../../../db/transactions';
import { createSite, listVentes } from '../../../db/ventes';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { AjoutAchatScreen } from '../AjoutAchatScreen';
import { AjoutCaisseScreen } from '../AjoutCaisseScreen';
import { AjoutVenteScreen } from '../AjoutVenteScreen';

// The widgets' quick-add screens on real SQLite, opened as a widget opens
// them (depuis=widget): filled in a few taps, saved, then the screen closes
// and the app goes behind the home screen with a message.

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/dates', () => ({
  ...jest.requireActual('../../../utils/dates'),
  todayIso: () => '2026-09-29',
  yesterdayIso: () => '2026-09-28',
}));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/elements', () => ({ ...jest.requireActual('@react-navigation/elements'), useHeaderHeight: () => 0 }));
const mockNavigation = {
  addListener: jest.fn(() => () => undefined),
  goBack: jest.fn(),
  canGoBack: jest.fn(() => true),
  navigate: jest.fn(),
  replace: jest.fn(),
  setOptions: jest.fn(),
  dispatch: jest.fn(),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

/** Props as a widget's deep link gives them. */
const depuisWidget = <P,>(name: string) =>
  ({ navigation: mockNavigation, route: { key: `${name}-1`, name, params: { depuis: 'widget' } } }) as unknown as P;

async function ouvrir(ecran: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  return render(<QueryClientProvider client={client}>{ecran}</QueryClientProvider>);
}
const ouvrirCaisse = () => ouvrir(<AjoutCaisseScreen {...depuisWidget<Parameters<typeof AjoutCaisseScreen>[0]>('AjoutCaisse')} />);
const ouvrirVente = () => ouvrir(<AjoutVenteScreen {...depuisWidget<Parameters<typeof AjoutVenteScreen>[0]>('AjoutVente')} />);
const ouvrirAchat = () => ouvrir(<AjoutAchatScreen {...depuisWidget<Parameters<typeof AjoutAchatScreen>[0]>('AjoutAchat')} />);

let sortie: jest.SpyInstance;
let toast: jest.SpyInstance;
beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
  // The widgets are Android's: the screens take their Android path.
  jest.replaceProperty(Platform, 'OS', 'android');
  sortie = jest.spyOn(BackHandler, 'exitApp').mockImplementation(() => undefined);
  toast = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => undefined);
});
afterEach(() => mockDb.close());

describe('+ Caisse', () => {
  it('opens on the last caisse, fills the rubrique from a tapped suggestion, saves and goes back home', async () => {
    const cereales = await createCaisse(mockDb, { nom: 'Céréales' });
    const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
    const mazout = (await listRubriques(mockDb)).find((r) => r.nom === 'Mazout')!.id;
    await createTransaction(mockDb, vignes, { date: '2026-09-20', designation: 'mazout tracteur', rubriqueId: mazout, depenseMillimes: 1 });
    await setDerniersChoix(mockDb, { caisseId: vignes });

    await ouvrirCaisse();
    await fireEvent.changeText(await screen.findByLabelText('Montant'), '40');
    await fireEvent.press(await screen.findByText('mazout tracteur'));
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(await listTransactions(mockDb, cereales)).toHaveLength(0);
    expect((await listTransactions(mockDb, vignes)).pop()).toMatchObject({
      date: '2026-09-29',
      designation: 'mazout tracteur',
      rubriqueNom: 'Mazout',
      depenseMillimes: 40_000,
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Dépense de 40,000'), ToastAndroid.LONG);
  });

  it('stays open after "en ajouter une autre", ready for the next one', async () => {
    const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
    await ouvrirCaisse();
    await fireEvent.changeText(await screen.findByLabelText('Montant'), '15');
    await fireEvent.changeText(screen.getByLabelText('Désignation'), 'pain ouvriers');
    await fireEvent.press(screen.getByText('Enregistrer et en ajouter une autre'));

    expect(await screen.findByText(/Dépense de 15,000.*enregistrée dans « Vignes »/)).toBeTruthy();
    expect(sortie).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Montant').props.value).toBe('');
    expect(await listTransactions(mockDb, vignes)).toHaveLength(1);
    expect((await getDerniersChoix(mockDb)).caisseId).toBe(vignes);
  });

  it('says what is missing instead of saving', async () => {
    await createCaisse(mockDb, { nom: 'Vignes' });
    await ouvrirCaisse();
    await fireEvent.press(await screen.findByText('Enregistrer'));
    expect(await screen.findByText('Indiquez le montant.')).toBeTruthy();
    expect(sortie).not.toHaveBeenCalled();
  });
});

describe('+ Vente', () => {
  it('records a sale on credit: the client owes what was not paid today', async () => {
    const site = await createSite(mockDb, 'Mehrine');
    await ouvrirVente();
    await fireEvent.changeText(await screen.findByLabelText('Montant de la vente'), '1700');
    await fireEvent.press(screen.getByText('À crédit'));
    await fireEvent.changeText(screen.getByLabelText('Client'), 'Kefi');
    await fireEvent.changeText(screen.getByLabelText("Payé aujourd'hui"), '500');
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(await listVentes(mockDb, site)).toMatchObject([{ montantMillimes: 1_700_000, montantCreditMillimes: 1_200_000, clientNom: 'Kefi' }]);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Kefi doit 1'), ToastAndroid.LONG);
  });
});

describe('+ Achat', () => {
  it('records a purchase de notre société with its dépense in the caisse of the last one', async () => {
    const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
    await setDerniersChoix(mockDb, { sourceAchat: 'interne', caisseAchatId: vignes });
    await ouvrirAchat();
    await fireEvent.changeText(await screen.findByLabelText('Valeur'), '900');
    await fireEvent.changeText(screen.getByLabelText('Produit'), 'Engrais');
    expect(await screen.findByText('Automatique : Engrais')).toBeTruthy();
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(await listApprovisionnements(mockDb, 'interne')).toMatchObject([{ produit: 'Engrais', valeurMillimes: 900_000, caisseId: vignes }]);
    expect(await listTransactions(mockDb, vignes)).toMatchObject([{ designation: 'Engrais', depenseMillimes: 900_000, rubriqueNom: 'Engrais' }]);
  });
});
