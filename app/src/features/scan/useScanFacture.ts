import { useCallback, useRef, useState } from 'react';

import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { choisirPdf, pagesDuPdf } from '../../utils/pdf';
import { pickPhoto } from '../../utils/photos';
import { useFournisseurs } from '../approvisionnement/queries';
import { lireDocument, type LectureResultat, type ScanDeps, type SourceScan } from './lecture';
import { scannerDocument } from './scanner';
import { lireTexte } from './texte';

const NATIVE: ScanDeps = {
  scanner: scannerDocument,
  galerie: () => pickPhoto('galerie'),
  choisirPdf,
  pagesDuPdf,
  lireTexte,
};

/** Scans, picks or opens an invoice and reads it; `enCours` while the phone works. One at a time. */
export function useScanFacture() {
  const fournisseurs = useFournisseurs();
  const [enCours, setEnCours] = useState<SourceScan | null>(null);
  // Set synchronously: a double tap must not open the scanner twice.
  const busy = useRef(false);

  const lancer = useCallback(
    async (source: SourceScan): Promise<LectureResultat> => {
      if (busy.current) {
        return { statut: 'annule' };
      }
      busy.current = true;
      setEnCours(source);
      try {
        return await lireDocument(source, NATIVE, { today: todayIso(), fournisseursConnus: fournisseurs.data ?? [] });
      } catch (error) {
        // A picker or scanner that failed before any document was chosen.
        return { statut: 'erreur', message: errorMessage(error) };
      } finally {
        busy.current = false;
        setEnCours(null);
      }
    },
    [fournisseurs.data],
  );

  return { lancer, enCours };
}
