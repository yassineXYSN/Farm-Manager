import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { createApprovisionnement, type ApprovisionnementInput } from '../../../db/approvisionnement';
import { listCredits, recordPaiement } from '../../../db/credits';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { deletePhotos } from '../../../utils/photos';
import {
  useApprovisionnement,
  useApprovisionnements,
  useDeleteApprovisionnement,
  useReadApprovisionnement,
  useSaveApprovisionnement,
  useSourceTotals,
} from '../queries';

// The hooks run against a real in-memory SQLite database; only the photo
// files (native) are faked.
let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/photos', () => ({
  persistPhoto: jest.fn(async (uri: string) => `file:///docs/photos/${uri.split('/').pop()}`),
  deletePhotos: jest.fn(),
}));

function wrapper({ children }: { children: ReactNode }) {
  // gcTime Infinity: no garbage-collection timers left running after a test.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const mazout: ApprovisionnementInput = {
  source: 'externe',
  date: '2026-09-10',
  produit: 'Mazout',
  valeurMillimes: 1_200_000,
  fournisseurNom: 'Station Agil',
};

function renderSideHooks() {
  return renderHook(
    () => ({
      externe: useApprovisionnements('externe'),
      interne: useApprovisionnements('interne'),
      totals: useSourceTotals('externe'),
      save: useSaveApprovisionnement(),
      remove: useDeleteApprovisionnement(),
    }),
    { wrapper },
  );
}

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
});

afterEach(() => {
  mockDb.close();
});

it('lists the newest purchase first on its own side and refreshes the totals, each owed to its supplier', async () => {
  await createApprovisionnement(mockDb, mazout);
  const { result } = await renderSideHooks();
  await waitFor(() => expect(result.current.externe.data).toHaveLength(1));

  await act(() =>
    result.current.save.mutateAsync({
      input: { ...mazout, date: '2026-09-12', produit: 'Engrais', valeurMillimes: 3_000_000 },
      previousPhotoUri: null,
    }),
  );

  await waitFor(() => expect(result.current.externe.data?.map((a) => a.produit)).toEqual(['Engrais', 'Mazout']));
  expect(result.current.interne.data).toEqual([]);
  expect(result.current.totals.data).toEqual({ totalMillimes: 4_200_000, resteACreditMillimes: 4_200_000, nbAchats: 2 });
  // An achat is always entirely à crédit (R27).
  const fournisseur = expect.objectContaining({ type: 'fournisseur', sourceType: 'approvisionnement', contrepartieNom: 'Station Agil' });
  expect(await listCredits(mockDb)).toEqual([fournisseur, fournisseur]);
});

it('copies the photo of the bon on save, and deletes it with the purchase', async () => {
  const { result } = await renderSideHooks();

  const id = await act(() =>
    result.current.save.mutateAsync({ input: { ...mazout, photoUri: 'file:///cache/bl.jpg' }, previousPhotoUri: null }),
  );
  await waitFor(() => expect(result.current.externe.data?.[0].photoUri).toBe('file:///docs/photos/bl.jpg'));

  await act(() => result.current.remove.mutateAsync(id));

  expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/bl.jpg']);
  await waitFor(() => expect(result.current.externe.data).toEqual([]));
  expect(result.current.totals.data).toEqual({ totalMillimes: 0, resteACreditMillimes: 0, nbAchats: 0 });
});

it('saves a scanned purchase with its PDF document and the raw text read, keeps both on edit, and deletes the file with it', async () => {
  const { result } = await renderSideHooks();
  const scanned = {
    ...mazout,
    numBonLivraison: '4471',
    photoUri: 'file:///cache/scan.pdf',
    ocrRawText: 'STATION AGIL\nTOTAL TND 110.250',
  };

  const id = await act(() => result.current.save.mutateAsync({ input: scanned, previousPhotoUri: null }));
  await waitFor(() =>
    expect(result.current.externe.data?.[0]).toMatchObject({
      photoUri: 'file:///docs/photos/scan.pdf',
      ocrRawText: 'STATION AGIL\nTOTAL TND 110.250',
      numBonLivraison: '4471',
    }),
  );
  await waitFor(() => expect(result.current.totals.data?.totalMillimes).toBe(1_200_000));

  await act(() =>
    result.current.save.mutateAsync({
      id,
      input: { ...scanned, photoUri: 'file:///docs/photos/scan.pdf', valeurMillimes: 110_250 },
      previousPhotoUri: 'file:///docs/photos/scan.pdf',
    }),
  );
  await waitFor(() => expect(result.current.externe.data?.[0].valeurMillimes).toBe(110_250));
  await waitFor(() => expect(result.current.totals.data?.totalMillimes).toBe(110_250));
  expect(result.current.externe.data?.[0]).toMatchObject({
    photoUri: 'file:///docs/photos/scan.pdf',
    ocrRawText: 'STATION AGIL\nTOTAL TND 110.250',
  });
  expect(deletePhotos).not.toHaveBeenCalled();

  await act(() => result.current.remove.mutateAsync(id));
  expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/scan.pdf']);
  await waitFor(() => expect(result.current.externe.data).toEqual([]));
  await waitFor(() => expect(result.current.totals.data?.nbAchats).toBe(0));
});

it('moves a purchase to the other side when its side is changed', async () => {
  const id = await createApprovisionnement(mockDb, mazout);
  const { result } = await renderSideHooks();
  await waitFor(() => expect(result.current.externe.data).toHaveLength(1));

  await act(() => result.current.save.mutateAsync({ id, input: { ...mazout, source: 'interne' }, previousPhotoUri: null }));

  await waitFor(() => expect(result.current.interne.data).toHaveLength(1));
  expect(result.current.externe.data).toEqual([]);
});

it('reads a purchase afresh when asked, so a delete confirmation counts the latest repayments', async () => {
  const id = await createApprovisionnement(mockDb, mazout);
  const { result } = await renderHook(
    () => ({ opened: useApprovisionnement(id), read: useReadApprovisionnement() }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.opened.data?.nbRemboursements).toBe(0));
  const [credit] = await listCredits(mockDb);
  await recordPaiement(mockDb, credit.id, { date: '2026-09-20', montantMillimes: 500_000 });

  const fresh = await act(() => result.current.read(id));

  expect(fresh).toMatchObject({ nbRemboursements: 1, creditPayeMillimes: 500_000 });
});

