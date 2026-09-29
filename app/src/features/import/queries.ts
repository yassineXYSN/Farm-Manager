import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

import appConfig from '../../../app.json';
import { creerSauvegarde, sauvegardeEnJson } from '../../db/backup';
import { apercuImport, importerCaisses, type FeuilleAImporter } from '../../db/importCaisses';
import { useDb } from '../../db/useDb';
import { lireClasseur } from '../../utils/xlsxLecture';
import { nomCopieAvantImport } from '../sauvegarde/fichiers';
import { choisirFichier, ecrireSauvegarde, lireOctets, supprimerAnciennes } from '../sauvegarde/stockage';
import { lireCaisses, type CaissesLues } from './lectureCaisses';

// The Excel import: pick and read the file (nothing written), preview what
// it would do against the phone's data, then write it — after a copy of the
// phone's data is kept in the backups folder.

export interface ClasseurChoisi {
  nomFichier: string;
  lues: CaissesLues;
}

/** Opens the phone's file picker and reads the workbook. Null if cancelled. */
export function useChoisirClasseur() {
  return useMutation({
    mutationFn: async (): Promise<ClasseurChoisi | null> => {
      const fichier = await choisirFichier();
      if (!fichier) {
        return null;
      }
      return { nomFichier: fichier.nom, lues: lireCaisses(lireClasseur(await lireOctets(fichier.uri))) };
    },
  });
}

/** What each chosen sheet would add, against the phone's data now. */
export function useApercuImport(feuilles: FeuilleAImporter[]) {
  const db = useDb();
  return useQuery({
    queryKey: ['import', 'apercu', feuilles.map((f) => [f.cible, f.lignes.length])],
    queryFn: () => apercuImport(db, feuilles),
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useImporter() {
  const db = useDb();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (feuilles: FeuilleAImporter[]) => {
      const maintenant = new Date();
      const sauvegarde = await creerSauvegarde(db, {
        versionApplication: appConfig.expo.version,
        plateforme: Platform.OS,
        maintenant,
      });
      const copie = nomCopieAvantImport(maintenant);
      await ecrireSauvegarde(copie, sauvegardeEnJson(sauvegarde));
      supprimerAnciennes();
      return { resultat: await importerCaisses(db, feuilles), copie };
    },
    // New caisses, rubriques and operations: every screen reads again.
    onSettled: () => client.invalidateQueries(),
  });
}
