import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { createStandaloneCredit, type StandaloneCreditInput } from '../../../db/credits';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { localDateTime, todayIso } from '../../../utils/dates';
import { requestPermission, readPermission, syncRappels } from '../notifications';
import { useSavePaiement, useSaveRappelSettings } from '../queries';
import { useRappelsSync } from '../useRappelsSync';

// Real database and reminder planning; only the phone's notification system is faked.
let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../notifications', () => ({
  readPermission: jest.fn(),
  requestPermission: jest.fn(),
  syncRappels: jest.fn(async () => {}),
}));
const mockRead = readPermission as jest.MockedFunction<typeof readPermission>;
const mockRequest = requestPermission as jest.MockedFunction<typeof requestPermission>;
const mockSync = syncRappels as jest.MockedFunction<typeof syncRappels>;

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** The day `days` days from today, on the test machine's clock. */
const inDays = (days: number) => todayIso(localDateTime(todayIso(), 12, 0, days));

const karim = (dateEcheance: string | null): StandaloneCreditInput => ({
  type: 'client',
  nom: 'Test Karim',
  montantMillimes: 1_700_000,
  motif: 'avance',
  date: todayIso(),
  dateEcheance,
});

function renderSync() {
  return renderHook(
    () => {
      useRappelsSync();
      return { pay: useSavePaiement(), settings: useSaveRappelSettings() };
    },
    { wrapper },
  );
}

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
  mockRead.mockResolvedValue({ status: 'granted', canAskAgain: true });
});

afterEach(() => {
  mockDb.close();
});

it('schedules the reminder of an open credit, and drops it once the credit is paid', async () => {
  const due = inDays(10);
  const id = await createStandaloneCredit(mockDb, karim(due));
  const { result } = await renderSync();

  await waitFor(() =>
    expect(mockSync).toHaveBeenLastCalledWith([expect.objectContaining({ creditId: id, date: localDateTime(due, 8, 0, -3) })]),
  );

  await act(() => result.current.pay.mutateAsync({ creditId: id, input: { date: todayIso(), montantMillimes: 1_700_000 } }));

  await waitFor(() => expect(mockSync).toHaveBeenLastCalledWith([]));
});

it('moves the reminders when the settings change', async () => {
  const due = inDays(10);
  await createStandaloneCredit(mockDb, karim(due));
  const { result } = await renderSync();
  await waitFor(() => expect(mockSync).toHaveBeenCalled());

  await act(() => result.current.settings.mutateAsync({ joursAvant: 1, heure: 6, minute: 30 }));

  await waitFor(() =>
    expect(mockSync).toHaveBeenLastCalledWith([expect.objectContaining({ date: localDateTime(due, 6, 30, -1) })]),
  );
});

it('asks for permission once there is something to remind of, then schedules', async () => {
  mockRead.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
  mockRequest.mockResolvedValue({ status: 'granted', canAskAgain: true });
  await createStandaloneCredit(mockDb, karim(inDays(10)));

  await renderSync();

  await waitFor(() => expect(mockSync).toHaveBeenCalledWith([expect.anything()]));
  expect(mockRequest).toHaveBeenCalledTimes(1);
});

it('asks on Android 13+, which reports notifications off, not undetermined, before the first question', async () => {
  mockRead.mockResolvedValue({ status: 'denied', canAskAgain: true });
  mockRequest.mockResolvedValue({ status: 'granted', canAskAgain: true });
  await createStandaloneCredit(mockDb, karim(inDays(10)));

  await renderSync();

  await waitFor(() => expect(mockSync).toHaveBeenCalledWith([expect.anything()]));
  expect(mockRequest).toHaveBeenCalledTimes(1);
});

it('asks only once while the app is open, even if he says no', async () => {
  mockRead.mockResolvedValue({ status: 'denied', canAskAgain: true });
  mockRequest.mockResolvedValue({ status: 'denied', canAskAgain: true });
  const id = await createStandaloneCredit(mockDb, karim(inDays(10)));
  const { result } = await renderSync();
  await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));

  await act(() => result.current.pay.mutateAsync({ creditId: id, input: { date: todayIso(), montantMillimes: 100_000 } }));

  expect(mockRequest).toHaveBeenCalledTimes(1);
  expect(mockSync).not.toHaveBeenCalled();
});

it('does not ask while there is nothing to remind of', async () => {
  mockRead.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
  await createStandaloneCredit(mockDb, karim(null));

  await renderSync();

  await waitFor(() => expect(mockRead).toHaveBeenCalled());
  expect(mockRequest).not.toHaveBeenCalled();
  expect(mockSync).not.toHaveBeenCalled();
});

it('schedules nothing, and does not insist, when notifications are blocked', async () => {
  mockRead.mockResolvedValue({ status: 'denied', canAskAgain: false });
  await createStandaloneCredit(mockDb, karim(inDays(10)));

  await renderSync();

  await waitFor(() => expect(mockRead).toHaveBeenCalled());
  expect(mockRequest).not.toHaveBeenCalled();
  expect(mockSync).not.toHaveBeenCalled();
});
