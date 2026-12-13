import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { Platform } from 'react-native';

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
import appConfig from '../../../app.json';
import { creerSauvegarde, sauvegardeEnJson } from '../../db/backup';
import { apercuImportAppro, importerAppro, type LigneAppro } from '../../db/importAppro';
import { useDb } from '../../db/useDb';
import { lireClasseur } from '../../utils/xlsxLecture';
import { nomCopieAvantImport } from '../sauvegarde/fichiers';
import { choisirFichier, ecrireSauvegarde, lireOctets, supprimerAnciennes } from '../sauvegarde/stockage';
import { lireAppro, type ApproLu } from './lectureAppro';
import { saveWithPhoto } from '../../utils/photoSave';
import { deletePhotos } from '../../utils/photos';

// React Query over the approvisionnement repository. Every mutation
// invalidates the purchase queries and the credits ones: a purchase is always
// à crédit (R27), so it opens, changes or closes a supplier credit. It never
// touches a caisse.

export const approKeys = {
  all: ['approvisionnements'] as const,
  list: (source: SourceAppro) => ['approvisionnements', 'list', source] as const,
  totals: (source: SourceAppro) => ['approvisionnements', 'totals', source] as const,
  achat: (id: number | undefined) => ['approvisionnements', 'achat', id] as const,
  fournisseurs: ['approvisionnements', 'fournisseurs'] as const,
  produits: ['approvisionnements', 'produits'] as const,
};

const CREDITS_PREFIX = ['credits'] as const;

function useInvalidate() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: approKeys.all }),
      client.invalidateQueries({ queryKey: CREDITS_PREFIX }),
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

// --- Import of an approvisionnement workbook: pick and read the file (nothing
// written), preview against the phone's data, then write after a copy of the data.

export interface ClasseurAppro {
  nomFichier: string;
  /** Null: the file has no purchases table. */
  lu: ApproLu | null;
}

/** Opens the phone's file picker and reads the workbook. Null if cancelled. */
export function useChoisirClasseurAppro() {
  return useMutation({
    mutationFn: async (): Promise<ClasseurAppro | null> => {
      const fichier = await choisirFichier();
      if (!fichier) {
        return null;
      }
      return { nomFichier: fichier.nom, lu: lireAppro(lireClasseur(await lireOctets(fichier.uri))) };
    },
  });
}

export function useApercuImportAppro(lignes: LigneAppro[]) {
  const db = useDb();
  return useQuery({
    queryKey: ['approvisionnements', 'apercu', lignes.length, lignes[0]?.ligneExcel],
    queryFn: () => apercuImportAppro(db, lignes),
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useImporterAppro() {
  const db = useDb();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (lignes: LigneAppro[]) => {
      const maintenant = new Date();
      const sauvegarde = await creerSauvegarde(db, {
        versionApplication: appConfig.expo.version,
        plateforme: Platform.OS,
        maintenant,
      });
      const copie = nomCopieAvantImport(maintenant);
      await ecrireSauvegarde(copie, sauvegardeEnJson(sauvegarde));
      supprimerAnciennes();
      return { resultat: await importerAppro(db, lignes), copie };
    },
    // Purchases, suppliers, credits and caisse dépenses: every screen reads again.
    onSettled: () => client.invalidateQueries(),
  });
}
