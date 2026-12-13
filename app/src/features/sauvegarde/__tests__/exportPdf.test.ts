import { listApprovisionnements } from '../../../db/approvisionnement';
import { createCaisse, listCaisses } from '../../../db/caisses';
import { createTransaction } from '../../../db/transactions';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { remplirFerme } from '../../../test-utils/fermeDeTest';
import { formatDinars } from '../../../utils/currency';
import { formatQuantite } from '../../../utils/quantite';
import { donneesCaisses } from '../excelCaisses';
import { htmlAppro, htmlCaisses, htmlStock } from '../exportPdf';

const AUJOURDHUI = '2026-09-28';
const dt = (millimes: number) => formatDinars(millimes, { unit: false });

let db: TestDb;
beforeEach(async () => {
  db = await createMigratedTestDb();
});
afterEach(() => db.close());

describe('htmlCaisses', () => {
  it('makes a section per caisse, in the order of the Caisses tab, with its period', async () => {
    await remplirFerme(db);
    const ids = (await listCaisses(db)).map((c) => c.id);
    const html = htmlCaisses(await donneesCaisses(db, ids, AUJOURDHUI));

    expect(html.match(/<section>/g)).toHaveLength(3);
    expect(html.indexOf('<h1>Céréales</h1>')).toBeLessThan(html.indexOf('<h1>Vignes</h1>'));
    expect(html).toContain('Du 06/10/2025 au 20/01/2026');
    expect(html).toContain('exporté le 28/09/2026');
    expect(html).toContain('Aucune opération');
    expect(html).toContain('<meta charset="utf-8">');
  });

  it('writes each opération with the app’s amounts, blank when zero, and the running solde', async () => {
    const { cereales } = await remplirFerme(db);
    const html = htmlCaisses(await donneesCaisses(db, [cereales], AUJOURDHUI));

    expect(html).toContain(
      `<tr><td>06/10/2025</td><td>Divers</td><td>Divers</td><td class="d"></td><td class="d">${dt(950_000)}</td><td class="d">${dt(-950_000)}</td></tr>`,
    );
    // The entrée of 40 000 DT has no dépense.
    expect(html).toContain(`<td class="d">${dt(40_000_000)}</td><td class="d"></td><td class="d">${dt(3_500_000)}</td></tr>`);
  });

  it('ends the table with a Total and adds the répartition des dépenses', async () => {
    const { cereales } = await remplirFerme(db);
    const html = htmlCaisses(await donneesCaisses(db, [cereales], AUJOURDHUI));

    expect(html).toContain('<tr class="total"><td></td><td>Total</td><td></td>');
    expect(html).toContain('<h2>Répartition des dépenses</h2>');
    expect(html).toContain('<td>Mazout</td>');
    expect(html).toContain('<td>Sans rubrique</td>');
  });

  it('keeps typed text as text, with a note on its own line', async () => {
    const id = await createCaisse(db, { nom: 'A & <B>' });
    await createTransaction(db, id, { date: '2026-09-01', designation: '<script>alert("x")</script>', depenseMillimes: 1_000, note: 'deuxième ligne' });
    const html = htmlCaisses(await donneesCaisses(db, [id], AUJOURDHUI));

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;<br>deuxième ligne');
    expect(html).toContain('<h1>A &amp; &lt;B&gt;</h1>');
    expect(html).toContain('<title>A &amp; &lt;B&gt;</title>');
  });

  it('adds the analysis under the global caisse', async () => {
    const id = await createCaisse(db, { nom: 'Alimentation caisse', globale: true });
    const html = htmlCaisses(await donneesCaisses(db, [id], AUJOURDHUI));

    expect(html).toContain('<h2>Bilan</h2>');
    expect(html).toContain('Reste (alimentation − dépenses)');
  });
});

describe('htmlStock', () => {
  it('lists what is left per product and site, then every movement', () => {
    const html = htmlStock(
      {
        stock: [
          { produit: 'Mazout', unite: 'l', site: 'Mehrine', milli: 1_250_500 },
          { produit: 'Engrais', unite: 'kg' },
        ],
        mouvements: [{ date: '2026-09-01', site: 'Mehrine', produit: 'Mazout', unite: 'l', sens: 'entree', milli: 1_250_500, note: null }],
      },
      AUJOURDHUI,
    );

    expect(html).toContain(`<td>Mazout</td><td>Mehrine</td><td class="d">${formatQuantite(1_250_500)}</td><td>l</td>`);
    expect(html).toContain('<td>Engrais</td><td></td><td class="d"></td><td>kg</td>');
    expect(html).toContain(`<td>01/09/2026</td><td>Mehrine</td><td>Mazout</td><td>Entrée</td><td class="d">${formatQuantite(1_250_500, 'l')}</td>`);
  });
});

describe('htmlAppro', () => {
  it('has the two sides of the achats, each with its total', async () => {
    await remplirFerme(db);
    const interne = await listApprovisionnements(db, 'interne');
    const externe = await listApprovisionnements(db, 'externe');
    const html = htmlAppro(interne, externe, AUJOURDHUI);

    expect(html.indexOf('<h2>De notre société</h2>')).toBeLessThan(html.indexOf('<h2>Hors société</h2>'));
    for (const achats of [interne, externe]) {
      const somme = achats.reduce((total, a) => total + a.valeurMillimes, 0);
      expect(html).toContain(`<tr class="total"><td></td><td>Total</td><td class="d">${dt(somme)}</td>`);
    }
  });
});
