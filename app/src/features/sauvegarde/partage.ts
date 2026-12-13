import { DomainError } from '../../db/errors';

// The only import of expo-sharing, required when a file is shared rather than
// at start, so a build without the module fails on this action only, with a
// message naming the file. (A dev client built before Phase 6 cannot start
// this app anyway: Phase 6's native modules are imported at start.)

interface Partage {
  mimeType: string;
  /** Title of the share sheet on Android. */
  titre: string;
  /** iOS type identifier. */
  uti: string;
}

/** Opens the phone's share sheet (Drive, WhatsApp, e-mail…) on a file of the app. */
export async function partagerFichier(uri: string, { mimeType, titre, uti }: Partage, nomAffiche: string): Promise<void> {
  let Sharing: typeof import('expo-sharing');
  try {
    Sharing = require('expo-sharing') as typeof import('expo-sharing');
  } catch {
    throw new DomainError(
      `Cette version de l'application ne peut pas ouvrir le partage. Le fichier est bien enregistré sur le téléphone : ${nomAffiche}.`,
    );
  }
  if (!(await Sharing.isAvailableAsync())) {
    throw new DomainError(`Le partage n'est pas disponible sur ce téléphone. Le fichier est bien enregistré : ${nomAffiche}.`);
  }
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: titre, UTI: uti });
}

export const PARTAGE_SAUVEGARDE = { mimeType: 'application/json', titre: 'Envoyer la sauvegarde', uti: 'public.json' };
export const PARTAGE_EXCEL = {
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  titre: 'Envoyer le fichier Excel',
  uti: 'org.openxmlformats.spreadsheetml.sheet',
};
export const PARTAGE_PDF = { mimeType: 'application/pdf', titre: 'Envoyer le PDF', uti: 'com.adobe.pdf' };

/** The two formats an export can take: a PDF opens on any phone, a workbook needs a spreadsheet app (and can be imported back). */
export type FormatExport = 'pdf' | 'xlsx';
export const PARTAGE_FORMAT: Record<FormatExport, Partage> = { pdf: PARTAGE_PDF, xlsx: PARTAGE_EXCEL };
