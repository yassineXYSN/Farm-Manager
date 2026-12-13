import { formatDateFr, todayIso } from '../../utils/dates';

// The names of the files this feature writes, and what they say to the
// farmer. Pure: the file system itself is in stockage.ts.

const SAUVEGARDE = /^ferme-backup-(\d{4}-\d{2}-\d{2})\.json$/;
const COPIE = /^ferme-avant-restauration-(\d{4}-\d{2}-\d{2})-(\d{2}h\d{2})\.json$/;
const IMPORT = /^ferme-avant-import-(\d{4}-\d{2}-\d{2})-(\d{2}h\d{2})\.json$/;
const MISE_A_JOUR = /^ferme-avant-mise-a-jour-v\d+-(\d{4}-\d{2}-\d{2})-(\d{2}h\d{2})\.json$/;

/** How many of each are kept on the phone; older ones are deleted when a new one is written. */
const GARDER = { sauvegarde: 10, copie: 5, miseAJour: 3 };

const pad = (value: number) => value.toString().padStart(2, '0');

/** "ferme-backup-2026-09-28.json": the name the brief gives it. */
export const nomSauvegarde = (aujourdhui: string) => `ferme-backup-${aujourdhui}.json`;

/** The copy of the phone's data written just before a restore replaces it. */
export const nomCopieAvantRestauration = (maintenant: Date) =>
  `ferme-avant-restauration-${todayIso(maintenant)}-${pad(maintenant.getHours())}h${pad(maintenant.getMinutes())}.json`;

/** The copy of the phone's data written just before an Excel import adds to it. */
export const nomCopieAvantImport = (maintenant: Date) =>
  `ferme-avant-import-${todayIso(maintenant)}-${pad(maintenant.getHours())}h${pad(maintenant.getMinutes())}.json`;

/**
 * The copy written when an update of the app is about to change the
 * database's layout (see initDatabase), named after the layout it had.
 */
export const nomCopieAvantMiseAJour = (versionSchema: number, maintenant: Date) =>
  `ferme-avant-mise-a-jour-v${versionSchema}-${todayIso(maintenant)}-${pad(maintenant.getHours())}h${pad(maintenant.getMinutes())}.json`;

/** "caisses-2026-09-28.pdf" for every caisse, "caisse-Vigne-2026-09-28.pdf" for one (or .xlsx). */
export function nomExport(caisse: string | null, aujourdhui: string, format: 'pdf' | 'xlsx'): string {
  if (caisse === null) {
    return `caisses-${aujourdhui}.${format}`;
  }
  const propre = caisse
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return propre ? `caisse-${propre}-${aujourdhui}.${format}` : `caisse-${aujourdhui}.${format}`;
}

export interface DescriptionFichier {
  type: 'sauvegarde' | 'copie' | 'miseAJour';
  libelle: string;
  /** Sorts newest last: a backup counts as the end of its day. */
  tri: string;
}

/** What a file of the backups folder is, or null for anything else. */
export function decrireFichier(nom: string): DescriptionFichier | null {
  const sauvegarde = SAUVEGARDE.exec(nom);
  if (sauvegarde) {
    return { type: 'sauvegarde', libelle: `Sauvegarde du ${formatDateFr(sauvegarde[1])}`, tri: `${sauvegarde[1]} 99h99` };
  }
  const copie = COPIE.exec(nom);
  if (copie) {
    return {
      type: 'copie',
      libelle: `Copie avant restauration du ${formatDateFr(copie[1])} à ${copie[2]}`,
      tri: `${copie[1]} ${copie[2]}`,
    };
  }
  const avantImport = IMPORT.exec(nom);
  if (avantImport) {
    return {
      type: 'copie',
      libelle: `Copie avant import Excel du ${formatDateFr(avantImport[1])} à ${avantImport[2]}`,
      tri: `${avantImport[1]} ${avantImport[2]}`,
    };
  }
  const miseAJour = MISE_A_JOUR.exec(nom);
  if (miseAJour) {
    return {
      type: 'miseAJour',
      libelle: `Copie avant mise à jour du ${formatDateFr(miseAJour[1])} à ${miseAJour[2]}`,
      tri: `${miseAJour[1]} ${miseAJour[2]}`,
    };
  }
  return null;
}

/** The backups and copies beyond the 10 and 5 latest; never a file this app did not name. */
export function fichiersASupprimer(noms: string[]): string[] {
  const supprimer: string[] = [];
  for (const type of ['sauvegarde', 'copie', 'miseAJour'] as const) {
    const miens = noms
      .map((nom) => ({ nom, description: decrireFichier(nom) }))
      .filter((fichier) => fichier.description?.type === type)
      .sort((a, b) => (b.description?.tri ?? '').localeCompare(a.description?.tri ?? ''));
    supprimer.push(...miens.slice(GARDER[type]).map((fichier) => fichier.nom));
  }
  return supprimer;
}

/** 412000 → "402 Ko". */
export function formatTaille(octets: number): string {
  if (octets < 1024) {
    return `${octets} octets`;
  }
  if (octets < 1024 * 1024) {
    return `${Math.round(octets / 1024)} Ko`;
  }
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}
