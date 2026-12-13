import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

import appConfig from '../../../app.json';
import { listApprovisionnements } from '../../db/approvisionnement';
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
import { classeurCaisses, donneesCaisses } from './excelCaisses';
import { classeurAppro, classeurStock, donneesStock } from './excelListes';
import { htmlAppro, htmlCaisses, htmlStock } from './exportPdf';
import { nomCopieAvantRestauration, nomExport, nomSauvegarde } from './fichiers';
import { htmlEnPdf } from './pdf';
import { PARTAGE_FORMAT, PARTAGE_SAUVEGARDE, partagerFichier, type FormatExport } from './partage';
import {
  ecrireExport,
  ecrireSauvegarde,
  enregistrerCopie,
  lireFichier,
  lireOctets,
  listerSauvegardes,
  supprimerAnciennes,
} from './stockage';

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

/** A PDF or a workbook made and waiting in the app's cache. */
export interface FichierExport {
  nom: string;
  uri: string;
  format: FormatExport;
}

/**
 * Writes the export in the cache: the page printed to a PDF, or the workbook.
 * Both are built on demand — the other one is never made.
 * shortcut: the PDF printed by the system stays in the OS cache too, until Android clears it.
 */
async function fichierExport(
  format: FormatExport,
  nom: string,
  html: () => Promise<string>,
  classeur: () => Promise<Uint8Array>,
): Promise<FichierExport> {
  const octets = format === 'pdf' ? await lireOctets(await htmlEnPdf(await html())) : await classeur();
  return { nom, uri: ecrireExport(nom, octets), format };
}

/** Some caisses (null = all) as a PDF or an Excel workbook, waiting to be kept or sent. */
export function useExporterCaisses() {
  const db = useDb();
  return useMutation({
    mutationFn: async ({ caisseIds, nomCaisse, format }: { caisseIds: number[]; nomCaisse: string | null; format: FormatExport }) => {
      const aujourdhui = todayIso();
      return fichierExport(
        format,
        nomExport(nomCaisse, aujourdhui, format),
        async () => htmlCaisses(await donneesCaisses(db, caisseIds, aujourdhui)),
        () => classeurCaisses(db, caisseIds, { aujourdhui, cree: new Date() }),
      );
    },
  });
}

/** The stock or the approvisionnements as a PDF or an Excel workbook, waiting to be kept or sent. */
export function useExporterListe() {
  const db = useDb();
  return useMutation({
    mutationFn: async ({ quoi, format }: { quoi: 'stock' | 'appro'; format: FormatExport }) => {
      const aujourdhui = todayIso();
      const cree = new Date();
      return fichierExport(
        format,
        `${quoi === 'stock' ? 'stock' : 'approvisionnements'}-${aujourdhui}.${format}`,
        async () =>
          quoi === 'stock'
            ? htmlStock(await donneesStock(db), aujourdhui)
            : htmlAppro(await listApprovisionnements(db, 'interne'), await listApprovisionnements(db, 'externe'), aujourdhui),
        () => (quoi === 'stock' ? classeurStock(db, { cree }) : classeurAppro(db, { cree })),
      );
    },
  });
}

/** Keeps a copy of the file in a folder he picks (null = he cancelled): it stays on the phone. */
export function useEnregistrerExport() {
  return useMutation({ mutationFn: ({ nom, uri, format }: FichierExport) => enregistrerCopie(uri, nom, PARTAGE_FORMAT[format].mimeType) });
}

/** Opens the share sheet on the file. */
export function useEnvoyerExport() {
  return useMutation({ mutationFn: ({ nom, uri, format }: FichierExport) => partagerFichier(uri, PARTAGE_FORMAT[format], nom) });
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
