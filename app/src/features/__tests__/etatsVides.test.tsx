import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { createCaisse } from '../../db/caisses';
import { createStandaloneCredit } from '../../db/credits';
import * as rubriquesDb from '../../db/rubriques';
import { createTransaction } from '../../db/transactions';
import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { CaisseDetailScreen } from '../caisses/CaisseDetailScreen';
import { CreditsScreen } from '../credits/CreditsScreen';
import { RubriquesScreen } from '../rubriques/RubriquesScreen';

// What the farmer sees when a list is empty (Phase 9): what is missing and
// what to do about it — and never "nothing here" when the list failed to load.

let mockDb: TestDb;
jest.mock('../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../utils/dates', () => ({ ...jest.requireActual('../../utils/dates'), todayIso: () => '2026-09-28' }));
// Icons load fonts through expo-asset, which Jest does not have: nothing to see in a test anyway.
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
const mockNavigation = {
  addListener: jest.fn(() => () => undefined),
  goBack: jest.fn(),
  navigate: jest.fn(),
  dispatch: jest.fn(),
  setOptions: jest.fn(),
};
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useIsFocused: () => true,
}));

async function afficher(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
  mockDb.close();
});

describe('Rubriques', () => {
  const garderSeulement = async (nombre: number) => {
    const toutes = await rubriquesDb.listRubriques(mockDb);
    for (const rubrique of toutes.slice(nombre)) {
      await rubriquesDb.deleteRubrique(mockDb, rubrique.id);
    }
  };

  it('says how to add one when he has deleted them all', async () => {
    await garderSeulement(0);
    await afficher(<RubriquesScreen />);
    expect(await screen.findByText('Aucune rubrique')).toBeTruthy();
    expect(screen.getByText('Ajoutez-en une avec « Nouvelle rubrique », par exemple Mazout ou Manœuvre.')).toBeTruthy();
  });

  it('shows the error, not an empty list, when they cannot be read', async () => {
    jest.spyOn(rubriquesDb, 'listRubriquesAvecUsage').mockRejectedValue(new Error('disk I/O error'));
    await afficher(<RubriquesScreen />);
    expect(await screen.findByText('Erreur inattendue : disk I/O error')).toBeTruthy();
    expect(screen.queryByText('Aucune rubrique')).toBeNull();
  });

  it('says there is nothing to merge into when only one is left', async () => {
    await garderSeulement(1);
    const [seule] = await rubriquesDb.listRubriques(mockDb);
    await afficher(<RubriquesScreen />);
    await fireEvent.press(await screen.findByText(seule.nom));
    await fireEvent.press(screen.getByText('Fusionner avec une autre rubrique…'));
    expect(
      screen.getByText('Aucune autre rubrique. Créez-en une avec « Nouvelle rubrique », puis fusionnez.'),
    ).toBeTruthy();
  });
});

describe('Crédits', () => {
  it('explains where credits come from when there is none', async () => {
    await afficher(<CreditsScreen />);
    expect(await screen.findByText('Aucun crédit en cours')).toBeTruthy();
    await fireEvent.press(screen.getByText('Afficher les soldés'));
    expect(await screen.findByText('Aucun crédit')).toBeTruthy();
    expect(
      screen.getByText('Les ventes et achats à crédit apparaissent ici. Pour un autre crédit (une avance, un prêt…), touchez « Nouveau crédit ».'),
    ).toBeTruthy();
  });

  it('says what to change when the chosen side has none', async () => {
    await createStandaloneCredit(mockDb, {
      type: 'client',
      nom: 'Test Karim',
      montantMillimes: 1_700_000,
      motif: 'raisin',
      date: '2026-09-20',
    });
    await afficher(<CreditsScreen />);
    expect(await screen.findByText('Test Karim')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Nous devons' }));
    expect(await screen.findByText('Aucun crédit avec ce choix')).toBeTruthy();
    expect(
      screen.getByText('Choisissez « Tout » pour voir l’autre côté, ou « Afficher les soldés » pour les crédits déjà payés.'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByText('Afficher les soldés'));
    expect(await screen.findByText('Choisissez « Tout » pour voir l’autre côté.')).toBeTruthy();
  });
});

describe('Caisse', () => {
  it('says how to get the list back when a filter matches nothing', async () => {
    const caisseId = await createCaisse(mockDb, { nom: 'Test caisse' });
    const [mazout] = await rubriquesDb.listRubriques(mockDb);
    await createTransaction(mockDb, caisseId, {
      date: '2026-09-20',
      designation: 'Test gasoil',
      rubriqueId: mazout.id,
      depenseMillimes: 50_000,
    });
    const props = {
      navigation: mockNavigation,
      route: { key: 'CaisseDetail-1', name: 'CaisseDetail', params: { caisseId } },
    } as unknown as Parameters<typeof CaisseDetailScreen>[0];
    await afficher(<CaisseDetailScreen {...props} />);
    expect(await screen.findByText('Test gasoil')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Filtrer par rubrique : Toutes les rubriques'));
    await fireEvent.press(screen.getByText('Sans rubrique'));
    expect(await screen.findByText('Aucune opération pour ce filtre')).toBeTruthy();
    expect(screen.getByText('Changez de rubrique ou de dates, ou touchez « Effacer » pour tout revoir.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Effacer'));
    expect(await screen.findByText('Test gasoil')).toBeTruthy();
  });
});
