import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { listCredits, recordPaiement } from '../../../db/credits';
import { createSite, createVente } from '../../../db/ventes';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { useDeleteVente, useReadVente, useSaveVente, useSites, useSiteTotals, useVente, useVentes } from '../queries';

// The hooks run against a real in-memory SQLite database.
let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));

function wrapper({ children }: { children: ReactNode }) {
  // gcTime Infinity: no garbage-collection timers left running after a test.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** The hooks the sites list, the site screen and the sale form use together. */
function renderSiteHooks(siteId: number) {
  return renderHook(
    () => ({
      sites: useSites(),
      totals: useSiteTotals(siteId),
      rows: useVentes(siteId),
      save: useSaveVente(),
      remove: useDeleteVente(),
    }),
    { wrapper },
  );
}

const cumuls = (rows?: { montantMillimes: number; totalVentesCumuleMillimes: number }[]) =>
  rows?.map((row) => [row.montantMillimes, row.totalVentesCumuleMillimes]);

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
});

afterEach(() => {
  mockDb.close();
});

it('refreshes the running totals, the site totals and the sites list after a credit sale', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  await createVente(mockDb, siteId, { date: '2026-08-13', montantMillimes: 1_500_000 });
  const { result } = await renderSiteHooks(siteId);
  await waitFor(() => expect(cumuls(result.current.rows.data)).toEqual([[1_500_000, 1_500_000]]));

  await act(() =>
    result.current.save.mutateAsync({
      siteId,
      input: { date: '2026-08-22', montantMillimes: 5_000_000, montantCreditMillimes: 1_700_000, clientNom: 'Karim' },
    }),
  );

  await waitFor(() =>
    expect(cumuls(result.current.rows.data)).toEqual([
      [5_000_000, 6_500_000],
      [1_500_000, 1_500_000],
    ]),
  );
  expect(result.current.totals.data).toEqual({
    totalVentesMillimes: 6_500_000,
    totalEncaisseMillimes: 4_800_000,
    resteACreditMillimes: 1_700_000,
  });
  expect(result.current.sites.data?.[0]).toMatchObject({ nbVentes: 2, resteACreditMillimes: 1_700_000 });
  expect(await listCredits(mockDb)).toEqual([
    expect.objectContaining({ type: 'client', sourceType: 'vente', contrepartieNom: 'Karim', montantTotalMillimes: 1_700_000 }),
  ]);
});

it('refreshes everything after an edit to comptant, then after a delete', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  const id = await createVente(mockDb, siteId, {
    date: '2026-08-22',
    montantMillimes: 5_000_000,
    montantCreditMillimes: 1_700_000,
    clientNom: 'Karim',
  });
  const { result } = await renderSiteHooks(siteId);
  await waitFor(() => expect(result.current.totals.data?.resteACreditMillimes).toBe(1_700_000));

  await act(() => result.current.save.mutateAsync({ siteId, id, input: { date: '2026-08-22', montantMillimes: 5_000_000 } }));

  await waitFor(() =>
    expect(result.current.totals.data).toEqual({
      totalVentesMillimes: 5_000_000,
      totalEncaisseMillimes: 5_000_000,
      resteACreditMillimes: 0,
    }),
  );
  expect(await listCredits(mockDb, { includeSoldes: true })).toEqual([]);

  await act(() => result.current.remove.mutateAsync(id));

  await waitFor(() => expect(result.current.rows.data).toEqual([]));
  expect(result.current.sites.data?.[0]).toMatchObject({ nbVentes: 0, totalVentesMillimes: 0 });
});

it('refuses, in French, an edit that would drop repayments', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  const id = await createVente(mockDb, siteId, {
    date: '2026-08-22',
    montantMillimes: 1_700_000,
    montantCreditMillimes: 1_700_000,
    clientNom: 'Karim',
  });
  const [credit] = await listCredits(mockDb);
  await recordPaiement(mockDb, credit.id, { date: '2026-08-27', montantMillimes: 1_000_000 });
  const { result } = await renderSiteHooks(siteId);

  // `.rejects` on mutateAsync's own promise: act()'s thenable does not chain.
  await act(async () => {
    await expect(
      result.current.save.mutateAsync({ siteId, id, input: { date: '2026-08-22', montantMillimes: 1_700_000 } }),
    ).rejects.toThrow('remboursements');
  });
});

it('reads a sale afresh when asked, so a delete confirmation counts the latest repayments', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  const id = await createVente(mockDb, siteId, {
    date: '2026-08-22',
    montantMillimes: 1_700_000,
    montantCreditMillimes: 1_700_000,
    clientNom: 'Karim',
  });
  const { result } = await renderHook(() => ({ opened: useVente(id), readVente: useReadVente() }), { wrapper });
  await waitFor(() => expect(result.current.opened.data?.nbRemboursements).toBe(0));

  // A repayment recorded while the form is open (from the Crédits screens, Phase 5).
  const [credit] = await listCredits(mockDb);
  await recordPaiement(mockDb, credit.id, { date: '2026-08-27', montantMillimes: 1_000_000 });

  const fresh = await act(() => result.current.readVente(id));
  expect(fresh).toMatchObject({ nbRemboursements: 1, creditPayeMillimes: 1_000_000 });
});
