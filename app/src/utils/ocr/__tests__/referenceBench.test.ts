import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

import { documentFromMlKit, documentFromText } from '../document';
import { extractFields } from '../extractFields';
import type { MlKitPage } from '../types';

// Regression bench on the invoices the son added to reference/factures/
// (2026-09-28). Not Tunisian: they test the generic rules. The Tunisian
// rules are in extractFields.test.ts.

const repo = join(__dirname, '../../../../..');

/** RFC 4180 CSV (quoted fields with commas, newlines and doubled quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

describe('Kaggle batch of 100 invoices (ground truth + their OCR text, re-read as plain text)', () => {
  const csv = readFileSync(join(repo, 'reference/factures/archive/Batch 1/batch_1.csv'), 'utf8');
  const invoices = parseCsv(csv)
    .slice(1)
    .filter((row) => row.length >= 3)
    .map(([fichier, json, ocr]) => {
      const truth = JSON.parse(json);
      const [day, month, year] = truth.date_of_issue.split('/');
      return {
        fichier,
        ocr,
        date: `${year}-${month}-${day}`,
        montant: Math.round(Number(truth.summary.total_gross_worth.replace(/[^0-9.]/g, '')) * 1000),
        fournisseur: truth.seller.name,
      };
    });

  it('has the 100 invoices', () => {
    expect(invoices).toHaveLength(100);
  });

  it('reads every date of issue, gross total and seller', () => {
    const wrong = invoices.flatMap(({ fichier, ocr, ...truth }) => {
      const champs = extractFields(documentFromText(ocr), { today: '2024-12-31' });
      const read = { date: champs.date?.valeur, montant: champs.montantMillimes?.valeur, fournisseur: champs.fournisseur?.valeur };
      return JSON.stringify(read) === JSON.stringify(truth) ? [] : [{ fichier, read, truth }];
    });
    expect(wrong).toEqual([]);
  });
});

// The 10 images and 2 of the PDFs, through Tesseract (scripts/ocr_bench/),
// with boxes like ML Kit's. `undefined` = not asserted, because the OCR lost
// or garbled the true value; `null` = nothing may be proposed.
type Attendu = { today: string; date?: string | null; montant?: number | null; fournisseur?: string | null };

const ATTENDUS: Record<string, Attendu> = {
  // "Bering Catering" (the buyer, with no "client" label) is taken as the supplier, whose name Tesseract garbled.
  'images-jpeg': { today: '2017-03-10', date: '2017-03-02', montant: 425_420 },
  // "Total" read "Totak": the largest dollar amount is the total all the same.
  'images-1-jpeg': { today: '2024-01-10', date: null, montant: 450_000 },
  'images-2-jpeg': { today: '2021-07-10', date: null, montant: null },
  // Its invoice date's year is misread (2004) and so is its due date's label ("Doe Oste"): no date asserted.
  'images-3-jpeg': { today: '2024-01-20', montant: 48_825_000 },
  'images-4-jpeg': { today: '2021-07-01', date: '2021-06-26', montant: 161_890, fournisseur: null },
  // A US invoice (03/01/2021 = 1 March): read day first, as in Tunisia.
  'images-1-png': { today: '2021-03-10', date: '2021-01-03', montant: 7_331_250 },
  'images-2-png': { today: '2022-02-10', date: '2022-02-02', montant: 999_000 },
  // Only the date under the title and the footer survive (the table's total is in white on blue).
  'images-3-png': { today: '2024-05-20', date: '2024-05-16', montant: null },
  // Its only date is the due date, under "INVOICE DUE DATE"; its total, $0000.00, is misread as a line amount.
  'images-4-png': { today: '2021-01-05', date: null, fournisseur: 'Your Company Name' },
  'images-5-png': { today: '2024-01-10', date: null, montant: null, fournisseur: null },
  // "Ltd" read "Lid" by Tesseract.
  'invoice-51109301-pdf': {
    today: '2023-07-10',
    date: '2023-07-03',
    montant: 1_844_673_600,
    fournisseur: 'TechVision Distributors Pvt Lid',
  },
  'invoice-51109358-pdf': {
    today: '2024-01-10',
    date: '2024-01-01',
    montant: 2_565_604_800,
    fournisseur: 'TechVision Distributors Pvt Lid',
  },
};

describe.each(Object.entries(ATTENDUS))('%s (Tesseract lines with boxes)', (nom, attendu) => {
  const { pages } = JSON.parse(readFileSync(join(__dirname, '../__fixtures__/references', `${nom}.json`), 'utf8')) as {
    pages: MlKitPage[];
  };
  const champs = extractFields(documentFromMlKit(pages), { today: attendu.today });

  it.each([
    ['date', attendu.date, champs.date?.valeur],
    ['montant', attendu.montant, champs.montantMillimes?.valeur],
    ['fournisseur', attendu.fournisseur, champs.fournisseur?.valeur],
  ] as const)('%s', (_field, expected, actual) => {
    if (expected !== undefined) {
      expect(actual ?? null).toBe(expected);
    }
  });

  it('proposes no n° de bon de livraison (none is printed)', () => {
    expect(champs.numBonLivraison).toBeUndefined();
  });
});

// Typical Tunisian documents (facture TTC with timbre, fuel ticket, carnet
// bon de livraison with handwritten values, facture with a remise), each
// clean, photographed (turned, keystoned, soft, falling light, JPEG 35) and
// dim, then Tesseract: scripts/ocr_bench/synth_tunisie.py.
describe('synthetic Tunisian documents, clean / photographed / dim', () => {
  const dir = join(__dirname, '../__fixtures__/synthetiques');
  const attendus = JSON.parse(readFileSync(join(dir, 'attendus.json'), 'utf8')) as Record<
    string,
    { date: string; montant: number; bl: string | null; fournisseur: string }
  >;

  it.each(Object.entries(attendus))('%s', (nom, attendu) => {
    const { pages } = JSON.parse(readFileSync(join(dir, `${nom}.json`), 'utf8')) as { pages: MlKitPage[] };
    const champs = extractFields(documentFromMlKit(pages), { today: '2026-09-28' });
    expect({
      date: champs.date?.valeur,
      montant: champs.montantMillimes?.valeur,
      bl: champs.numBonLivraison?.valeur ?? null,
      fournisseur: champs.fournisseur?.valeur,
    }).toEqual(attendu);
  });
});

// Real Tunisian invoices read by ML Kit on the phone ("Partager le texte"),
// re-read from their plain text: __fixtures__/telephone/LISEZMOI.md.
describe('invoices scanned on the phone (ML Kit text)', () => {
  const dir = join(__dirname, '../__fixtures__/telephone');
  const attendus = JSON.parse(readFileSync(join(dir, 'attendus.json'), 'utf8')) as Record<
    string,
    { today: string; date: string | null; montant: number | null; bl: string | null; fournisseur: string | null }
  >;
  const cas = Object.entries(attendus);

  it('has a text file for every expected result', () => {
    for (const [nom] of cas) {
      expect(existsSync(join(dir, `${nom}.txt`))).toBe(true);
    }
  });

  if (cas.length > 0) {
    it.each(cas)('%s', (nom, { today, ...attendu }) => {
      const champs = extractFields(documentFromText(readFileSync(join(dir, `${nom}.txt`), 'utf8')), { today });
      expect({
        date: champs.date?.valeur ?? null,
        montant: champs.montantMillimes?.valeur ?? null,
        bl: champs.numBonLivraison?.valeur ?? null,
        fournisseur: champs.fournisseur?.valeur ?? null,
      }).toEqual(attendu);
    });
  }
});
