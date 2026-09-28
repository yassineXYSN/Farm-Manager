import { emptyApproForm } from '../../approvisionnement/approForm';
import { appliquerScan, champsNonLus, etatChamp, valeursDuScan } from '../applyScan';
import type { ScanResultat } from '../lecture';

const baseline = emptyApproForm('externe', '2026-09-28');

const scan = (champs: ScanResultat['champs'], documentUri = 'file:///cache/p1.jpg'): ScanResultat => ({
  documentUri,
  apercus: [documentUri],
  texte: 'TEXTE LU',
  champs,
});

const complet = scan({
  date: { valeur: '2026-09-12', ligne: 'Le 12/09/2026' },
  montantMillimes: { valeur: 2_702_750, ligne: 'Net à payer 2 702,750' },
  numBonLivraison: { valeur: '4471', ligne: 'BL 4471' },
  fournisseur: { valeur: 'STE AGRI-SUD SARL', ligne: 'STE AGRI-SUD SARL' },
});

it('turns what was read into what the form fields hold', () => {
  expect(valeursDuScan(complet.champs)).toEqual({
    date: '2026-09-12',
    valeur: '2702,75',
    numBonLivraison: '4471',
    fournisseurNom: 'STE AGRI-SUD SARL',
  });
});

it('fills an untouched form, attaches the document and keeps the raw text', () => {
  const { form, lus } = appliquerScan(baseline, baseline, {}, complet);

  expect(form).toEqual({
    ...baseline,
    date: '2026-09-12',
    valeur: '2702,75',
    numBonLivraison: '4471',
    fournisseurNom: 'STE AGRI-SUD SARL',
    photoUri: 'file:///cache/p1.jpg',
    ocrRawText: 'TEXTE LU',
  });
  expect(lus).toEqual(valeursDuScan(complet.champs));
});

it('never replaces what he typed', () => {
  const typed = { ...baseline, produit: 'Engrais', valeur: '2500', date: '2026-09-11' };

  const { form } = appliquerScan(typed, baseline, {}, complet);

  expect(form).toMatchObject({ produit: 'Engrais', valeur: '2500', date: '2026-09-11', numBonLivraison: '4471' });
});

it("replaces a previous scan's guesses he left alone, and forgets the ones the new scan did not read", () => {
  const first = appliquerScan(baseline, baseline, {}, complet);
  const edited = { ...first.form, fournisseurNom: 'Agri-Sud' };
  const second = scan({ montantMillimes: { valeur: 2_701_750, ligne: 'Total TTC 2 701,750' } }, 'file:///cache/p2.jpg');

  const { form } = appliquerScan(edited, baseline, first.lus, second);

  expect(form).toMatchObject({
    valeur: '2701,75',
    // Not read this time: back to what the form started with.
    date: baseline.date,
    numBonLivraison: '',
    // Edited by him: kept.
    fournisseurNom: 'Agri-Sud',
    photoUri: 'file:///cache/p2.jpg',
  });
});

it('keeps the raw text even when no field was recognised in it, and none when no text was read', () => {
  expect(appliquerScan(baseline, baseline, {}, scan({})).form.ocrRawText).toBe('TEXTE LU');
  expect(appliquerScan(baseline, baseline, {}, { ...scan({}), texte: '' }).form.ocrRawText).toBeNull();
});

describe('etatChamp', () => {
  const lus = valeursDuScan(complet.champs);

  it('says a field still holds what was read', () => {
    expect(etatChamp({ ...baseline, valeur: '2702,75' }, lus, 'valeur')).toEqual({ lu: true });
  });

  it('offers what was read when the field holds something else', () => {
    expect(etatChamp({ ...baseline, valeur: '2500' }, lus, 'valeur')).toEqual({ lu: false, suggestion: '2702,75' });
  });

  it('says nothing for a field the scan did not read', () => {
    expect(etatChamp(baseline, {}, 'valeur')).toBeNull();
  });
});

it('lists what could not be read, in his words', () => {
  expect(champsNonLus({ valeur: '12' })).toEqual(['la date', 'le n° de bon de livraison', 'le fournisseur']);
  expect(champsNonLus(valeursDuScan(complet.champs))).toEqual([]);
});
