import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Image } from 'react-native';

import { createApprovisionnement, listApprovisionnements } from '../../../db/approvisionnement';
import { listCredits } from '../../../db/credits';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { factureAgriSud } from '../../../utils/ocr/__fixtures__/tunisie';
import { pickPhoto } from '../../../utils/photos';
import { scannerDocument } from '../../scan/scanner';
import { lireTexte } from '../../scan/texte';
import { ApproFormScreen } from '../ApproFormScreen';

// The purchase form driven like on the phone: real screen, real SQLite; only
// the native modules (scanner, ML Kit, files) are faked. What a walkthrough
// checks, minus the camera and the real OCR.

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../scan/scanner', () => ({ scannerDocument: jest.fn() }));
jest.mock('../../scan/texte', () => ({ lireTexte: jest.fn() }));
jest.mock('../../../utils/pdf', () => ({ choisirPdf: jest.fn(), pagesDuPdf: jest.fn() }));
jest.mock('../../../utils/photos', () => ({
  documentPresent: () => true,
  pickPhoto: jest.fn(),
  persistPhoto: jest.fn(async (uri: string) => `file:///docs/photos/${uri.split('/').pop()}`),
  deletePhotos: jest.fn(),
}));
jest.mock('../../../utils/dates', () => ({ ...jest.requireActual('../../../utils/dates'), todayIso: () => '2026-09-28' }));
// Icons load fonts through expo-asset, which Jest does not have: nothing to see in a test anyway.
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/elements', () => ({
  ...jest.requireActual('@react-navigation/elements'),
  useHeaderHeight: () => 0,
}));
const mockNavigation = { addListener: jest.fn(() => () => undefined), goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

const scanned = jest.mocked(scannerDocument);
const read = jest.mocked(lireTexte);

async function renderForm() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  const props = {
    navigation: mockNavigation,
    route: { key: 'ApproForm-1', name: 'ApproForm', params: { source: 'externe' } },
  } as unknown as Parameters<typeof ApproFormScreen>[0];
  return render(
    <QueryClientProvider client={client}>
      <ApproFormScreen {...props} />
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
  // jest-expo's image loader mock predates React Native 0.86's promise-based one.
  jest.spyOn(Image, 'getSize').mockImplementation((_uri, success) => success?.(1000, 1414));
  scanned.mockResolvedValue({ statut: 'ok', pages: ['file:///cache/p1.jpg'], pdfUri: null });
  read.mockResolvedValue(factureAgriSud);
});

afterEach(() => {
  mockDb.close();
});

it('pre-fills the form from a scan, saves nothing before "Enregistrer", then saves the correction with the document and the raw text', async () => {
  await renderForm();
  expect(screen.getByText('Scanner une facture')).toBeTruthy();

  await fireEvent.press(screen.getByText('Scanner la facture'));

  await waitFor(() => expect(screen.getByDisplayValue('2702,75')).toBeTruthy());
  expect(screen.getByDisplayValue('4471')).toBeTruthy();
  expect(screen.getByDisplayValue('STE AGRI-SUD SARL')).toBeTruthy();
  expect(screen.getByText('12/09/2026')).toBeTruthy();
  expect(screen.getAllByText('Lu sur la facture')).toHaveLength(4);
  expect(screen.getByText(/Vérifiez chaque champ avec la facture/)).toBeTruthy();
  expect(screen.getByText('Masquer la facture')).toBeTruthy();
  expect(await listApprovisionnements(mockDb, 'externe')).toEqual([]);

  // A wrong guess corrected: the value read stays offered.
  await fireEvent.changeText(screen.getByLabelText('Valeur'), '2701,75');
  expect(screen.getAllByText('Lu sur la facture')).toHaveLength(3);
  expect(screen.getByText('Lu sur la facture : 2 702,750 DT')).toBeTruthy();

  // The produit is not read: required before saving.
  await fireEvent.press(screen.getByText('Enregistrer'));
  expect(await screen.findByText('Indiquez ce qui a été acheté.')).toBeTruthy();
  expect(await listApprovisionnements(mockDb, 'externe')).toEqual([]);

  await fireEvent.changeText(screen.getByLabelText('Produit'), 'Engrais DAP');
  await fireEvent.press(screen.getByText('Enregistrer'));

  await waitFor(() => expect(mockNavigation.goBack).toHaveBeenCalled());
  expect(await listApprovisionnements(mockDb, 'externe')).toEqual([
    expect.objectContaining({
      date: '2026-09-12',
      produit: 'Engrais DAP',
      valeurMillimes: 2_701_750,
      numBonLivraison: '4471',
      fournisseurNom: 'STE AGRI-SUD SARL',
      photoUri: 'file:///docs/photos/p1.jpg',
      ocrRawText: factureAgriSud.text,
      // Always à crédit (R27): the supplier read on the invoice is owed all of it.
      montantCreditMillimes: 2_701_750,
      creditResteMillimes: 2_701_750,
    }),
  ]);
});

it('records every achat à crédit, owed to a supplier who must be named (R27)', async () => {
  await renderForm();
  expect(screen.getByText('Un achat est toujours à crédit : il apparaît dans Crédits, « Nous devons ».')).toBeTruthy();
  expect(screen.queryByText('Comptant')).toBeNull();
  expect(screen.queryByText(/Payé depuis la caisse/)).toBeNull();

  await fireEvent.changeText(screen.getByLabelText('Produit'), 'Mazout');
  await fireEvent.changeText(screen.getByLabelText('Valeur'), '1200');
  await fireEvent.press(screen.getByText('Enregistrer'));
  expect(await screen.findByText('Indiquez le fournisseur : un achat est toujours à crédit.')).toBeTruthy();
  expect(await listApprovisionnements(mockDb, 'externe')).toEqual([]);

  await fireEvent.changeText(screen.getByLabelText('Fournisseur'), 'Station Agil');
  await fireEvent.press(screen.getByText('Enregistrer'));

  await waitFor(() => expect(mockNavigation.goBack).toHaveBeenCalled());
  expect(await listCredits(mockDb)).toEqual([
    expect.objectContaining({ type: 'fournisseur', contrepartieNom: 'Station Agil', montantTotalMillimes: 1_200_000, resteMillimes: 1_200_000 }),
  ]);
});

it('suggests the products and suppliers already used, and fills in the unit of the product picked', async () => {
  await createApprovisionnement(mockDb, {
    source: 'externe',
    date: '2026-09-01',
    produit: 'Mazout',
    quantite: 200,
    unite: 'L',
    valeurMillimes: 400_000,
    fournisseurNom: 'Station Agil',
  });
  await renderForm();
  await fireEvent.changeText(screen.getByLabelText('Produit'), 'maz');
  await fireEvent.press(await screen.findByText('Mazout'));
  expect(screen.getByDisplayValue('Mazout')).toBeTruthy();
  await waitFor(() => expect(screen.getByLabelText('Unité').props.value).toBe('L'));

  await fireEvent.changeText(screen.getByLabelText('Fournisseur'), 'agil');
  await fireEvent.press(await screen.findByText('Station Agil'));
  expect(screen.getByLabelText('Fournisseur').props.value).toBe('Station Agil');
});

it('keeps what he typed before scanning, and offers the value read instead', async () => {
  await renderForm();
  await fireEvent.changeText(screen.getByLabelText('Valeur'), '2500');

  await fireEvent.press(screen.getByText('Scanner la facture'));

  await waitFor(() => expect(screen.getByDisplayValue('4471')).toBeTruthy());
  expect(screen.getByDisplayValue('2500')).toBeTruthy();
  await fireEvent.press(screen.getByText('Lu sur la facture : 2 702,750 DT'));
  expect(screen.getByDisplayValue('2702,75')).toBeTruthy();
});

it('says in French when the scanner cannot open, and reads a gallery photo instead', async () => {
  scanned.mockResolvedValue({ statut: 'indisponible', message: 'Google Play services indisponible' });
  jest.mocked(pickPhoto).mockResolvedValue('file:///cache/photo.jpg');
  await renderForm();

  await fireEvent.press(screen.getByText('Scanner la facture'));
  expect(await screen.findByText(/Le scanner de documents n'a pas pu s'ouvrir/)).toBeTruthy();

  await fireEvent.press(screen.getByText('Depuis la galerie'));
  await waitFor(() => expect(screen.getByDisplayValue('2702,75')).toBeTruthy());
  expect(read).toHaveBeenCalledWith('file:///cache/photo.jpg');
  expect(screen.queryByText(/Le scanner de documents/)).toBeNull();
});

it('shows the raw text read, folded, and drops it when the document is removed', async () => {
  await renderForm();
  await fireEvent.press(screen.getByText('Scanner la facture'));
  await waitFor(() => expect(screen.getByText('Texte lu sur la facture')).toBeTruthy());

  await fireEvent.press(screen.getByText('Texte lu sur la facture'));
  expect(screen.getByText(factureAgriSud.text)).toBeTruthy();
  expect(screen.getByText('Partager le texte')).toBeTruthy();

  await fireEvent.press(screen.getByText('Retirer la photo'));
  expect(screen.queryByText('Texte lu sur la facture')).toBeNull();
  expect(screen.queryByText('Masquer la facture')).toBeNull();
});
