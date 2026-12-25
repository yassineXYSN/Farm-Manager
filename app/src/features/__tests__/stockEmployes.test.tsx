import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { createCaisse } from '../../db/caisses';
import { createEmploye, createVersement, setPointage } from '../../db/employes';
import { createMouvement, createProduit, getStockProduit, listStock, trouverOuCreerSite } from '../../db/stock';
import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { EmployesScreen } from '../employes/EmployesScreen';
import { PointageScreen } from '../employes/PointageScreen';
import { VersementFormScreen } from '../employes/VersementFormScreen';
import { MouvementFormScreen } from '../stock/MouvementFormScreen';
import { ProduitDetailScreen } from '../stock/ProduitDetailScreen';
import { StockScreen } from '../stock/StockScreen';

// The two new modules on real SQLite: what the farmer sees when they are
// empty, and the numbers once they hold something.

let mockDb: TestDb;
jest.mock('../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../utils/dates', () => ({ ...jest.requireActual('../../utils/dates'), todayIso: () => '2026-10-14' }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
const mockNavigation = {
  addListener: jest.fn(() => () => undefined),
  goBack: jest.fn(),
  canGoBack: jest.fn(() => true),
  navigate: jest.fn(),
  dispatch: jest.fn(),
  setOptions: jest.fn(),
};
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/elements', () => ({ ...jest.requireActual('@react-navigation/elements'), useHeaderHeight: () => 0 }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useIsFocused: () => true,
}));

/** The app writes a non-breaking space between a figure and its unit. */
const nb = (texte: string) => texte.replace(/(\d) (l|kg|DT)/g, '$1 $2');

async function afficher(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
});

afterEach(() => mockDb.close());

describe('Stock', () => {
  it('offers the Excel import and a first product when there is nothing yet', async () => {
    await afficher(<StockScreen />);
    expect(await screen.findByText('Aucun produit')).toBeTruthy();
    await fireEvent.press(screen.getByText('Importer depuis Excel'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('ImportStock');
    await fireEvent.press(screen.getByText('Nouveau produit'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('ProduitForm', {});
  });

  it('shows each product with its stock per site, flags a negative one, and searches without caring for accents', async () => {
    const mehrine = await trouverOuCreerSite(mockDb, 'Mehrine');
    const borj = await trouverOuCreerSite(mockDb, 'Borj Touta');
    const venol = await createProduit(mockDb, { nom: 'Vénol', unite: 'l' });
    const tripsol = await createProduit(mockDb, { nom: 'tripsol', unite: 'l' });
    await createMouvement(mockDb, { produitId: venol, siteId: mehrine, date: '2026-10-05', sens: 'entree', quantiteMilli: 118_000 });
    await createMouvement(mockDb, { produitId: venol, siteId: borj, date: '2026-10-04', sens: 'entree', quantiteMilli: 12_750 });
    await createMouvement(mockDb, { produitId: tripsol, siteId: borj, date: '2026-10-05', sens: 'sortie', quantiteMilli: 1_500 });

    await afficher(<StockScreen />);
    expect(await screen.findByText('Vénol')).toBeTruthy();
    expect(screen.getByText(nb('130,75 l'))).toBeTruthy();
    expect(screen.getByText(nb('Borj Touta : 12,75 l  ·  Mehrine : 118 l'))).toBeTruthy();
    expect(screen.getByText(nb('−1,5 l'))).toBeTruthy();
    expect(screen.getByText('stock négatif')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Chercher un produit'), 'venol');
    await waitFor(() => expect(screen.queryByText('tripsol')).toBeNull());
    expect(screen.getByText('Vénol')).toBeTruthy();
    await fireEvent.press(screen.getByText('Vénol'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('ProduitDetail', { produitId: venol });
  });

  it("lists a product's movements, newest first, under its total", async () => {
    const mehrine = await trouverOuCreerSite(mockDb, 'Mehrine');
    const soufre = await createProduit(mockDb, { nom: 'soufre', unite: 'kg' });
    await createMouvement(mockDb, { produitId: soufre, siteId: mehrine, date: '2026-10-04', sens: 'entree', quantiteMilli: 740_000 });
    await createMouvement(mockDb, { produitId: soufre, siteId: mehrine, date: '2026-10-06', sens: 'sortie', quantiteMilli: 30_000, note: 'traitement' });

    await afficher(<ProduitDetailScreen navigation={mockNavigation as never} route={{ params: { produitId: soufre } } as never} />);
    expect(await screen.findByText('06/10/2026')).toBeTruthy();
    // The total, and the one site that holds it.
    expect(screen.getAllByText(nb('710 kg'))).toHaveLength(2);
    expect(screen.getByText('Mehrine · traitement')).toBeTruthy();
    expect(screen.getByText(nb('−30 kg'))).toBeTruthy();
    expect(screen.getByText(nb('+740 kg'))).toBeTruthy();
  });

  it('notes an entrée from the Stock screen by typing the product, like the widget, and creates a new one on the spot', async () => {
    const mehrine = await trouverOuCreerSite(mockDb, 'Mehrine');
    await createProduit(mockDb, { nom: 'Soufre mouillable', unite: 'kg' });

    await afficher(<MouvementFormScreen navigation={mockNavigation as never} route={{ params: {} } as never} />);
    await fireEvent.changeText(await screen.findByLabelText('Produit'), 'cuiv');
    expect(screen.queryByText('Soufre mouillable')).toBeNull();
    await fireEvent.press(screen.getByText('Créer le produit « cuiv »'));
    await fireEvent.changeText(await screen.findByLabelText('Nom du produit'), 'Cuivre');
    await fireEvent.press(screen.getByText('l'));
    await fireEvent.press(screen.getByText('Créer'));

    await waitFor(() => expect(screen.getByLabelText('Produit').props.value).toBe('Cuivre'));
    await fireEvent.changeText(screen.getByLabelText('Quantité'), '20');
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(mockNavigation.goBack).toHaveBeenCalled());
    expect(await listStock(mockDb)).toEqual(
      expect.arrayContaining([expect.objectContaining({ nom: 'Cuivre', unite: 'l', totalMilli: 20_000, parSite: [expect.objectContaining({ siteId: mehrine })] })]),
    );
  });

  it("opens on the product when started from it, and saves a sortie there", async () => {
    const mehrine = await trouverOuCreerSite(mockDb, 'Mehrine');
    const soufre = await createProduit(mockDb, { nom: 'soufre', unite: 'kg' });
    await createMouvement(mockDb, { produitId: soufre, siteId: mehrine, date: '2026-10-04', sens: 'entree', quantiteMilli: 50_000 });

    await afficher(<MouvementFormScreen navigation={mockNavigation as never} route={{ params: { produitId: soufre, sens: 'sortie' } } as never} />);
    expect((await screen.findByLabelText('Produit')).props.value).toBe('soufre');
    await fireEvent.changeText(screen.getByLabelText('Quantité'), '5');
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(mockNavigation.goBack).toHaveBeenCalled());
    expect(await getStockProduit(mockDb, soufre)).toMatchObject({ totalMilli: 45_000 });
    expect(screen.queryByText('Enregistrer et en ajouter un autre')).toBeTruthy();
  });
});

describe('Employés', () => {
  it('says how to add the first employee', async () => {
    await afficher(<EmployesScreen />);
    expect(await screen.findByText('Aucun employé')).toBeTruthy();
    await fireEvent.press(screen.getByText('Ajouter un employé'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EmployeForm', {});
  });

  it('shows what each employee is owed, paid ahead or settled, and the total to pay', async () => {
    const ali = await createEmploye(mockDb, { nom: 'Ali', poste: 'Ouvrier', salaireJourMillimes: 35_000 });
    const bechir = await createEmploye(mockDb, { nom: 'Béchir', salaireJourMillimes: 40_000 });
    await setPointage(mockDb, ali, '2026-10-05', 2);
    await setPointage(mockDb, ali, '2026-10-06', 2);
    await createVersement(mockDb, ali, { date: '2026-10-07', type: 'salaire', montantMillimes: 20_000 });
    await createVersement(mockDb, bechir, { date: '2026-10-07', type: 'avance', montantMillimes: 50_000 });

    await afficher(<EmployesScreen />);
    expect(await screen.findByText('Ali')).toBeTruthy();
    expect(screen.getByText(nb('Ouvrier · 35,000 DT par jour'))).toBeTruthy();
    expect(screen.getByText('Reste à payer')).toBeTruthy();
    expect(screen.getByText('Payé en avance')).toBeTruthy();
    // The total to pay, Ali's 70 earned − 20 paid, and Béchir's 50 paid ahead.
    expect(screen.getAllByText(nb('50,000 DT'))).toHaveLength(3);
  });

  it('pays an employee from a caisse: the amount starts at what he is owed, and lands in that caisse as a dépense', async () => {
    const ali = await createEmploye(mockDb, { nom: 'Ali', salaireJourMillimes: 35_000 });
    await setPointage(mockDb, ali, '2026-10-05', 2);
    await setPointage(mockDb, ali, '2026-10-06', 2);
    const vigne = await createCaisse(mockDb, { nom: 'Vigne' });

    await afficher(
      <VersementFormScreen navigation={mockNavigation as never} route={{ params: { employeId: ali, type: 'salaire' } } as never} />,
    );
    expect(await screen.findByDisplayValue('70')).toBeTruthy();
    expect(screen.queryByText(/Le montant sera aussi ajouté/)).toBeNull();

    await fireEvent.press(screen.getByText('Vigne'));
    expect(screen.getByText('Le montant sera aussi ajouté comme dépense dans cette caisse, rubrique Manœuvre.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(mockNavigation.goBack).toHaveBeenCalled());
    expect(await mockDb.getAllAsync('SELECT caisse_id, designation, depense_millimes FROM transactions', [])).toEqual([
      { caisse_id: vigne, designation: 'Salaire — Ali', depense_millimes: 70_000 },
    ]);
  });

  it('records the day with one tap per employee and adds up the day', async () => {
    await createEmploye(mockDb, { nom: 'Ali', salaireJourMillimes: 35_000 });
    await createEmploye(mockDb, { nom: 'Béchir', salaireJourMillimes: 40_000 });
    await createEmploye(mockDb, { nom: 'Chedly', salaireJourMillimes: 30_000 });

    await afficher(<PointageScreen navigation={mockNavigation as never} route={{ params: undefined } as never} />);
    expect(await screen.findByText('Ali')).toBeTruthy();
    expect(screen.getByText(nb('0,000 DT'))).toBeTruthy();

    await fireEvent.press(screen.getAllByText('Journée')[0]);
    await waitFor(() => expect(screen.getByText(nb('35,000 DT'))).toBeTruthy());
    await fireEvent.press(screen.getAllByText('Demi')[1]);
    await waitFor(() => expect(screen.getByText(nb('55,000 DT'))).toBeTruthy());

    await fireEvent.press(screen.getByText('Tout le monde est venu'));
    await waitFor(() => expect(screen.getByText(nb('85,000 DT'))).toBeTruthy());
    expect(screen.queryByText('Tout le monde est venu')).toBeNull();
  });
});
