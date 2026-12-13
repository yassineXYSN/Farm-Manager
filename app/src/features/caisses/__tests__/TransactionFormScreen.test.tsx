import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { createCaisse } from '../../../db/caisses';
import { listRubriques } from '../../../db/rubriques';
import { createTransaction, listTransactions } from '../../../db/transactions';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { TransactionFormScreen } from '../TransactionFormScreen';

// The caisse opération form on real SQLite: the widget's flow (choices in one
// tap, suggestions, a footer with "en ajouter une autre"), and R28: only the
// global caisse takes entrées.

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/dates', () => ({
  ...jest.requireActual('../../../utils/dates'),
  todayIso: () => '2026-10-20',
  yesterdayIso: () => '2026-10-19',
}));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/elements', () => ({ ...jest.requireActual('@react-navigation/elements'), useHeaderHeight: () => 0 }));
const mockNavigation = {
  addListener: jest.fn(() => () => undefined),
  goBack: jest.fn(),
  navigate: jest.fn(),
  dispatch: jest.fn(),
  setOptions: jest.fn(),
};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation }));

async function ouvrir(caisseId: number, transactionId?: number) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  const props = {
    navigation: mockNavigation,
    route: { key: 'TransactionForm-1', name: 'TransactionForm', params: { caisseId, transactionId } },
  } as unknown as Parameters<typeof TransactionFormScreen>[0];
  return render(
    <QueryClientProvider client={client}>
      <TransactionFormScreen {...props} />
    </QueryClientProvider>,
  );
}

const DEPENSE_SEULE = "Dépense seulement : seule la caisse globale reçoit de l'argent.";

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
});
afterEach(() => mockDb.close());

it('is dépense-only in a project caisse once a caisse is global, and suggests the désignations typed before with their rubrique', async () => {
  await createCaisse(mockDb, { nom: 'Alimentation', globale: true });
  const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
  const manoeuvre = (await listRubriques(mockDb)).find((r) => r.nom === 'Manœuvre')!.id;
  await createTransaction(mockDb, vignes, { date: '2026-10-01', designation: 'Ouvriers taille', rubriqueId: manoeuvre, depenseMillimes: 90_000 });

  await ouvrir(vignes);
  expect(await screen.findByText(DEPENSE_SEULE)).toBeTruthy();
  expect(screen.queryByText('Entrée')).toBeNull();
  expect(mockNavigation.setOptions).toHaveBeenCalledWith({ title: 'Nouvelle dépense' });

  await fireEvent.changeText(screen.getByLabelText('Montant'), '120');
  await fireEvent.changeText(screen.getByLabelText('Désignation'), 'ouv');
  await fireEvent.press(await screen.findByText('Ouvriers taille'));
  expect(screen.getByLabelText('Rubrique : Manœuvre. Changer')).toBeTruthy();
  await fireEvent.press(screen.getByText('Hier'));
  await fireEvent.press(screen.getByText('Enregistrer'));

  await waitFor(() => expect(mockNavigation.goBack).toHaveBeenCalled());
  expect((await listTransactions(mockDb, vignes)).pop()).toMatchObject({
    date: '2026-10-19',
    designation: 'Ouvriers taille',
    rubriqueNom: 'Manœuvre',
    entreeMillimes: 0,
    depenseMillimes: 120_000,
  });
});

it('offers Entrée in the global caisse, and in every caisse while none is global, with a hint to mark it', async () => {
  const cereales = await createCaisse(mockDb, { nom: 'Céréales' });
  await ouvrir(cereales);
  await fireEvent.press(await screen.findByText('Entrée'));
  expect(screen.getByText(/marquez votre caisse globale/)).toBeTruthy();
  expect(screen.queryByText(DEPENSE_SEULE)).toBeNull();
});

it('keeps an old entrée of a project caisse editable, its side shown', async () => {
  const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
  const id = await createTransaction(mockDb, vignes, { date: '2026-09-01', designation: 'Versement', entreeMillimes: 5_000_000 });
  await createCaisse(mockDb, { nom: 'Alimentation', globale: true });

  await ouvrir(vignes, id);
  expect(await screen.findByDisplayValue('5000')).toBeTruthy();
  expect(screen.getByText('Entrée')).toBeTruthy();
  expect(screen.queryByText('Enregistrer et en ajouter une autre')).toBeNull();
  expect(screen.getByText("Supprimer l'opération")).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText('Montant'), '4500');
  await fireEvent.press(screen.getByText('Enregistrer'));
  await waitFor(() => expect(mockNavigation.goBack).toHaveBeenCalled());
  expect(await listTransactions(mockDb, vignes)).toMatchObject([{ entreeMillimes: 4_500_000 }]);
});

it('stays open after "en ajouter une autre", on the same side and day, and asks for the amount', async () => {
  const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
  await ouvrir(vignes);
  await fireEvent.press(await screen.findByText('Enregistrer'));
  expect(await screen.findByText('Indiquez le montant.')).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText('Montant'), '15');
  await fireEvent.press(screen.getByText('Enregistrer et en ajouter une autre'));

  expect(await screen.findByText(/Dépense de 15,000.*enregistrée/)).toBeTruthy();
  expect(screen.getByLabelText('Montant').props.value).toBe('');
  expect(mockNavigation.goBack).not.toHaveBeenCalled();
  expect(await listTransactions(mockDb, vignes)).toHaveLength(1);
});
