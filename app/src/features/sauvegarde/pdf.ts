import { DomainError } from '../../db/errors';

// The only import of expo-print, required when a PDF is made rather than at
// start (as partage.ts does for expo-sharing): a build without the module
// fails on this action only, and the Excel export still works.

/** Prints an HTML page to a one-page-wide A4 PDF in the app's cache. Returns the file's URI. */
export async function htmlEnPdf(html: string): Promise<string> {
  let Print: typeof import('expo-print');
  try {
    Print = require('expo-print') as typeof import('expo-print');
  } catch {
    throw new DomainError("Cette version de l'application ne sait pas encore faire de PDF. Utilisez l'export Excel en attendant la mise à jour.");
  }
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  return uri;
}
