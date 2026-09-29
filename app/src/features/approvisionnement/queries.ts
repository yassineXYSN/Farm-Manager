import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import {
  createApprovisionnement,
  deleteApprovisionnement,
  getApprovisionnement,
  getSourceTotals,
  listApprovisionnements,
  listFournisseurs,
  listProduits,
  updateApprovisionnement,
  type ApprovisionnementInput,
  type ApprovisionnementLigne,
  type SourceAppro,
} from '../../db/approvisionnement';
import { useDb } from '../../db/useDb';
import { saveWithPhoto } from '../../utils/photoSave';
import { deletePhotos } from '../../utils/photos';

// React Query over the approvisionnement repository. Every mutation
// invalidates the purchase queries, the credits ones (a purchase opens,
// changes or closes a supplier credit) and the caisses and rubriques ones (a
// purchase de notre société writes its dépense in a caisse, and may create
// the "Approvisionnement" rubrique).

export const approKeys = {
  all: ['approvisionnements'] as const,
  list: (source: SourceAppro) => ['approvisionnements', 'list', source] as const,
  totals: (source: SourceAppro) => ['approvisionnements', 'totals', source] as const,
  achat: (id: number | undefined) => ['approvisionnements', 'achat', id] as const,
  fournisseurs: ['approvisionnements', 'fournisseurs'] as const,
  produits: ['approvisionnements', 'produits'] as const,
};

const CREDITS_PREFIX = ['credits'] as const;
const CAISSES_PREFIX = ['caisses'] as const;
const RUBRIQUES_PREFIX = ['rubriques'] as const;

function useInvalidate() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: approKeys.all }),
      client.invalidateQueries({ queryKey: CREDITS_PREFIX }),
      client.invalidateQueries({ queryKey: CAISSES_PREFIX }),
      client.invalidateQueries({ queryKey: RUBRIQUES_PREFIX }),
    ]);
  };
}

// The repository returns the oldest first; the screen shows the newest first.
const newestFirst = (rows: ApprovisionnementLigne[]) => [...rows].reverse();

export function useApprovisionnements(source: SourceAppro) {
  const db = useDb();
  return useQuery({
    queryKey: approKeys.list(source),
    queryFn: () => listApprovisionnements(db, source),
    select: newestFirst,
    placeholderData: keepPreviousData,
  });
}

export function useSourceTotals(source: SourceAppro) {
  const db = useDb();
  return useQuery({
    queryKey: approKeys.totals(source),
    queryFn: () => getSourceTotals(db, source),
    // Switching sides keeps the current totals on screen until the new ones are read.
    placeholderData: keepPreviousData,
  });
}

/** Absent id (a purchase being created) = no query. */
export function useApprovisionnement(id: number | undefined) {
  const db = useDb();
  return useQuery({
    queryKey: approKeys.achat(id),
    queryFn: () => getApprovisionnement(db, id as number),
    enabled: id !== undefined,
  });
}

/**
 * Reads a purchase from the database now, not from the cache: a delete
 * confirmation must count the repayments made up to that moment.
 */
export function useReadApprovisionnement() {
  const db = useDb();
  const client = useQueryClient();
  return useCallback(
    (id: number) =>
      client.fetchQuery({ queryKey: approKeys.achat(id), queryFn: () => getApprovisionnement(db, id), staleTime: 0 }),
    [client, db],
  );
}

/** Names of the suppliers already entered, for suggestions. */
export function useFournisseurs() {
  const db = useDb();
  return useQuery({
    queryKey: approKeys.fournisseurs,
    queryFn: async () => (await listFournisseurs(db)).map((fournisseur) => fournisseur.nom),
  });
}

/** Products already bought, the most recent first, for suggestions. */
export function useProduits() {
  const db = useDb();
  return useQuery({ queryKey: approKeys.produits, queryFn: () => listProduits(db) });
}

export interface SaveApprovisionnementArgs {
  /** Absent = a new purchase. */
  id?: number;
  /** photoUri is the purchase's current photo, a freshly picked cache URI, or null. */
  input: ApprovisionnementInput;
  /** The photo the purchase had when the form opened. */
  previousPhotoUri: string | null;
}

export function useSaveApprovisionnement() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input, previousPhotoUri }: SaveApprovisionnementArgs) =>
      saveWithPhoto(input.photoUri ?? null, previousPhotoUri, async (photoUri) => {
        if (id === undefined) {
          return createApprovisionnement(db, { ...input, photoUri });
        }
        await updateApprovisionnement(db, id, { ...input, photoUri });
        return id;
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteApprovisionnement() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: number) => {
      const photoUri = await deleteApprovisionnement(db, id);
      if (photoUri) {
        deletePhotos([photoUri]);
      }
    },
    onSuccess: invalidate,
  });
}
