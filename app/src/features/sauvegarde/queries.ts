import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

import appConfig from '../../../app.json';
import {
  compterDonnees,
  creerSauvegarde,
  lireJsonSauvegarde,
  remplacerDonnees,
  sauvegardeEnJson,
  verifierSauvegarde,
  type SauvegardeVerifiee,
} from '../../db/backup';
import { ouvrirBaseVide } from '../../db/baseVide';
import type { Db } from '../../db/types';
import { useDb } from '../../db/useDb';
import { todayIso } from '../../utils/dates';
import { classeurCaisses } from './excelCaisses';
import { nomCopieAvantRestauration, nomExcel, nomSauvegarde } from './fichiers';
import { PARTAGE_EXCEL, PARTAGE_SAUVEGARDE, partagerFichier } from './partage';
import { ecrireExcel, ecrireSauvegarde, lireFichier, listerSauvegardes, supprimerAnciennes } from './stockage';

export const sauvegardeKeys = {
  all: ['sauvegardes'] as const,
  locales: ['sauvegardes', 'locales'] as const,
  /** What the phone holds now, for the restore preview. */
  compte: ['sauvegardes', 'compte'] as const,
};

/** The whole database as backup text. */
async function sauvegardeTexte(db: Db) {
  const sauvegarde = await creerSauvegarde(db, {
    versionApplication: appConfig.expo.version,
    plateforme: Platform.OS,
    maintenant: new Date(),
  });
  return { sauvegarde, texte: sauvegardeEnJson(sauvegarde) };
}

export function useSauvegardesLocales() {
  return useQuery({ queryKey: sauvegardeKeys.locales, queryFn: async () => listerSauvegardes() });
}

export function useCompteTelephone() {
  const db = useDb();
  return useQuery({ queryKey: sauvegardeKeys.compte, queryFn: () => compterDonnees(db), staleTime: 0 });
}

/** Writes today's backup into the phone's backups folder, then opens the share sheet on it. */
export function useExporterSauvegarde() {
  const db = useDb();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { sauvegarde, texte } = await sauvegardeTexte(db);
      const nom = nomSauvegarde(todayIso());
      const uri = await ecrireSauvegarde(nom, texte);
      supprimerAnciennes();
      await client.invalidateQueries({ queryKey: sauvegardeKeys.locales });
      await partagerFichier(uri, PARTAGE_SAUVEGARDE, nom);
      return { nom, compte: Object.fromEntries(Object.entries(sauvegarde.controle).map(([table, c]) => [table, c.lignes])) };
    },
  });
}

/** Sends a backup kept on the phone again (one exported but never sent, a copy before a restore). */
export function useEnvoyerSauvegarde() {
  return useMutation({
    mutationFn: ({ uri, nom }: { uri: string; nom: string }) => partagerFichier(uri, PARTAGE_SAUVEGARDE, nom),
  });
}

/** The Excel workbook of some caisses (null = all), opened in the share sheet. */
export function useExporterExcel() {
  const db = useDb();
  return useMutation({
    mutationFn: async ({ caisseIds, nomCaisse }: { caisseIds: number[]; nomCaisse: string | null }) => {
      const aujourdhui = todayIso();
      const octets = await classeurCaisses(db, caisseIds, { aujourdhui, cree: new Date() });
      const nom = nomExcel(nomCaisse, aujourdhui);
      await partagerFichier(ecrireExcel(nom, octets), PARTAGE_EXCEL, nom);
      return { nom };
    },
  });
}

/** Reads a file and checks it through a scratch database; the phone's data is not touched. */
export function useVerifierFichier() {
  return useMutation({
    mutationFn: async ({ uri }: { uri: string; nom: string }) =>
      verifierSauvegarde(lireJsonSauvegarde(await lireFichier(uri)), ouvrirBaseVide),
  });
}

/**
 * Replaces the phone's data with a checked backup: first a copy of what is
 * there now (written and read back — the undo), then the replacement in one
 * transaction. Whatever happens, every screen re-reads the database.
 */
export function useRestaurer() {
  const db = useDb();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (verifiee: SauvegardeVerifiee) => {
      const { texte } = await sauvegardeTexte(db);
      const copie = nomCopieAvantRestauration(new Date());
      await ecrireSauvegarde(copie, texte);
      await remplacerDonnees(db, verifiee);
      supprimerAnciennes();
      return { copie };
    },
    onSettled: () => client.invalidateQueries(),
  });
}
