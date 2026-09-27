import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { createCaisse } from '../../../db/caisses';
import { createTransaction, type TransactionInput } from '../../../db/transactions';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { deletePhotos, persistPhoto } from '../../../utils/photos';
import { useCaisse, useCaisses, useDeleteTransaction, useSaveTransaction, useTransactions } from '../queries';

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

/** The hooks the caisse list, the caisse detail and the entry form use together. */
function renderCaisseHooks(caisseId: number) {
  return renderHook(
    () => ({
      caisses: useCaisses(),
      caisse: useCaisse(caisseId),
      rows: useTransactions(caisseId, {}),
      save: useSaveTransaction(),
      remove: useDeleteTransaction(),
    }),
    { wrapper },
  );
}

const soldes = (rows: { designation: string; soldeMillimes: number }[] | undefined) =>
  rows?.map((row) => [row.designation, row.soldeMillimes]);

const entry = (input: Partial<TransactionInput>): TransactionInput => ({
  date: '2026-01-01',
  designation: 'x',
  depenseMillimes: 1000,
  ...input,
});

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
});

afterEach(() => {
  mockDb.close();
});

it('lists entries newest first and refreshes the list, the caisse and the caisse list after an add', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  await createTransaction(mockDb, caisseId, entry({ designation: 'a' }));
  const { result } = await renderCaisseHooks(caisseId);
  await waitFor(() => expect(soldes(result.current.rows.data)).toEqual([['a', -1000]]));

  await act(() =>
    result.current.save.mutateAsync({
      caisseId,
      input: entry({ date: '2026-01-02', designation: 'b', depenseMillimes: 0, entreeMillimes: 5000 }),
      previousPhotoUri: null,
    }),
  );

  await waitFor(() => expect(soldes(result.current.rows.data)).toEqual([['b', 4000], ['a', -1000]]));
  expect(result.current.caisse.data).toMatchObject({ soldeMillimes: 4000, nbOperations: 2 });
  expect(result.current.caisses.data?.[0]).toMatchObject({ soldeMillimes: 4000, nbOperations: 2 });
});

it('refreshes every later solde after an edit, then after a delete', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const first = await createTransaction(mockDb, caisseId, entry({ designation: 'a' }));
  await createTransaction(mockDb, caisseId, entry({ date: '2026-01-02', designation: 'b', depenseMillimes: 2000 }));
  const { result } = await renderCaisseHooks(caisseId);
  await waitFor(() => expect(result.current.rows.data).toHaveLength(2));

  await act(() =>
    result.current.save.mutateAsync({ caisseId, id: first, input: entry({ designation: 'a', depenseMillimes: 500 }), previousPhotoUri: null }),
  );
  await waitFor(() => expect(soldes(result.current.rows.data)).toEqual([['b', -2500], ['a', -500]]));

  await act(() => result.current.remove.mutateAsync(first));
  await waitFor(() => expect(soldes(result.current.rows.data)).toEqual([['b', -2000]]));
  expect(result.current.caisse.data).toMatchObject({ soldeMillimes: -2000, nbOperations: 1 });
});

it('copies a new photo on save, and deletes the one it replaces after the save', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const { result } = await renderCaisseHooks(caisseId);

  const id = await act(() =>
    result.current.save.mutateAsync({ caisseId, input: entry({ photoUri: 'file:///cache/one.jpg' }), previousPhotoUri: null }),
  );
  expect(persistPhoto).toHaveBeenCalledWith('file:///cache/one.jpg');
  await waitFor(() => expect(result.current.rows.data?.[0].photoUri).toBe('file:///docs/photos/one.jpg'));
  expect(deletePhotos).not.toHaveBeenCalled();

  await act(() =>
    result.current.save.mutateAsync({
      caisseId,
      id,
      input: entry({ photoUri: 'file:///cache/two.jpg' }),
      previousPhotoUri: 'file:///docs/photos/one.jpg',
    }),
  );
  expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/one.jpg']);
  await waitFor(() => expect(result.current.rows.data?.[0].photoUri).toBe('file:///docs/photos/two.jpg'));
});

it('does not copy or delete anything when the photo is unchanged, and deletes it when removed', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const id = await createTransaction(mockDb, caisseId, entry({ photoUri: 'file:///docs/photos/p.jpg' }));
  const { result } = await renderCaisseHooks(caisseId);

  await act(() =>
    result.current.save.mutateAsync({
      caisseId,
      id,
      input: entry({ designation: 'renamed', photoUri: 'file:///docs/photos/p.jpg' }),
      previousPhotoUri: 'file:///docs/photos/p.jpg',
    }),
  );
  expect(persistPhoto).not.toHaveBeenCalled();
  expect(deletePhotos).not.toHaveBeenCalled();

  await act(() =>
    result.current.save.mutateAsync({ caisseId, id, input: entry({ photoUri: null }), previousPhotoUri: 'file:///docs/photos/p.jpg' }),
  );
  expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/p.jpg']);
});

it('deletes the copied photo when the save fails, and keeps the previous one', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const { result } = await renderCaisseHooks(caisseId);

  // `.rejects` must wait on mutateAsync's own promise: the thenable act()
  // returns does not chain, so `expect(act(…)).rejects` would not wait.
  await act(async () => {
    await expect(
      result.current.save.mutateAsync({
        caisseId,
        id: 999,
        input: entry({ photoUri: 'file:///cache/new.jpg' }),
        previousPhotoUri: 'file:///docs/photos/old.jpg',
      }),
    ).rejects.toThrow("n'existe plus");
  });

  expect(deletePhotos).toHaveBeenCalledTimes(1);
  expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/new.jpg']);
});

it('deletes the photo of a deleted entry once the entry is gone', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const id = await createTransaction(mockDb, caisseId, entry({ photoUri: 'file:///docs/photos/a.jpg' }));
  const { result } = await renderCaisseHooks(caisseId);

  await act(() => result.current.remove.mutateAsync(id));

  expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/a.jpg']);
  await waitFor(() => expect(result.current.rows.data).toEqual([]));
});

it('stays pending until the photo is copied and the entry written, so the screen can refuse a second tap', async () => {
  let release: (uri: string) => void = () => {};
  jest.mocked(persistPhoto).mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const { result } = await renderCaisseHooks(caisseId);

  let saving: Promise<number> = Promise.resolve(0);
  await act(async () => {
    saving = result.current.save.mutateAsync({ caisseId, input: entry({ photoUri: 'file:///cache/slow.jpg' }), previousPhotoUri: null });
  });
  // React Query publishes state changes on a timer, hence waitFor. The copy
  // is still blocked here, so this can only pass if the save waits for it.
  await waitFor(() => expect(result.current.save.isPending).toBe(true));
  expect(await mockDb.getAllAsync('SELECT id FROM transactions', [])).toHaveLength(0);

  await act(async () => {
    release('file:///docs/photos/slow.jpg');
    await saving;
  });
  await waitFor(() => expect(result.current.save.isPending).toBe(false));
  expect(await mockDb.getAllAsync('SELECT id FROM transactions', [])).toHaveLength(1);
});
