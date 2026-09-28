import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { convertB64 } from 'react-native-pdf-to-image';

// The only file importing the PDF modules. Text recognition reads images,
// so a PDF's pages are rendered to images first (Android PdfRenderer, iOS
// PDFKit), wide enough for small print.

/** Page width in pixels: about 240 dpi for an A4 page. */
const LARGEUR_PAGE = 2000;

export interface PdfChoisi {
  uri: string;
  /** Bytes, when the phone says. */
  taille: number | null;
}

export async function choisirPdf(): Promise<PdfChoisi | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) {
    return null;
  }
  let taille = asset.size ?? null;
  if (taille === null) {
    try {
      taille = new File(asset.uri).size;
    } catch {
      taille = null;
    }
  }
  return { uri: asset.uri, taille };
}

const toFileUri = (path: string) => (path.startsWith('file://') || path.startsWith('content://') ? path : `file://${path}`);

/** The first `maxPages` pages as image URIs (file://), for reading and showing. */
export async function pagesDuPdf(uri: string, maxPages: number): Promise<string[]> {
  const base64 = await new File(uri).base64();
  // The module renders every page; the ones not read are removed at once.
  const { outputFiles = [] } = await convertB64(base64, LARGEUR_PAGE);
  const pages = outputFiles.map(toFileUri);
  for (const extra of pages.slice(maxPages)) {
    try {
      new File(extra).delete();
    } catch {
      // A cache file: the system clears it anyway.
    }
  }
  return pages.slice(0, maxPages);
}
