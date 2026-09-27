import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { listClients, listFournisseurs } from '../../db/contreparties';
import {
  createStandaloneCredit,
  deletePaiement,
  deleteStandaloneCredit,
  getCredit,
  listCredits,
  recordPaiement,
  updatePaiement,
  updateStandaloneCredit,
  type CreditFilter,
  type PaiementInput,
  type StandaloneCreditInput,
} from '../../db/credits';
import { getRappelSettings, setRappelSettings, type RappelSettings } from '../../db/parametres';
import { useDb } from '../../db/useDb';

// React Query over the credits repository. A credit or a payment changes the
// sales' Total encaissé and "crédit en cours", the purchases' Reste à payer
// and the name suggestions: every mutation invalidates all three modules.

export const creditKeys = {
  all: ['credits'] as const,
  list: (filter: CreditFilter) => ['credits', 'list', filter] as const,
  credit: (id: number | undefined) => ['credits', 'credit', id] as const,
  /** Open credits, for the reminders. */
  ouverts: ['credits', 'ouverts'] as const,
  noms: ['credits', 'noms'] as const,
};

export const parametresKeys = {
  all: ['parametres'] as const,
  rappels: ['parametres', 'rappels'] as const,
};

const RELATED_PREFIXES = [creditKeys.all, ['ventes'], ['approvisionnements']] as const;

function useInvalidate() {
  const client = useQueryClient();
  return async () => {
    await Promise.all(RELATED_PREFIXES.map((queryKey) => client.invalidateQueries({ queryKey })));
  };
}

export function useCredits(filter: CreditFilter) {
  const db = useDb();
  return useQuery({
    queryKey: creditKeys.list(filter),
    queryFn: () => listCredits(db, filter),
    // Switching filters keeps the current rows on screen until the new ones are read.
    placeholderData: keepPreviousData,
  });
}

/** A credit with its payments; absent id = no query. */
export function useCredit(id: number | undefined) {
  const db = useDb();
  return useQuery({
    queryKey: creditKeys.credit(id),
    queryFn: () => getCredit(db, id as number),
    enabled: id !== undefined,
  });
}

/**
 * Reads a credit from the database now, not from the cache: a delete
 * confirmation must count the payments made up to that moment.
 */
export function useReadCredit() {
  const db = useDb();
  const client = useQueryClient();
  return useCallback(
    (id: number) => client.fetchQuery({ queryKey: creditKeys.credit(id), queryFn: () => getCredit(db, id), staleTime: 0 }),
    [client, db],
  );
}

export function useOpenCredits() {
  const db = useDb();
  return useQuery({ queryKey: creditKeys.ouverts, queryFn: () => listCredits(db) });
}

/** Names already entered on each side, for suggestions. */
export function useClientsEtFournisseurs() {
  const db = useDb();
  return useQuery({
    queryKey: creditKeys.noms,
    queryFn: async () => ({
      clients: (await listClients(db)).map((client) => client.nom),
      fournisseurs: (await listFournisseurs(db)).map((fournisseur) => fournisseur.nom),
    }),
  });
}

export function useSaveStandaloneCredit() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: number; input: StandaloneCreditInput }) => {
      if (id === undefined) {
        return createStandaloneCredit(db, input);
      }
      await updateStandaloneCredit(db, id, input);
      return id;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteStandaloneCredit() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => deleteStandaloneCredit(db, id), onSuccess: invalidate });
}

export function useSavePaiement() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ creditId, id, input }: { creditId: number; id?: number; input: PaiementInput }) => {
      if (id === undefined) {
        return recordPaiement(db, creditId, input);
      }
      await updatePaiement(db, id, input);
      return id;
    },
    onSuccess: invalidate,
  });
}

export function useDeletePaiement() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => deletePaiement(db, id), onSuccess: invalidate });
}

export function useRappelSettings() {
  const db = useDb();
  return useQuery({ queryKey: parametresKeys.rappels, queryFn: () => getRappelSettings(db) });
}

export function useSaveRappelSettings() {
  const db = useDb();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (settings: RappelSettings) => setRappelSettings(db, settings),
    onSuccess: () => client.invalidateQueries({ queryKey: parametresKeys.all }),
  });
}
