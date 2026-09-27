import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useDb } from '../../db/useDb';
import {
  createSite,
  createVente,
  deleteSite,
  deleteVente,
  getSite,
  getSiteTotals,
  getVente,
  listClients,
  listSites,
  listVentes,
  renameSite,
  updateVente,
  type VenteInput,
  type VenteLigne,
} from '../../db/ventes';

// React Query over the ventes repository. Every mutation invalidates the
// ventes queries and the credits ones (a sale opens, changes or closes a
// client credit), so no screen can show a stale total.

export const venteKeys = {
  all: ['ventes'] as const,
  sites: ['ventes', 'sites'] as const,
  site: (id: number | undefined) => ['ventes', 'site', id] as const,
  totals: (siteId: number) => ['ventes', 'totals', siteId] as const,
  list: (siteId: number) => ['ventes', 'list', siteId] as const,
  vente: (id: number | undefined) => ['ventes', 'vente', id] as const,
  clients: ['ventes', 'clients'] as const,
};

const CREDITS_PREFIX = ['credits'] as const;

function useInvalidate() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: venteKeys.all }),
      client.invalidateQueries({ queryKey: CREDITS_PREFIX }),
    ]);
  };
}

// --- Sites ---

export function useSites() {
  const db = useDb();
  return useQuery({ queryKey: venteKeys.sites, queryFn: () => listSites(db) });
}

/** Name and what deleting it would remove; absent id (a site being created) = no query. */
export function useSite(id: number | undefined) {
  const db = useDb();
  return useQuery({ queryKey: venteKeys.site(id), queryFn: () => getSite(db, id as number), enabled: id !== undefined });
}

export function useSiteTotals(siteId: number) {
  const db = useDb();
  return useQuery({ queryKey: venteKeys.totals(siteId), queryFn: () => getSiteTotals(db, siteId) });
}

export function useSaveSite() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, nom }: { id?: number; nom: string }): Promise<number> => {
      if (id === undefined) {
        return createSite(db, nom);
      }
      await renameSite(db, id, nom);
      return id;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteSite() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => deleteSite(db, id), onSuccess: invalidate });
}

// --- Ventes ---

// The repository returns the Excel order (the order the running total
// accumulates in); the screen shows the newest first.
const newestFirst = (rows: VenteLigne[]) => [...rows].reverse();

export function useVentes(siteId: number) {
  const db = useDb();
  return useQuery({
    queryKey: venteKeys.list(siteId),
    queryFn: () => listVentes(db, siteId),
    select: newestFirst,
    placeholderData: keepPreviousData,
  });
}

export function useVente(id: number | undefined) {
  const db = useDb();
  return useQuery({ queryKey: venteKeys.vente(id), queryFn: () => getVente(db, id as number), enabled: id !== undefined });
}

/**
 * Reads a sale from the database now, not from the cache: a delete
 * confirmation must count the repayments received up to that moment.
 */
export function useReadVente() {
  const db = useDb();
  const client = useQueryClient();
  return useCallback(
    (id: number) => client.fetchQuery({ queryKey: venteKeys.vente(id), queryFn: () => getVente(db, id), staleTime: 0 }),
    [client, db],
  );
}

/** Names of the clients already entered, for suggestions. */
export function useClients() {
  const db = useDb();
  return useQuery({
    queryKey: venteKeys.clients,
    queryFn: async () => (await listClients(db)).map((client) => client.nom),
  });
}

export function useSaveVente() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ siteId, id, input }: { siteId: number; id?: number; input: VenteInput }): Promise<number> => {
      if (id === undefined) {
        return createVente(db, siteId, input);
      }
      await updateVente(db, id, input);
      return id;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteVente() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => deleteVente(db, id), onSuccess: invalidate });
}
