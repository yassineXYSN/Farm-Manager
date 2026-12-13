import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getBilanGlobal } from '../../db/bilanGlobal';
import { createCaisse, deleteCaisse, getCaisse, listCaisses, updateCaisse, type CaisseInput } from '../../db/caisses';
import { getAssocies, setAssocies } from '../../db/parametres';
import {
  createRubrique,
  deleteRubrique,
  listRubriques,
  listRubriquesAvecUsage,
  mergeRubrique,
  renameRubrique,
  type Sens,
} from '../../db/rubriques';
import {
  createTransaction,
  deleteTransaction,
  getLastEntryKind,
  getTransaction,
  listApporteurs,
  listTransactions,
  updateTransaction,
  type TransactionAvecSolde,
  type TransactionFilter,
  type TransactionInput,
} from '../../db/transactions';
import type { Db } from '../../db/types';
import { useDb } from '../../db/useDb';
import { saveWithPhoto } from '../../utils/photoSave';
import { deletePhotos } from '../../utils/photos';

// React Query over the caisse repositories. Every mutation invalidates both
// prefixes below: a local query costs next to nothing, and a stale solde on
// any screen would be the worst bug this app could have.

export const caisseKeys = {
  all: ['caisses'] as const,
  list: ['caisses', 'list'] as const,
  detail: (id: number) => ['caisses', 'detail', id] as const,
  transactions: (caisseId: number, filter: TransactionFilter) => ['caisses', 'transactions', caisseId, filter] as const,
  transaction: (id: number | undefined) => ['caisses', 'transaction', id] as const,
  lastKind: (caisseId: number) => ['caisses', 'lastKind', caisseId] as const,
  apporteurs: ['caisses', 'apporteurs'] as const,
  bilan: ['caisses', 'bilan'] as const,
  associes: ['caisses', 'associes'] as const,
};

export const rubriqueKeys = {
  all: ['rubriques'] as const,
  list: (caisseId: number | undefined) => ['rubriques', 'list', caisseId ?? null] as const,
  usage: ['rubriques', 'usage'] as const,
};

function useInvalidate() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: caisseKeys.all }),
      client.invalidateQueries({ queryKey: rubriqueKeys.all }),
    ]);
  };
}

// --- Caisses ---

export function useCaisses() {
  const db = useDb();
  return useQuery({ queryKey: caisseKeys.list, queryFn: () => listCaisses(db) });
}

/** Absent id (a caisse being created) = no query. */
export function useCaisse(id: number | undefined) {
  const db = useDb();
  return useQuery({
    queryKey: caisseKeys.detail(id ?? 0),
    queryFn: () => getCaisse(db, id as number),
    enabled: id !== undefined,
  });
}

export function useSaveCaisse() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: number; input: CaisseInput }): Promise<number> => {
      if (id === undefined) {
        return createCaisse(db, input);
      }
      await updateCaisse(db, id, input);
      return id;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteCaisse() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: number) => {
      deletePhotos(await deleteCaisse(db, id));
    },
    onSuccess: invalidate,
  });
}

// --- Entries ---

// The repository returns the Excel order (oldest first, the order the solde
// accumulates in); the screen shows the newest first.
const newestFirst = (rows: TransactionAvecSolde[]) => [...rows].reverse();

export function useTransactions(caisseId: number, filter: TransactionFilter) {
  const db = useDb();
  return useQuery({
    queryKey: caisseKeys.transactions(caisseId, filter),
    queryFn: () => listTransactions(db, caisseId, filter),
    select: newestFirst,
    // Changing a filter keeps the current rows on screen until the new ones are read.
    placeholderData: keepPreviousData,
  });
}

export function useTransaction(id: number | undefined) {
  const db = useDb();
  return useQuery({
    queryKey: caisseKeys.transaction(id),
    queryFn: () => getTransaction(db, id as number),
    enabled: id !== undefined,
  });
}

export function useLastEntryKind(caisseId: number) {
  const db = useDb();
  return useQuery({ queryKey: caisseKeys.lastKind(caisseId), queryFn: () => getLastEntryKind(db, caisseId) });
}

export function useApporteurs() {
  const db = useDb();
  return useQuery({ queryKey: caisseKeys.apporteurs, queryFn: () => listApporteurs(db) });
}

export interface SaveTransactionArgs {
  caisseId: number;
  /** Absent = a new entry. */
  id?: number;
  /** photoUri is either the entry's current photo, a freshly picked cache URI, or null. */
  input: TransactionInput;
  /** The photo the entry had when the form opened. */
  previousPhotoUri: string | null;
}

/** Writes the entry with its photo (see saveWithPhoto for the file rules). */
async function saveTransaction(db: Db, { caisseId, id, input, previousPhotoUri }: SaveTransactionArgs) {
  return saveWithPhoto(input.photoUri ?? null, previousPhotoUri, async (photoUri) => {
    if (id === undefined) {
      return createTransaction(db, caisseId, { ...input, photoUri });
    }
    await updateTransaction(db, id, { ...input, photoUri });
    return id;
  });
}

export function useSaveTransaction() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (args: SaveTransactionArgs) => saveTransaction(db, args),
    onSuccess: invalidate,
  });
}

export function useDeleteTransaction() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: number) => {
      const photoUri = await deleteTransaction(db, id);
      if (photoUri) {
        deletePhotos([photoUri]);
      }
    },
    onSuccess: invalidate,
  });
}

// --- Rubriques ---

/** Global rubriques plus this caisse's own ones, every sens. */
export function useRubriques(caisseId?: number) {
  const db = useDb();
  return useQuery({ queryKey: rubriqueKeys.list(caisseId), queryFn: () => listRubriques(db, { caisseId }) });
}

export function useRubriquesAvecUsage() {
  const db = useDb();
  return useQuery({ queryKey: rubriqueKeys.usage, queryFn: () => listRubriquesAvecUsage(db) });
}

export function useCreateRubrique() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { nom: string; sens: Sens }) => createRubrique(db, input),
    onSuccess: invalidate,
  });
}

export function useRenameRubrique() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, nom }: { id: number; nom: string }) => renameRubrique(db, id, nom),
    onSuccess: invalidate,
  });
}

export function useMergeRubrique() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ fromId, intoId }: { fromId: number; intoId: number }) => mergeRubrique(db, fromId, intoId),
    onSuccess: invalidate,
  });
}

export function useDeleteRubrique() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: number) => deleteRubrique(db, id),
    onSuccess: invalidate,
  });
}

/** A global caisse's analysis (the first one without `globaleId`; null when there is none). */
export function useBilanGlobal(globaleId?: number) {
  const db = useDb();
  return useQuery({ queryKey: [...caisseKeys.bilan, globaleId ?? null], queryFn: () => getBilanGlobal(db, globaleId) });
}

export function useAssocies() {
  const db = useDb();
  return useQuery({ queryKey: caisseKeys.associes, queryFn: () => getAssocies(db) });
}

export function useSaveAssocies() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (noms: string[]) => setAssocies(db, noms), onSuccess: invalidate });
}
