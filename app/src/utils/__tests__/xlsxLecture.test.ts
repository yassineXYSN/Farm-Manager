import { strToU8, zipSync } from 'fflate';

import { DomainError } from '../../db/errors';
import { nombreEnMillimes } from '../currency';
import { dateDeSerieExcel, dateDeTexte, serieExcel } from '../dates';
import { decoderXml, lireClasseur, reference } from '../xlsxLecture';

/** A minimal workbook, as other programs than Excel write them. */
function classeur(feuille: string, { chaines = '', pr = '' }: { chaines?: string; pr?: string } = {}) {
  return zipSync({
    'xl/workbook.xml': strToU8(
      `<workbook xmlns:r="r">${pr}<sheets><sheet name="Caisse &amp; co" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="/xl/worksheets/a.xml"/></Relationships>'),
    'xl/sharedStrings.xml': strToU8(`<sst>${chaines}</sst>`),
    'xl/worksheets/a.xml': strToU8(`<worksheet><sheetData>${feuille}</sheetData></worksheet>`),
  });
}

describe('lireClasseur', () => {
  it('reads shared, rich, inline and formula strings, numbers and booleans', () => {
    const { feuilles } = lireClasseur(
      classeur(
        '<row r="2"><c r="B2" t="s"><v>0</v></c><c r="C2" t="s"><v>1</v></c><c r="D2" t="inlineStr"><is><t>à côté</t></is></c></row>' +
          '<row r="5"><c r="B5"><v>1200.5</v></c><c r="C5" t="str"><f>A1</f><v>calculé</v></c><c r="D5" t="b"><v>1</v></c>' +
          '<c r="E5" t="e"><v>#REF!</v></c><c r="F5" s="3"/></row>',
        { chaines: '<si><t>Désignation</t></si><si><r><t>main-d</t></r><r><t xml:space="preserve">&apos;œuvre </t></r><rPh><t>x</t></rPh></si>' },
      ),
    );
    expect(feuilles).toHaveLength(1);
    expect(feuilles[0].nom).toBe('Caisse & co');
    expect([...feuilles[0].lignes.entries()].map(([ligne, cellules]) => [ligne, [...cellules.entries()]])).toEqual([
      [2, [[2, 'Désignation'], [3, "main-d'œuvre "], [4, 'à côté']]],
      [5, [[2, 1200.5], [3, 'calculé'], [4, true]]],
    ]);
  });

  it('numbers rows and cells without a reference in order', () => {
    const { feuilles } = lireClasseur(classeur('<row><c><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>'));
    expect([...feuilles[0].lignes.entries()].map(([ligne, cellules]) => [ligne, [...cellules.entries()]])).toEqual([
      [1, [[1, 1], [2, 2]]],
      [2, [[1, 3]]],
    ]);
  });

  it('knows a workbook dated from 1904', () => {
    expect(lireClasseur(classeur('', { pr: '<workbookPr date1904="1"/>' })).date1904).toBe(true);
    expect(lireClasseur(classeur('')).date1904).toBe(false);
  });

  it('says in French what is wrong with a file that is not an .xlsx', () => {
    expect(() => lireClasseur(strToU8('{"format":"gestion-ferme-sauvegarde"}'))).toThrow(DomainError);
    expect(() => lireClasseur(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))).toThrow(/ancien \(\.xls\)/);
    expect(() => lireClasseur(zipSync({ 'a.txt': strToU8('x') }))).toThrow("n'est pas un classeur Excel");
  });
});

it('reads cell references and XML text', () => {
  expect(reference('B8')).toEqual({ colonne: 2, ligne: 8 });
  expect(reference('AA10')).toEqual({ colonne: 27, ligne: 10 });
  expect(reference('8B')).toBeNull();
  expect(decoderXml('a &amp; b &#233;&#x0153; _x000D_')).toBe('a & b éœ \r');
});

describe('spreadsheet dates and amounts', () => {
  it('turns a date number back into the day, both ways round', () => {
    expect(dateDeSerieExcel(45936)).toBe('2025-10-06');
    expect(dateDeSerieExcel(45936.75)).toBe('2025-10-06');
    expect(dateDeSerieExcel(serieExcel('2026-02-28'))).toBe('2026-02-28');
    expect(dateDeSerieExcel(44474, true)).toBe('2025-10-06');
    expect(dateDeSerieExcel(0)).toBeNull();
  });

  it('reads a date typed as text', () => {
    expect(dateDeTexte('06/10/2025')).toBe('2025-10-06');
    expect(dateDeTexte('6-10-25')).toBe('2025-10-06');
    expect(dateDeTexte('2025-10-06')).toBe('2025-10-06');
    expect(dateDeTexte('31/02/2026')).toBeNull();
    expect(dateDeTexte('hier')).toBeNull();
  });

  it('turns a cell number into millimes', () => {
    expect(nombreEnMillimes(250000.5)).toBe(250_000_500);
    expect(nombreEnMillimes(12.345000000000001)).toBe(12_345);
    expect(nombreEnMillimes(-0.0001)).toBe(0);
    expect(nombreEnMillimes(Number.NaN)).toBeNull();
  });
});
