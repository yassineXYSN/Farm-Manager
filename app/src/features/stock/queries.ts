import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

import appConfig from '../../../app.json';
import { creerSauvegarde, sauvegardeEnJson } from '../../db/backup';
import { apercuImportStock, importerStock, type LigneStock } from '../../db/importStock';
import {
  createMouvement,
  createProduit,
  deleteMouvement,
  deleteProduit,
  getMouvement,
  getProduitsRecents,
  getStockProduit,
  listMouvements,
  listSitesStock,
  listStock,
  trouverOuCreerSite,
  updateMouvement,
  updateProduit,
  type MouvementInput,
  type ProduitInput,
} from '../../db/stock';
import { transfererStock, type TransfertInput } from '../../db/transfert';
import { useDb } from '../../db/useDb';
import { lireClasseur } from '../../utils/xlsxLecture';
import { nomCopieAvantImport } from '../sauvegarde/fichiers';
import { choisirFichier, ecrireSauvegarde, lireOctets, supprimerAnciennes } from '../sauvegarde/stockage';
import { lireStock, type StockLu } from './lectureStock';

// React Query over the stock repositories. Every mutation invalidates the
// whole 'stock' prefix: a local query costs next to nothing, and a stale
// quantity on any screen would be the worst bug this module could have.

export const stockKeys = {
  all: ['stock'] as const,
  list: ['stock', 'list'] as const,
  produit: (id: number) => ['stock', 'produit', id] as const,
  mouvements: (produitId: number) => ['stock', 'mouvements', produitId] as const,
  mouvement: (id: number | undefined) => ['stock', 'mouvement', id] as const,
  sites: ['stock', 'sites'] as const,
  recents: ['stock', 'recents'] as const,
};

function useInvalidate() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: stockKeys.all });
}

export function useStock() {
  const db = useDb();
  return useQuery({ queryKey: stockKeys.list, queryFn: () => listStock(db) });
}

export function useStockProduit(id: number | undefined) {
  const db = useDb();
  return useQuery({ queryKey: stockKeys.produit(id ?? 0), queryFn: () => getStockProduit(db, id as number), enabled: id !== undefined });
}

export function useMouvements(produitId: number) {
  const db = useDb();
  return useQuery({ queryKey: stockKeys.mouvements(produitId), queryFn: () => listMouvements(db, produitId) });
}

export function useMouvement(id: number | undefined) {
  const db = useDb();
  return useQuery({ queryKey: stockKeys.mouvement(id), queryFn: () => getMouvement(db, id as number), enabled: id !== undefined });
}

/** The products moved most recently, for the quick stock screen. */
export function useProduitsRecents() {
  const db = useDb();
  return useQuery({ queryKey: stockKeys.recents, queryFn: () => getProduitsRecents(db) });
}

export function useSitesStock() {
  const db = useDb();
  return useQuery({ queryKey: stockKeys.sites, queryFn: () => listSitesStock(db) });
}

export function useSaveProduit() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: number; input: ProduitInput }): Promise<number> => {
      if (id === undefined) {
        return createProduit(db, input);
      }
      await updateProduit(db, id, input);
      return id;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteProduit() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => deleteProduit(db, id), onSuccess: invalidate });
}

export function useSaveMouvement() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: number; input: MouvementInput }) => {
      if (id === undefined) {
        await createMouvement(db, input);
      } else {
        await updateMouvement(db, id, input);
      }
    },
    onSuccess: invalidate,
  });
}

export function useDeleteMouvement() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => deleteMouvement(db, id), onSuccess: invalidate });
}

export function useTransferer() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: TransfertInput) => transfererStock(db, input), onSuccess: invalidate });
}

/** A site typed in the picker: found by name, or created. Returns its id. */
export function useCreerSite() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (nom: string) => trouverOuCreerSite(db, nom), onSuccess: invalidate });
}

// --- Import of his movements sheet: pick and read the file (nothing written),
// preview against the phone's data, then write after a copy of the data.

export interface ClasseurStock {
  nomFichier: string;
  /** Null: the file has no movements table. */
  lu: StockLu | null;
}

/** Opens the phone's file picker and reads the workbook. Null if cancelled. */
export function useChoisirClasseurStock() {
  return useMutation({
    mutationFn: async (): Promise<ClasseurStock | null> => {
      const fichier = await choisirFichier();
      if (!fichier) {
        return null;
      }
      return { nomFichier: fichier.nom, lu: lireStock(lireClasseur(await lireOctets(fichier.uri))) };
    },
  });
}

export function useApercuImportStock(lignes: LigneStock[]) {
  const db = useDb();
  return useQuery({
    queryKey: ['stock', 'apercu', lignes.length, lignes[0]?.ligneExcel],
    queryFn: () => apercuImportStock(db, lignes),
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useImporterStock() {
  const db = useDb();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (lignes: LigneStock[]) => {
      const maintenant = new Date();
      const sauvegarde = await creerSauvegarde(db, {
        versionApplication: appConfig.expo.version,
        plateforme: Platform.OS,
        maintenant,
      });
      const copie = nomCopieAvantImport(maintenant);
      await ecrireSauvegarde(copie, sauvegardeEnJson(sauvegarde));
      supprimerAnciennes();
      return { resultat: await importerStock(db, lignes), copie };
    },
    onSettled: () => client.invalidateQueries(),
  });
}
