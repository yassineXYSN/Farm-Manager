import { strFromU8, unzipSync } from 'fflate';

import { colonne, ecrireClasseur, nomsFeuilles, type Feuille } from '../xlsx';

const CREE = new Date('2026-09-28T15:02:11.000Z');

function ouvrir(feuilles: Feuille[]) {
  const parts = unzipSync(ecrireClasseur(feuilles, { cree: CREE }));
  return Object.fromEntries(Object.entries(parts).map(([nom, contenu]) => [nom, strFromU8(contenu)]));
}

const feuille = (nom: string, lignes: Feuille['lignes'], extra: Partial<Feuille> = {}): Feuille => ({
  nom,
  largeurs: [],
  lignes,
  ...extra,
});

describe('colonne', () => {
  it.each([
    [0, 'A'],
    [7, 'H'],
    [25, 'Z'],
    [26, 'AA'],
    [701, 'ZZ'],
    [702, 'AAA'],
  ])('names column %i %s', (index, nom) => {
    expect(colonne(index)).toBe(nom);
  });
});

describe('nomsFeuilles', () => {
  it('keeps a plain name', () => {
    expect(nomsFeuilles(['Vigne', 'Céréales'])).toEqual(['Vigne', 'Céréales']);
  });

  it("replaces what Excel forbids in a sheet's name", () => {
    expect(nomsFeuilles(['Projet 2025/2026', 'a\\b?c*d[e]f:g', "'SGR'"])).toEqual([
      'Projet 2025-2026',
      'a-b-c-d-e-f-g',
      'SGR',
    ]);
  });

  it('cuts a long name to 31 characters and names a blank one', () => {
    const [long, vide] = nomsFeuilles(['Caisse projet céréales Abouda et Amine 2025', '  ']);
    expect(long).toBe('Caisse projet céréales Abouda e');
    expect(long).toHaveLength(31);
    expect(vide).toBe('Caisse');
  });

  it('never gives two sheets the same name, whatever the case', () => {
    const long = 'Caisse projet céréales Abouda et Amine';
    const noms = nomsFeuilles([`${long} 2025`, `${long} 2026`, 'history', 'A/B', 'A:B']);
    expect(noms[0]).toBe('Caisse projet céréales Abouda e');
    expect(noms[1]).toBe('Caisse projet céréales Abou (2)');
    expect(noms[1]).toHaveLength(31);
    expect(noms[2]).toBe('history (2)');
    expect(noms[3]).toBe('A-B');
    expect(noms[4]).toBe('A-B (2)');
  });

  it('never cuts an emoji in half', () => {
    const [nom] = nomsFeuilles([`${'x'.repeat(30)}🚜🚜`]);
    expect(nom).toBe('x'.repeat(30));
  });
});

describe('ecrireClasseur', () => {
  it('holds the parts a spreadsheet needs, the sheets in order', () => {
    const parts = ouvrir([feuille('Vigne', []), feuille('Blé & orge', [])]);
    expect(Object.keys(parts).sort()).toEqual(
      [
        '[Content_Types].xml',
        '_rels/.rels',
        'docProps/core.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/sharedStrings.xml',
        'xl/styles.xml',
        'xl/workbook.xml',
        'xl/worksheets/sheet1.xml',
        'xl/worksheets/sheet2.xml',
      ].sort(),
    );
    expect(parts['xl/workbook.xml']).toContain('<sheet name="Vigne" sheetId="1" r:id="rId1"/>');
    expect(parts['xl/workbook.xml']).toContain('<sheet name="Blé &amp; orge" sheetId="2" r:id="rId2"/>');
    expect(parts['xl/workbook.xml']).toContain('fullCalcOnLoad="1"');
    expect(parts['[Content_Types].xml']).toContain('PartName="/xl/worksheets/sheet2.xml"');
    expect(parts['docProps/core.xml']).toContain('2026-09-28T15:02:11Z');
  });

  it('writes text once in the shared strings, escaped and cleaned', () => {
    const parts = ouvrir([
      feuille('F', [
        {
          cellules: [
            { valeur: { texte: 'Mazout' } },
            { valeur: { texte: 'Mazout' } },
            { valeur: { texte: 'A & B <C> "D"' } },
            { valeur: { texte: 'bip\u0007 \uD800 🚜' } },
            { valeur: { texte: ' deux\nlignes ' } },
          ],
        },
      ]),
    ]);
    const sst = parts['xl/sharedStrings.xml'];
    expect(sst).toContain('count="5" uniqueCount="4"');
    expect(sst).toContain('<si><t>Mazout</t></si>');
    expect(sst).toContain('<si><t>A &amp; B &lt;C&gt; &quot;D&quot;</t></si>');
    expect(sst).toContain('<si><t>bip  🚜</t></si>');
    expect(sst).toContain('<si><t xml:space="preserve"> deux\nlignes </t></si>');
    const sheet = parts['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('<c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c>');
  });

  it('writes numbers, dates and formulas with their computed value', () => {
    const parts = ouvrir([
      feuille('F', [
        undefined,
        {
          cellules: [
            undefined,
            { valeur: { date: 45936 }, style: { format: 'date' } },
            { valeur: { nombre: '1200.5' }, style: { format: 'dinars' } },
            { valeur: { formule: 'F8-G8+H7', resultat: '-950' }, style: { format: 'dinars', gras: true } },
            { style: { bordures: { bas: 'thin' } } },
          ],
          hauteur: 25.9,
        },
      ]),
    ]);
    const sheet = parts['xl/worksheets/sheet1.xml'];
    expect(sheet).toMatch(/<row r="2" ht="25.9" customHeight="1"><c r="B2" s="\d+"><v>45936<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="C2" s="\d+"><v>1200.5<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="D2" s="\d+"><f>F8-G8\+H7<\/f><v>-950<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="E2" s="\d+"\/>/);
    expect(sheet).toContain('<dimension ref="A1:E2"/>');
    expect(sheet).not.toContain('<row r="1"');
  });

  it('escapes a formula, whose quotes and comparisons are XML too', () => {
    const parts = ouvrir([feuille('F', [{ cellules: [{ valeur: { formule: 'SUMIFS(G8:G9,D8:D9,"=A&B<C")', resultat: '0' } }] }])]);
    expect(parts['xl/worksheets/sheet1.xml']).toContain('<f>SUMIFS(G8:G9,D8:D9,&quot;=A&amp;B&lt;C&quot;)</f>');
  });

  it('shares one style between cells that look alike, with the formats and colours asked', () => {
    const entete = { gras: true, taille: 14, fond: 'D9D9D9', alignement: 'centre', bordures: { gauche: 'medium', haut: 'medium', bas: 'thin' } } as const;
    const parts = ouvrir([
      feuille('F', [
        { cellules: [{ valeur: { texte: 'Date' }, style: entete }, { valeur: { texte: 'Solde' }, style: { ...entete } }] },
        { cellules: [{ valeur: { nombre: '1' }, style: { format: 'dinars' } }, { valeur: { date: 1 }, style: { format: 'date' } }] },
      ]),
    ]);
    const sheet = parts['xl/worksheets/sheet1.xml'];
    const styles = [...sheet.matchAll(/ s="(\d+)"/g)].map((match) => match[1]);
    expect(styles[0]).toBe(styles[1]);
    expect(new Set(styles).size).toBe(3);
    const xml = parts['xl/styles.xml'];
    expect(xml).toContain('<numFmt numFmtId="164" formatCode="#,##0.000"/>');
    expect(xml).toContain('<numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>');
    expect(xml).toContain('<fgColor rgb="FFD9D9D9"/>');
    expect(xml).toContain('<left style="medium"><color auto="1"/></left>');
    expect(xml).toContain('<b/><sz val="14"/><name val="Times New Roman"/>');
    expect(xml).toMatch(/<cellXfs count="4">/);
    expect(xml).toContain('<alignment horizontal="center" vertical="center"/>');
  });

  it('sets column widths, the print setup and the rows repeated on each page', () => {
    const parts = ouvrir([feuille("L'an", [], { largeurs: [3, 13, 48], impression: { lignesTitres: [7, 7] } })]);
    const sheet = parts['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('<col min="2" max="2" width="13" customWidth="1"/>');
    expect(sheet).toContain('<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>');
    expect(sheet).toContain('<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
    expect(parts['xl/workbook.xml']).toContain(
      '<definedName name="_xlnm.Print_Titles" localSheetId="0">\'L\'\'an\'!$7:$7</definedName>',
    );
  });

  it('gives the same bytes for the same workbook', () => {
    const feuilles = [feuille('F', [{ cellules: [{ valeur: { texte: 'x' } }] }])];
    expect(ecrireClasseur(feuilles, { cree: CREE })).toEqual(ecrireClasseur(feuilles, { cree: CREE }));
  });
});
