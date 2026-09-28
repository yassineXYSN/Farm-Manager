import { bloc, factureAgriSud, ligne, page } from '../../../utils/ocr/__fixtures__/tunisie';
import type { MlKitPage } from '../../../utils/ocr/types';
import { lireDocument, MAX_PAGES_LUES, PDF_MAX_OCTETS, type ScanDeps } from '../lecture';

const today = '2026-09-28';
const vide: MlKitPage = { text: '', blocks: [] };

function deps(overrides: Partial<ScanDeps> = {}): ScanDeps {
  return {
    scanner: jest.fn(async () => ({ statut: 'ok' as const, pages: ['file:///cache/p1.jpg'], pdfUri: null })),
    galerie: jest.fn(async () => 'file:///cache/photo.jpg'),
    choisirPdf: jest.fn(async () => ({ uri: 'file:///cache/facture.pdf', taille: 200_000 })),
    pagesDuPdf: jest.fn(async () => ['file:///cache/pdf-1.png', 'file:///cache/pdf-2.png']),
    lireTexte: jest.fn(async () => factureAgriSud),
    ...overrides,
  };
}

const options = { today, fournisseursConnus: [] };

it('scans a page, reads it and proposes the fields, the page being the document', async () => {
  const d = deps();
  const result = await lireDocument('scanner', d, options);

  expect(d.lireTexte).toHaveBeenCalledWith('file:///cache/p1.jpg');
  expect(result).toEqual({
    statut: 'lu',
    scan: {
      documentUri: 'file:///cache/p1.jpg',
      apercus: ['file:///cache/p1.jpg'],
      texte: factureAgriSud.text,
      champs: expect.objectContaining({
        montantMillimes: expect.objectContaining({ valeur: 2_702_750 }),
        date: expect.objectContaining({ valeur: '2026-09-12' }),
      }),
    },
  });
});

it('keeps a multi-page scan as one PDF document, reads every page, and joins their text', async () => {
  const pageDeux = page(bloc(ligne('Page 2 : conditions de vente', 100)));
  const d = deps({
    scanner: jest.fn(async () => ({
      statut: 'ok' as const,
      pages: ['file:///cache/p1.jpg', 'file:///cache/p2.jpg'],
      pdfUri: 'file:///cache/scan.pdf',
    })),
    lireTexte: jest.fn(async (uri: string) => (uri.endsWith('p1.jpg') ? factureAgriSud : pageDeux)),
  });

  const result = await lireDocument('scanner', d, options);

  expect(result).toMatchObject({
    statut: 'lu',
    scan: {
      documentUri: 'file:///cache/scan.pdf',
      apercus: ['file:///cache/p1.jpg', 'file:///cache/p2.jpg'],
      texte: `${factureAgriSud.text}\n\nPage 2 : conditions de vente`,
    },
  });
});

it('reads at most 3 pages', async () => {
  const pages = ['1', '2', '3', '4', '5'].map((n) => `file:///cache/p${n}.jpg`);
  const d = deps({ scanner: jest.fn(async () => ({ statut: 'ok' as const, pages, pdfUri: 'file:///cache/scan.pdf' })) });

  await lireDocument('scanner', d, options);

  expect(MAX_PAGES_LUES).toBe(3);
  expect(d.lireTexte).toHaveBeenCalledTimes(3);
});

it('does nothing when the scan or the picker is cancelled', async () => {
  const cancelled = deps({
    scanner: jest.fn(async () => ({ statut: 'annule' as const })),
    galerie: jest.fn(async () => null),
    choisirPdf: jest.fn(async () => null),
  });
  for (const source of ['scanner', 'galerie', 'pdf'] as const) {
    expect(await lireDocument(source, cancelled, options)).toEqual({ statut: 'annule' });
  }
  expect(cancelled.lireTexte).not.toHaveBeenCalled();
});

it('says so in French when the scanner cannot start, pointing to the gallery', async () => {
  const d = deps({ scanner: jest.fn(async () => ({ statut: 'indisponible' as const, message: 'Play services absent' })) });

  expect(await lireDocument('scanner', d, options)).toEqual({
    statut: 'erreur',
    message:
      "Le scanner de documents n'a pas pu s'ouvrir (Play services absent). Prenez la facture en photo et choisissez-la avec « Depuis la galerie ».",
  });
});

it('reads a photo from the gallery as it is', async () => {
  const d = deps();
  const result = await lireDocument('galerie', d, options);

  expect(d.lireTexte).toHaveBeenCalledWith('file:///cache/photo.jpg');
  expect(result).toMatchObject({ statut: 'lu', scan: { documentUri: 'file:///cache/photo.jpg', apercus: ['file:///cache/photo.jpg'] } });
});

it('reads a PDF through images of its first pages, the PDF being the document', async () => {
  const d = deps();
  const result = await lireDocument('pdf', d, options);

  expect(d.pagesDuPdf).toHaveBeenCalledWith('file:///cache/facture.pdf', MAX_PAGES_LUES);
  expect(d.lireTexte).toHaveBeenCalledTimes(2);
  expect(result).toMatchObject({
    statut: 'lu',
    scan: { documentUri: 'file:///cache/facture.pdf', apercus: ['file:///cache/pdf-1.png', 'file:///cache/pdf-2.png'] },
  });
});

it('refuses a PDF over 15 Mo before reading it', async () => {
  const d = deps({ choisirPdf: jest.fn(async () => ({ uri: 'file:///cache/gros.pdf', taille: PDF_MAX_OCTETS + 1 })) });

  expect(await lireDocument('pdf', d, options)).toEqual({
    statut: 'erreur',
    message: 'Ce PDF est trop lourd (plus de 15 Mo). Choisissez un fichier plus petit ou photographiez la facture.',
  });
  expect(d.pagesDuPdf).not.toHaveBeenCalled();
});

it('keeps the document attached when no text is read, and says what to do', async () => {
  const d = deps({ lireTexte: jest.fn(async () => vide) });

  expect(await lireDocument('scanner', d, options)).toEqual({
    statut: 'lu',
    scan: { documentUri: 'file:///cache/p1.jpg', apercus: ['file:///cache/p1.jpg'], texte: '', champs: {} },
    probleme:
      "Aucun texte n'a été lu sur ce document. Reprenez-le de plus près, bien à plat et éclairé, ou remplissez les champs vous-même.",
  });
});

it('keeps the document attached when reading fails', async () => {
  const d = deps({
    lireTexte: jest.fn(async () => {
      throw new Error('ML Kit en panne');
    }),
  });

  expect(await lireDocument('galerie', d, options)).toEqual({
    statut: 'lu',
    scan: { documentUri: 'file:///cache/photo.jpg', apercus: ['file:///cache/photo.jpg'], texte: '', champs: {} },
    probleme: 'La lecture de la facture a échoué (ML Kit en panne). Remplissez les champs vous-même.',
  });
});

it('keeps a PDF attached even when its pages cannot be rendered', async () => {
  const d = deps({
    pagesDuPdf: jest.fn(async () => {
      throw new Error('PDF protégé');
    }),
  });

  expect(await lireDocument('pdf', d, options)).toEqual({
    statut: 'lu',
    scan: { documentUri: 'file:///cache/facture.pdf', apercus: [], texte: '', champs: {} },
    probleme: 'La lecture de la facture a échoué (PDF protégé). Remplissez les champs vous-même.',
  });
});

it('gives the known suppliers to the extraction', async () => {
  const d = deps({ lireTexte: jest.fn(async () => page(bloc(ligne('AGIL ENERGY', 100, 100, 40)), bloc(ligne('TOTAL 110,250', 900)))) });

  const result = await lireDocument('scanner', d, { today, fournisseursConnus: ['Station Agil'] });

  expect(result).toMatchObject({ scan: { champs: { fournisseur: { valeur: 'Station Agil' } } } });
});
