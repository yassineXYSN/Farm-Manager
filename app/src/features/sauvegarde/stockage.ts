import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';

import { DomainError } from '../../db/errors';
import { decrireFichier, fichiersASupprimer, formatTaille, type DescriptionFichier } from './fichiers';

// The files of the backup feature: the `sauvegardes/` folder in the app's
// documents (exports and the copies kept before a restore), the Excel files
// in the cache, and the phone's file picker. The only file of this feature
// that imports expo-file-system or expo-document-picker.

/** A backup of a season's bookkeeping is well under a megabyte; anything this big is another file. */
const TAILLE_MAX = 20 * 1024 * 1024;

const sauvegardes = () => new Directory(Paths.document, 'sauvegardes');

function dossier(directory: Directory): Directory {
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

export interface FichierLocal extends DescriptionFichier {
  nom: string;
  uri: string;
  /** Bytes, when the phone says. */
  taille: number | null;
}

const tailleDe = (file: File) => {
  try {
    return file.size ?? null;
  } catch {
    return null;
  }
};

/**
 * Writes a backup (or the copy kept before a restore) into `sauvegardes/`:
 * first under a temporary name, read back and compared, then moved over any
 * file of the same name — a write that fails half-way never spoils the
 * previous backup of the day. Returns the file's URI.
 */
export async function ecrireSauvegarde(nom: string, texte: string): Promise<string> {
  const dir = dossier(sauvegardes());
  const provisoire = new File(dir, `${nom}.partiel`);
  provisoire.write(texte);
  if ((await provisoire.text()) !== texte) {
    provisoire.delete();
    throw new DomainError("La sauvegarde n'a pas pu être écrite correctement sur le téléphone (mémoire pleine ?).");
  }
  const cible = new File(dir, nom);
  await provisoire.move(cible, { overwrite: true });
  return cible.uri;
}

/** The backups and copies kept on the phone, newest first. */
export function listerSauvegardes(): FichierLocal[] {
  const dir = sauvegardes();
  if (!dir.exists) {
    return [];
  }
  const fichiers: FichierLocal[] = [];
  for (const entree of dir.list()) {
    const description = entree instanceof File ? decrireFichier(entree.name) : null;
    if (entree instanceof File && description) {
      fichiers.push({ ...description, nom: entree.name, uri: entree.uri, taille: tailleDe(entree) });
    }
  }
  return fichiers.sort((a, b) => b.tri.localeCompare(a.tri));
}

/**
 * Keeps the 10 latest backups and 5 latest copies (fichiers.ts). Best effort,
 * and never throws: it runs after a restore has replaced his data, where an
 * error would wrongly read as "nothing was changed".
 */
export function supprimerAnciennes(): void {
  try {
    const dir = sauvegardes();
    if (!dir.exists) {
      return;
    }
    const noms = dir.list().map((entree) => (entree instanceof File ? entree.name : ''));
    for (const nom of fichiersASupprimer(noms)) {
      try {
        new File(dir, nom).delete();
      } catch (error) {
        console.warn(`Ancienne sauvegarde non supprimée : ${nom}`, error);
      }
    }
  } catch (error) {
    console.warn('Anciennes sauvegardes non triées', error);
  }
}

const tropGros = (taille: number) =>
  new DomainError(`Ce fichier est trop gros pour être une sauvegarde de Firemti (${formatTaille(taille)}). Rien n'a été modifié.`);

/** A file's text, refusing anything too big to be a backup (a video picked by mistake). */
export async function lireFichier(uri: string): Promise<string> {
  const file = new File(uri);
  const taille = tailleDe(file);
  if (taille !== null && taille > TAILLE_MAX) {
    throw tropGros(taille);
  }
  return file.text();
}

/** A file's bytes (an Excel workbook to import), refusing anything far too big for one. */
export async function lireOctets(uri: string): Promise<Uint8Array> {
  const file = new File(uri);
  const taille = tailleDe(file);
  if (taille !== null && taille > TAILLE_MAX) {
    throw new DomainError(`Ce fichier est trop gros pour être un classeur de caisses (${formatTaille(taille)}).`);
  }
  return file.bytes();
}

/**
 * The phone's file picker (Drive, Téléchargements, WhatsApp…), any type: a
 * backup received on WhatsApp is not always labelled JSON. The file is
 * checked by its content. Null if cancelled.
 */
export async function choisirFichier(): Promise<{ uri: string; nom: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) {
    return null;
  }
  if (asset.size && asset.size > TAILLE_MAX) {
    throw tropGros(asset.size);
  }
  return { uri: asset.uri, nom: asset.name };
}

/** An export (PDF or Excel), written in the cache for the share sheet. Returns its URI. */
export function ecrireExport(nom: string, octets: Uint8Array): string {
  const file = new File(dossier(new Directory(Paths.cache, 'exports')), nom);
  file.write(octets);
  return file.uri;
}

/**
 * Lets him pick a folder (Téléchargements, Documents, a memory card…) and
 * writes a copy of the file there, so it stays on the phone without any app
 * to send it to. Returns the folder's name, or null when he cancels.
 */
export async function enregistrerCopie(uri: string, nom: string, mimeType: string): Promise<string | null> {
  let choisi: Directory;
  try {
    choisi = await Directory.pickDirectoryAsync();
  } catch (e) {
    if (/cancel/i.test(String(e instanceof Error ? e.message : e))) {
      return null;
    }
    throw e;
  }
  choisi.createFile(nom, mimeType).write(await new File(uri).bytes());
  return choisi.name;
}
