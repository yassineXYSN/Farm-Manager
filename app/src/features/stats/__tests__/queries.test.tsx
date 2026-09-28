import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { listCredits } from '../../../db/credits';
import { listRubriques } from '../../../db/rubriques';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { remplirFerme } from '../../../test-utils/fermeDeTest';
import { useSaveApprovisionnement } from '../../approvisionnement/queries';
import { useMergeRubrique, useSaveTransaction } from '../../caisses/queries';
import { useDeleteStandaloneCredit, useSavePaiement } from '../../credits/queries';
import { useDeleteSite, useSaveVente } from '../../ventes/queries';
import {
  useAchatsParSource,
  useAchatsStats,
  useCaisseStats,
  useCrediteurs,
  useDebiteurs,
  useResumeCaisses,
  useTotauxCredits,
  useVentesParMois,
  useVentesStats,
} from '../queries';

// The statistics hooks next to the mutation hooks of Phases 2–5, on a real
// in-memory SQLite database: whatever changes in a module, its statistics and
// the Accueil numbers must follow without a manual refresh.
let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/photos', () => ({
  persistPhoto: jest.fn(async (uri: string) => uri),
  deletePhotos: jest.fn(),
}));
jest.mock('../../../utils/dates', () => ({ ...jest.requireActual('../../../utils/dates'), todayIso: () => '2026-09-28' }));

const DT = 1000;

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

let ids: Awaited<ReturnType<typeof remplirFerme>>;

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  ids = await remplirFerme(mockDb);
});

afterEach(() => {
  mockDb.close();
});

it('refreshes the caisse statistics and Total caisses after an entry, then after a rubrique merge', async () => {
  const { result } = await renderHook(
    () => ({
      stats: useCaisseStats(ids.cereales),
      resume: useResumeCaisses(),
      save: useSaveTransaction(),
      merge: useMergeRubrique(),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.resume.data?.totalSoldeMillimes).toBe(2_501 * DT));
  const rubriques = Object.fromEntries((await listRubriques(mockDb)).map((r) => [r.nom, r.id]));

  await act(() =>
    result.current.save.mutateAsync({
      caisseId: ids.cereales,
      input: { date: '2026-02-03', designation: 'Gasoil', rubriqueId: rubriques['Divers'], depenseMillimes: 1_000 * DT },
      previousPhotoUri: null,
    }),
  );

  await waitFor(() => expect(result.current.resume.data?.totalSoldeMillimes).toBe(1_501 * DT));
  expect(result.current.stats.data?.caisse.soldeMillimes).toBe(2_500 * DT);
  expect(result.current.stats.data?.rubriques.lignes.find((l) => l.nom === 'Divers')?.totalMillimes).toBe(1_950 * DT);
  expect(result.current.stats.data?.mois.at(-1)).toEqual({ mois: '2026-02', entreesMillimes: 0, depensesMillimes: 1_000 * DT });

  await act(() => result.current.merge.mutateAsync({ fromId: rubriques['Divers'], intoId: rubriques['Mazout'] }));

  await waitFor(() =>
    expect(result.current.stats.data?.rubriques.lignes.map((l) => [l.nom, l.totalMillimes / DT])).toEqual([
      ['Location', 31_000],
      ['Mazout', 5_950],
      [null, 500],
      ['Manœuvre', 50],
    ]),
  );
});

it('refreshes the ventes statistics, the debtors and Créances after a sale on credit, then after a payment', async () => {
  const { result } = await renderHook(
    () => ({
      ventes: useVentesStats(),
      mois: useVentesParMois(ids.l0),
      debiteurs: useDebiteurs(),
      totaux: useTotauxCredits(),
      saveVente: useSaveVente(),
      savePaiement: useSavePaiement(),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.totaux.data?.creancesMillimes).toBe(5_600 * DT));
  expect(result.current.mois.data).toEqual([]);

  await act(() =>
    result.current.saveVente.mutateAsync({
      siteId: ids.l0,
      input: { date: '2026-09-27', montantMillimes: 2_000 * DT, montantCreditMillimes: 2_000 * DT, clientNom: 'Chokri' },
    }),
  );

  await waitFor(() => expect(result.current.totaux.data?.creancesMillimes).toBe(7_600 * DT));
  expect(result.current.ventes.data?.sites.find((s) => s.id === ids.l0)).toMatchObject({
    totalVentesMillimes: 2_000 * DT,
    totalEncaisseMillimes: 0,
    resteACreditMillimes: 2_000 * DT,
  });
  expect(result.current.mois.data).toEqual([{ mois: '2026-09', montantMillimes: 2_000 * DT }]);
  expect(result.current.debiteurs.data?.lignes.map((l) => [l.nom, l.totalMillimes / DT])).toEqual([
    ['Kefi', 4_500],
    ['Chokri', 3_100],
  ]);

  const credit = (await listCredits(mockDb, { type: 'client' })).find((c) => c.origine === 'L0');
  await act(() => result.current.savePaiement.mutateAsync({ creditId: credit!.id, input: { date: '2026-09-28', montantMillimes: 500 * DT } }));

  await waitFor(() => expect(result.current.totaux.data?.creancesMillimes).toBe(7_100 * DT));
  expect(result.current.ventes.data?.total.totalEncaisseMillimes).toBe(5_710 * DT);
  expect(result.current.debiteurs.data?.lignes[1]).toMatchObject({ nom: 'Chokri', totalMillimes: 2_600 * DT });
});

it('drops a deleted site from the ventes statistics', async () => {
  const { result } = await renderHook(() => ({ ventes: useVentesStats(), remove: useDeleteSite() }), { wrapper });
  await waitFor(() => expect(result.current.ventes.data?.sites).toHaveLength(3));

  await act(() => result.current.remove.mutateAsync(ids.borjTouta));

  await waitFor(() => expect(result.current.ventes.data?.sites.map((s) => s.nom)).toEqual(['Mehrine', 'L0']));
  expect(result.current.ventes.data?.total.totalVentesMillimes).toBe(7_310 * DT);
});

it('refreshes the purchase statistics, the payables and Dettes after a purchase on credit, then after a standalone credit is deleted', async () => {
  const { result } = await renderHook(
    () => ({
      sources: useAchatsParSource(),
      externe: useAchatsStats('externe'),
      crediteurs: useCrediteurs(),
      totaux: useTotauxCredits(),
      save: useSaveApprovisionnement(),
      removeCredit: useDeleteStandaloneCredit(),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.totaux.data?.dettesMillimes).toBe(1_800 * DT));

  await act(() =>
    result.current.save.mutateAsync({
      input: {
        source: 'externe',
        date: '2026-09-26',
        produit: 'Mazout',
        valeurMillimes: 400 * DT,
        montantCreditMillimes: 400 * DT,
        fournisseurNom: 'Station Agil',
      },
      previousPhotoUri: null,
    }),
  );

  await waitFor(() => expect(result.current.totaux.data?.dettesMillimes).toBe(2_200 * DT));
  expect(result.current.sources.data?.externe).toEqual({ totalMillimes: 5_100_500, resteACreditMillimes: 900 * DT, nbAchats: 3 });
  expect(result.current.externe.data?.produits.lignes.map((l) => [l.nom, l.totalMillimes])).toEqual([
    ['Engrais', 3_500 * DT],
    ['Mazout', 1_600_500],
  ]);
  expect(result.current.crediteurs.data?.lignes.map((l) => [l.nom, l.totalMillimes / DT, l.nb])).toEqual([
    ['Station Agil', 1_200, 3],
    ['Coop', 1_000, 1],
  ]);

  const standalone = (await listCredits(mockDb, { type: 'fournisseur' })).find((c) => c.sourceType === null);
  await act(() => result.current.removeCredit.mutateAsync(standalone!.id));

  await waitFor(() => expect(result.current.totaux.data?.dettesMillimes).toBe(1_900 * DT));
  expect(result.current.crediteurs.data?.lignes[0]).toMatchObject({ nom: 'Coop', totalMillimes: 1_000 * DT });
});
