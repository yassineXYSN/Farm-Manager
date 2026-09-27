import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { createApprovisionnement } from '../../../db/approvisionnement';
import { listCredits, recordPaiement, type StandaloneCreditInput } from '../../../db/credits';
import { createSite, createVente } from '../../../db/ventes';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { useSourceTotals } from '../../approvisionnement/queries';
import { useClients, useSites, useSiteTotals } from '../../ventes/queries';
import {
  useClientsEtFournisseurs,
  useCredit,
  useCredits,
  useDeletePaiement,
  useDeleteStandaloneCredit,
  useReadCredit,
  useRappelSettings,
  useSavePaiement,
  useSaveRappelSettings,
  useSaveStandaloneCredit,
} from '../queries';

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

const kefi: StandaloneCreditInput = {
  type: 'client',
  nom: 'Test Kefi',
  montantMillimes: 1_700_000,
  motif: 'avance',
  date: '2026-09-01',
};

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
});

afterEach(() => {
  mockDb.close();
});

it('a payment on a sale credit refreshes the credit, the credits list, the site totals and the site card', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  await createVente(mockDb, siteId, { date: '2026-08-22', montantMillimes: 5_000_000, montantCreditMillimes: 1_700_000, clientNom: 'Kefi' });
  const [{ id: creditId }] = await listCredits(mockDb);
  const { result } = await renderHook(
    () => ({
      credit: useCredit(creditId),
      list: useCredits({}),
      totals: useSiteTotals(siteId),
      sites: useSites(),
      pay: useSavePaiement(),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.credit.data?.credit.statut).toBe('ouvert'));
  await waitFor(() => expect(result.current.totals.data?.totalEncaisseMillimes).toBe(3_300_000));
  await waitFor(() => expect(result.current.sites.data).toHaveLength(1));
  await waitFor(() => expect(result.current.list.data).toHaveLength(1));

  await act(() => result.current.pay.mutateAsync({ creditId, input: { date: '2026-09-01', montantMillimes: 700_000 } }));

  await waitFor(() => expect(result.current.credit.data?.credit).toMatchObject({ statut: 'partiel', resteMillimes: 1_000_000 }));
  expect(result.current.credit.data?.paiements.map((p) => p.montantMillimes)).toEqual([700_000]);
  expect(result.current.list.data?.[0]).toMatchObject({ resteMillimes: 1_000_000 });
  expect(result.current.totals.data).toEqual({ totalVentesMillimes: 5_000_000, totalEncaisseMillimes: 4_000_000, resteACreditMillimes: 1_000_000 });
  expect(result.current.sites.data?.[0]).toMatchObject({ resteACreditMillimes: 1_000_000 });
});

it('a payment to a supplier refreshes what is still owed on that side', async () => {
  await createApprovisionnement(mockDb, {
    source: 'externe',
    date: '2026-09-10',
    produit: 'Mazout',
    valeurMillimes: 1_200_000,
    montantCreditMillimes: 700_000,
    fournisseurNom: 'Station Agil',
  });
  const [{ id: creditId }] = await listCredits(mockDb);
  const { result } = await renderHook(() => ({ totals: useSourceTotals('externe'), pay: useSavePaiement() }), { wrapper });
  await waitFor(() => expect(result.current.totals.data?.resteACreditMillimes).toBe(700_000));

  await act(() => result.current.pay.mutateAsync({ creditId, input: { date: '2026-09-20', montantMillimes: 700_000 } }));

  await waitFor(() => expect(result.current.totals.data?.resteACreditMillimes).toBe(0));
});

it('correcting then deleting a payment reopens the credit everywhere', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  await createVente(mockDb, siteId, { date: '2026-08-22', montantMillimes: 1_700_000, montantCreditMillimes: 1_700_000, clientNom: 'Kefi' });
  const [{ id: creditId }] = await listCredits(mockDb);
  const paiementId = await recordPaiement(mockDb, creditId, { date: '2026-09-01', montantMillimes: 1_700_000 });
  const { result } = await renderHook(
    () => ({
      credit: useCredit(creditId),
      list: useCredits({}),
      totals: useSiteTotals(siteId),
      save: useSavePaiement(),
      remove: useDeletePaiement(),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.credit.data?.credit.statut).toBe('solde'));
  await waitFor(() => expect(result.current.list.data).toEqual([]));

  await act(() => result.current.save.mutateAsync({ creditId, id: paiementId, input: { date: '2026-09-01', montantMillimes: 1_000_000 } }));
  await waitFor(() => expect(result.current.credit.data?.credit).toMatchObject({ statut: 'partiel', resteMillimes: 700_000 }));
  expect(result.current.list.data?.map((c) => c.id)).toEqual([creditId]);
  expect(result.current.totals.data?.resteACreditMillimes).toBe(700_000);

  await act(() => result.current.remove.mutateAsync(paiementId));
  await waitFor(() => expect(result.current.credit.data?.credit).toMatchObject({ statut: 'ouvert', resteMillimes: 1_700_000 }));
  expect(result.current.credit.data?.paiements).toEqual([]);
  expect(result.current.totals.data?.totalEncaisseMillimes).toBe(0);
});

it('a standalone credit shows in the list and its person in every suggestion; deleting it removes both', async () => {
  const { result } = await renderHook(
    () => ({
      list: useCredits({}),
      noms: useClientsEtFournisseurs(),
      venteClients: useClients(),
      save: useSaveStandaloneCredit(),
      remove: useDeleteStandaloneCredit(),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.list.data).toEqual([]));
  await waitFor(() => expect(result.current.venteClients.data).toEqual([]));

  let id = 0;
  await act(async () => {
    id = await result.current.save.mutateAsync({ input: kefi });
  });

  await waitFor(() => expect(result.current.list.data?.map((c) => c.contrepartieNom)).toEqual(['Test Kefi']));
  expect(result.current.noms.data).toEqual({ clients: ['Test Kefi'], fournisseurs: [] });
  expect(result.current.venteClients.data).toEqual(['Test Kefi']);

  await act(() => result.current.save.mutateAsync({ id, input: { ...kefi, type: 'fournisseur' } }));
  await waitFor(() => expect(result.current.noms.data).toEqual({ clients: [], fournisseurs: ['Test Kefi'] }));

  await act(() => result.current.remove.mutateAsync(id));
  await waitFor(() => expect(result.current.list.data).toEqual([]));
  expect(result.current.noms.data).toEqual({ clients: [], fournisseurs: [] });
});

it('reads a credit fresh for a delete confirmation, with payments made since the screen opened', async () => {
  const { result } = await renderHook(() => ({ read: useReadCredit(), save: useSaveStandaloneCredit() }), { wrapper });
  let id = 0;
  await act(async () => {
    id = await result.current.save.mutateAsync({ input: kefi });
  });
  await expect(result.current.read(id)).resolves.toMatchObject({ credit: { nbPaiements: 0 } });

  await recordPaiement(mockDb, id, { date: '2026-09-10', montantMillimes: 200_000 });

  await expect(result.current.read(id)).resolves.toMatchObject({ credit: { nbPaiements: 1, montantPayeMillimes: 200_000 } });
});

it('keeps the reminder settings he chose', async () => {
  const { result } = await renderHook(() => ({ settings: useRappelSettings(), save: useSaveRappelSettings() }), { wrapper });
  await waitFor(() => expect(result.current.settings.data).toEqual({ joursAvant: 3, heure: 8, minute: 0 }));

  await act(() => result.current.save.mutateAsync({ joursAvant: 1, heure: 6, minute: 45 }));

  await waitFor(() => expect(result.current.settings.data).toEqual({ joursAvant: 1, heure: 6, minute: 45 }));
});
