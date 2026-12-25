import { bloc, bonBenAmor, factureAgriSud, factureDeTravers, ligne, page, ticketAgil } from '../__fixtures__/tunisie';
import { documentFromMlKit, documentFromText } from '../document';
import { extractFields } from '../extractFields';
import type { MlKitPage } from '../types';

const today = '2026-09-28';
const fromPages = (...pages: MlKitPage[]) => extractFields(documentFromMlKit(pages), { today });
const fromText = (text: string, fournisseursConnus?: string[]) =>
  extractFields(documentFromText(text), { today, fournisseursConnus });
const values = (champs: ReturnType<typeof extractFields>) => ({
  date: champs.date?.valeur,
  montant: champs.montantMillimes?.valeur,
  bl: champs.numBonLivraison?.valeur,
  fournisseur: champs.fournisseur?.valeur,
});

describe('a Tunisian facture (HT, TVA, timbre, TTC, net à payer in two columns)', () => {
  it('reads the net à payer, the dated line, the BL it cites and the letterhead', () => {
    expect(values(fromPages(factureAgriSud))).toEqual({
      date: '2026-09-12',
      montant: 2_702_750,
      bl: '4471',
      fournisseur: 'STE AGRI-SUD SARL',
    });
  });

  it('says where each value was read', () => {
    const champs = fromPages(factureAgriSud);
    expect(champs.montantMillimes?.ligne).toBe('Net à payer 2 702,750');
    expect(champs.date?.ligne).toBe('Sfax, le 12/09/2026');
    expect(champs.numBonLivraison?.ligne).toBe('Réf BL : 4471 du 10/09/2026');
  });

  it('reads the same from its stored plain text, where the label and value columns follow each other', () => {
    const text = documentFromMlKit([factureAgriSud]).text;
    expect(text).toContain('Net à payer\n2 525,000');
    expect(values(fromText(text))).toEqual({
      date: '2026-09-12',
      montant: 2_702_750,
      bl: '4471',
      fournisseur: 'STE AGRI-SUD SARL',
    });
  });
});

describe('a fuel receipt', () => {
  it('takes the total, not the cash handed over, the quantity or the price per litre', () => {
    expect(values(fromPages(ticketAgil))).toEqual({
      date: '2026-09-20',
      montant: 110_250,
      bl: undefined,
      fournisseur: 'STATION AGIL EL MENZAH',
    });
  });

  it('names a supplier already in the app, spelled as he typed it', () => {
    const champs = extractFields(documentFromMlKit([ticketAgil]), { today, fournisseursConnus: ['Karim', 'Station Agil'] });
    expect(champs.fournisseur).toEqual({ valeur: 'Station Agil', ligne: 'STATION AGIL EL MENZAH' });
  });
});

describe('a bon de livraison from a carnet', () => {
  it('reads its own number, printed next to the title', () => {
    expect(values(fromPages(bonBenAmor))).toEqual({
      date: '2026-09-15',
      montant: 181_000,
      bl: '004471',
      fournisseur: 'ETS BEN AMOR',
    });
  });
});

it('matches a value to its label on a photo taken at an angle', () => {
  expect(fromPages(factureDeTravers).montantMillimes?.valeur).toBe(1_480_500);
});

describe('montant', () => {
  it.each([
    ['Net à payer : 1 250,500 DT', 1_250_500],
    ['TOTAL 1250', 1_250_000],
    ['Total brut 1 250,000\nRemise 5% 70,000\nNet à payer 1 180,000', 1_180_000],
    ['Total HT 1 000,000\nTVA 19% 190,000\nTimbre 1,000\nTotal TTC 1 191,000', 1_191_000],
    ['NET A PAYER\n1 250,000 DT', 1_250_000],
    ['Total 1.25O,OOO', 1_250_000],
    ['Total (Including Tax) $161.89\nInvoice Balance $0.00\nSubtotal $154.99', 161_890],
    ['Total INR 1,676,976.00 INR 1,844,673.60', 1_844_673_600],
    ['Total to pay € 425,42', 425_420],
  ])('reads %j', (text, millimes) => {
    expect(fromText(text).montantMillimes?.valeur).toBe(millimes);
  });

  it('falls back on the largest amount written as money, never a phone, a RIB or a code', () => {
    const text = [
      'STE HORTI PLUS',
      'Tél : 71 234 567 / 98 765 432',
      'RIB : 08 123 0001234567890 12',
      'MF : 1234567/A/M/000',
      'Code client : 004512',
      'Plants tomate 45,500',
      'Engrais 12,000',
    ].join('\n');
    expect(fromText(text).montantMillimes).toEqual({ valeur: 45_500, ligne: 'Plants tomate 45,500' });
  });

  it('does not take OCR noise such as "1 $" for money', () => {
    expect(fromText('DESCRIPTION PRICE QTY. TOTAL\nm m 1 $\nor do 1 $').montantMillimes).toBeUndefined();
    expect(fromText('Achat divers\n$45\nMerci').montantMillimes?.valeur).toBe(45_000);
  });

  it('proposes nothing when no amount is written', () => {
    expect(fromText('STE HORTI PLUS\nMerci').montantMillimes).toBeUndefined();
  });
});

describe('date', () => {
  it.each([
    ["Date d'échéance : 30/09/2026\nFacture du 12/09/2026", '2026-09-12'],
    ['Échéance : 30/09/2026\nAriana 12/09/2026', '2026-09-12'],
    ['Date de livraison : 15/09/2026', '2026-09-15'],
    ['Date de livraison : 10/09/2026\nDate : 12/09/2026', '2026-09-12'],
    ['DATE\n12/09/2026', '2026-09-12'],
    ['Le 12 septembre 2026', '2026-09-12'],
  ])('reads %j', (text, iso) => {
    expect(fromText(text).date?.valeur).toBe(iso);
  });

  it('never takes a due date printed in its own column', () => {
    const doc = page(
      bloc(ligne('Échéance', 300, 100), ligne('Date', 340, 100)),
      bloc(ligne('30/09/2026', 302, 600), ligne('12/09/2026', 342, 600)),
    );
    expect(fromPages(doc).date?.valeur).toBe('2026-09-12');
  });

  it('ignores a date too far from today to be this purchase (a misread year)', () => {
    expect(fromText('Date : 12/09/2016').date).toBeUndefined();
    expect(fromText('Date : 12/09/2027').date).toBeUndefined();
    expect(fromText('Date : 29/09/2026').date?.valeur).toBe('2026-09-29');
  });
});

describe('n° bon de livraison', () => {
  it.each([
    ['BL N° : 2026/0158', '2026/0158'],
    ['B.L 4471', '4471'],
    ['Réf. BL4471', '4471'],
    ['Vos BL n° 12, 13', '12'],
    ['Bon de livraison N°: A-5521', 'A-5521'],
    ['BON DE LIVRAISON\nN° 004471', '004471'],
    ['BORDEREAU DE LIVRAISON\nDate : 15/09/2026\nN° 7788', '7788'],
  ])('reads %j', (text, numero) => {
    expect(fromText(text).numBonLivraison?.valeur).toBe(numero);
  });

  it.each([
    ['FACTURE N° 2026/0042'],
    ['BL du 10/09/2026'],
    ['Blé dur 20 qx'],
    ['BON DE LIVRAISON\nTél N° 71 234 567'],
    ['FACTURE N° 2026/0042\nLivrée selon votre bon de livraison'],
  ])('reads nothing in %j (an invoice number is not a BL number)', (text) => {
    expect(fromText(text).numBonLivraison).toBeUndefined();
  });
});

describe('fournisseur', () => {
  it('never takes the client, however big it is printed', () => {
    const doc = page(
      bloc(ligne('Client : M. Ben Salah', 100, 100, 50), ligne('Ferme Ben Salah', 160, 100, 40)),
      bloc(ligne('Agri Plus', 110, 1200, 30)),
      bloc(ligne('Total 45,500', 2400, 1200)),
    );
    expect(fromPages(doc).fournisseur?.valeur).toBe('Agri Plus');
  });

  it('takes what a supplier label names, and cuts a merged second column after the legal form', () => {
    expect(fromText('Fournisseur : Coopérative El Amal').fournisseur?.valeur).toBe('Coopérative El Amal');
    expect(fromText('Seller: Client:\nTechVision Distributors Pvt Ltd Raj Electronics Pvt Ltd').fournisseur?.valeur).toBe(
      'TechVision Distributors Pvt Ltd',
    );
  });

  it('recognises a known supplier by its distinctive words', () => {
    expect(fromText('COOPERATIVE EL AMAL - MAHDIA', ['Coopérative El Amal']).fournisseur?.valeur).toBe('Coopérative El Amal');
    expect(fromText('AGIL ENERGY\nTicket', ['Station Agil']).fournisseur?.valeur).toBe('Station Agil');
    expect(fromText('Route du Sud\nFACTURE', ['Agri-Sud']).fournisseur).toBeUndefined();
  });

  it('skips addresses, phones and tax ids at the top', () => {
    expect(fromText('Tél : 71 234 567\nRue de Marseille 1000 Tunis\nMF : 1234567/A\nHORTI PLUS').fournisseur?.valeur).toBe(
      'HORTI PLUS',
    );
  });
});

describe('documentFromText', () => {
  it('makes a line per line, a new page after a blank line', () => {
    const doc = documentFromText('A\nB\n\nC\n');
    expect(doc.lines).toEqual([
      { text: 'A', block: 0, page: 0 },
      { text: 'B', block: 1, page: 0 },
      { text: 'C', block: 2, page: 1 },
    ]);
  });
});
