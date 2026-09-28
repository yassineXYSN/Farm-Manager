import { launchScanner, type ScanResult } from '@dariyd/react-native-document-scanner';
import * as ImagePicker from 'expo-image-picker';

// The only file importing the document scanner: Google ML Kit Document
// Scanner on Android (from Google Play services), Apple VisionKit on iOS.
// It finds the page, straightens it, crops it; the farmer can also import a
// photo from the gallery inside it.

export type ScanDocument =
  | { statut: 'ok'; pages: string[]; pdfUri: string | null }
  | { statut: 'annule' }
  | { statut: 'indisponible'; message: string };

const OPTIONS = {
  quality: 0.8,
  // Long edge capped: plenty for the text, and a photo of a few hundred Ko on the phone.
  maxWidth: 2400,
  maxHeight: 2400,
  pageLimit: 5,
  galleryImportAllowed: true,
  scannerMode: 'full' as const,
  // Android: several pages are kept together as one PDF document.
  includePdf: true,
};

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'object' && error !== null && 'errorMessage' in error) {
    return String((error as { errorMessage: unknown }).errorMessage);
  }
  return String(error);
}

export async function scannerDocument(): Promise<ScanDocument> {
  // The scanner runs in Google Play services with its own camera access; the
  // app asks only so a camera permission declared for its photos is not in the way.
  const permission = await ImagePicker.getCameraPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    await ImagePicker.requestCameraPermissionsAsync();
  }
  let result: ScanResult;
  try {
    result = await launchScanner(OPTIONS);
  } catch (error) {
    // Rejected only when the native module is missing (Expo Go, or a dev client not rebuilt).
    return { statut: 'indisponible', message: messageOf(error) };
  }
  if (result.didCancel) {
    return { statut: 'annule' };
  }
  const pages = (result.images ?? []).map((image) => image.uri);
  if (result.error || pages.length === 0) {
    return { statut: 'indisponible', message: result.errorMessage ?? 'aucune page reçue' };
  }
  return { statut: 'ok', pages, pdfUri: result.pdf?.uri ?? null };
}
