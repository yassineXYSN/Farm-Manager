import { documentFromMlKit } from '../../utils/ocr/document';
import { extractFields } from '../../utils/ocr/extractFields';
import type { ChampsLus, MlKitPage } from '../../utils/ocr/types';
import type { PdfChoisi } from '../../utils/pdf';
import type { ScanDocument } from './scanner';

// From "Scanner", "Galerie" or "Fichier PDF" to the fields a scan proposes.
// Pure: the native steps come in as `deps`, so every path is tested in Jest.

export type SourceScan = 'scanner' | 'galerie' | 'pdf';

export interface ScanDeps {
  scanner: () => Promise<ScanDocument>;
  /** A photo from the phone's gallery; null if cancelled. */
  galerie: () => Promise<string | null>;
  choisirPdf: () => Promise<PdfChoisi | null>;
  pagesDuPdf: (uri: string, maxPages: number) => Promise<string[]>;
  lireTexte: (imageUri: string) => Promise<MlKitPage>;
}

export interface ScanResultat {
  /** What the purchase keeps: the page (JPEG) or the PDF. */
  documentUri: string;
  /** The pages as images, shown for comparison. */
  apercus: string[];
  /** The raw text read, pages separated by a blank line ('' if none). */
  texte: string;
  champs: ChampsLus;
}

export type LectureResultat =
  | { statut: 'annule' }
  /** Nothing to attach. */
  | { statut: 'erreur'; message: string }
  /** A document to attach; `probleme` when its text could not be read. */
  | { statut: 'lu'; scan: ScanResultat; probleme?: string };

export const MAX_PAGES_LUES = 3;
export const PDF_MAX_OCTETS = 15 * 1024 * 1024;

const detail = (error: unknown) => (error instanceof Error ? error.message : String(error));

type Document = { documentUri: string; pages: string[] } | { documentUri: string; pdf: string };

async function choisir(source: SourceScan, deps: ScanDeps): Promise<Document | LectureResultat> {
  if (source === 'scanner') {
    const scan = await deps.scanner();
    if (scan.statut === 'annule') {
      return { statut: 'annule' };
    }
    if (scan.statut === 'indisponible') {
      return {
        statut: 'erreur',
        message: `Le scanner de documents n'a pas pu s'ouvrir (${scan.message}). Prenez la facture en photo et choisissez-la avec « Depuis la galerie ».`,
      };
    }
    // Several pages stay together as one PDF (Android); one page is kept as its photo.
    const documentUri = scan.pages.length > 1 && scan.pdfUri ? scan.pdfUri : scan.pages[0];
    return { documentUri, pages: scan.pages };
  }
  if (source === 'galerie') {
    const uri = await deps.galerie();
    return uri ? { documentUri: uri, pages: [uri] } : { statut: 'annule' };
  }
  const pdf = await deps.choisirPdf();
  if (!pdf) {
    return { statut: 'annule' };
  }
  if (pdf.taille !== null && pdf.taille > PDF_MAX_OCTETS) {
    return {
      statut: 'erreur',
      message: 'Ce PDF est trop lourd (plus de 15 Mo). Choisissez un fichier plus petit ou photographiez la facture.',
    };
  }
  return { documentUri: pdf.uri, pdf: pdf.uri };
}

export async function lireDocument(
  source: SourceScan,
  deps: ScanDeps,
  { today, fournisseursConnus }: { today: string; fournisseursConnus: string[] },
): Promise<LectureResultat> {
  const document = await choisir(source, deps);
  if ('statut' in document) {
    return document;
  }
  let apercus: string[] = 'pages' in document ? document.pages : [];
  const unread = (probleme: string): LectureResultat => ({
    statut: 'lu',
    scan: { documentUri: document.documentUri, apercus, texte: '', champs: {} },
    probleme,
  });
  let pages: MlKitPage[];
  try {
    if ('pdf' in document) {
      apercus = await deps.pagesDuPdf(document.pdf, MAX_PAGES_LUES);
    }
    pages = [];
    for (const uri of apercus.slice(0, MAX_PAGES_LUES)) {
      pages.push(await deps.lireTexte(uri));
    }
  } catch (error) {
    return unread(`La lecture de la facture a échoué (${detail(error)}). Remplissez les champs vous-même.`);
  }
  const doc = documentFromMlKit(pages);
  if (doc.lines.length === 0) {
    return unread(
      "Aucun texte n'a été lu sur ce document. Reprenez-le de plus près, bien à plat et éclairé, ou remplissez les champs vous-même.",
    );
  }
  return {
    statut: 'lu',
    scan: { documentUri: document.documentUri, apercus, texte: doc.text, champs: extractFields(doc, { today, fournisseursConnus }) },
  };
}
