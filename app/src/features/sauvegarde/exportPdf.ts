import type { BilanGlobal } from '../../db/bilanGlobal';
import type { ApprovisionnementLigne } from '../../db/approvisionnement';
import { formatDinars } from '../../utils/currency';
import { formatDateFr } from '../../utils/dates';
import { formatQuantite } from '../../utils/quantite';
import type { DonneesCaisse } from './excelCaisses';
import type { DonneesStock } from './excelListes';

// The same figures as the Excel export, laid out as an A4 page anyone can open
// (a PDF opens on every phone, a workbook needs a spreadsheet app). Pure: HTML
// text in, nothing read from the phone; pdf.ts turns it into the file. Every
// value goes through echapper — a désignation typed as "<b>" stays text.

const STYLE = `
  @page { margin: 14mm; }
  body { font: 11px/1.35 Arial, Helvetica, sans-serif; color: #1c1c1c; }
  h1 { font-size: 19px; margin: 0 0 2px; }
  h2 { font-size: 13px; margin: 18px 0 5px; }
  p { margin: 0 0 8px; color: #555; }
  section + section { page-break-before: always; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 6px; }
  tr { page-break-inside: avoid; }
  th, td { border: 1px solid #aaa; padding: 3px 5px; vertical-align: top; text-align: left; }
  th { background: #e4e4e4; }
  .d { text-align: right; white-space: nowrap; }
  .total td { font-weight: bold; background: #f1f1f1; }
`;

const echapper = (texte: string) => texte.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Text as an HTML cell: escaped, with its line breaks kept. */
const texteHtml = (texte: string) => echapper(texte).replace(/\n/g, '<br>');

const page = (titre: string, corps: string) =>
  `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${echapper(titre)}</title><style>${STYLE}</style></head><body>${corps}</body></html>`;

const section = (titre: string, sous: string, corps: string) =>
  `<section><h1>${echapper(titre)}</h1><p>${echapper(sous)}</p>${corps}</section>`;

const sousTitre = (aujourdhui: string, debut?: string) => `${debut ? `${debut} · ` : ''}exporté le ${formatDateFr(aujourdhui)}`;

interface Colonne {
  titre: string;
  /** Amounts and quantities: right-aligned, never wrapped. */
  droite?: boolean;
}

/** A table; `total` is a last, bold row. */
function tableau(colonnes: Colonne[], lignes: string[][], total?: string[]): string {
  const cellules = (ligne: string[], balise: 'td' | 'th') =>
    ligne.map((texte, i) => `<${balise}${colonnes[i].droite ? ' class="d"' : ''}>${texteHtml(texte)}</${balise}>`).join('');
  const corps = lignes.map((ligne) => `<tr>${cellules(ligne, 'td')}</tr>`).join('');
  const fin = total ? `<tr class="total">${cellules(total, 'td')}</tr>` : '';
  return `<table><thead><tr>${cellules(colonnes.map((c) => c.titre), 'th')}</tr></thead><tbody>${corps}${fin}</tbody></table>`;
}

const dt = (millimes: number) => formatDinars(millimes, { unit: false });
/** Like his sheets: an empty cell rather than 0,000. */
const dtOuVide = (millimes: number) => (millimes !== 0 ? dt(millimes) : '');

const MONTANT: Colonne[] = [{ titre: 'Libellé' }, { titre: 'Montant (DT)', droite: true }];

/** The global caisse's analysis, in the order of its Excel sheet. */
function bilan(b: BilanGlobal): string {
  const lignes = (l: { nom: string; millimes: number }[], prefixe = '') => l.map((x) => [`${prefixe}${x.nom}`, dt(x.millimes)]);
  const parts =
    b.associes.length > 0
      ? tableau(
          [{ titre: 'Associé' }, { titre: 'Dépenses', droite: true }, { titre: 'Bénéfice', droite: true }, { titre: 'Total', droite: true }],
          b.associes.map((a) => [`Part de ${a.nom}`, dt(a.apportMillimes), dt(a.beneficeMillimes), dt(a.totalMillimes)]),
        ) +
        tableau(
          MONTANT,
          [['Solde recette après remboursement', dt(b.recetteApresRemboursementMillimes)], ['Dépenses', dt(b.totalDepensesMillimes)]],
          ['Bénéfices', dt(b.beneficesMillimes)],
        )
      : '';
  return (
    `<h2>Bilan</h2>` +
    tableau(MONTANT, lignes(b.alimentation), ['Alimentation caisse — total', dt(b.totalAlimentationMillimes)]) +
    tableau(MONTANT, lignes(b.depenses, 'Dépenses '), ['Dépenses — total', dt(b.totalDepensesMillimes)]) +
    tableau(
      MONTANT,
      [['Reste (alimentation − dépenses)', dt(b.resteMillimes)], ...lignes(b.caissesAPart, 'Caisse ')],
      b.caissesAPart.length > 0 ? ['Total caisses', dt(b.totalCaissesMillimes)] : undefined,
    ) +
    parts
  );
}

function sectionCaisse({ caisse, operations, repartition, aujourdhui, bilan: bilanGlobal }: DonneesCaisse): string {
  const periode =
    operations.length > 0
      ? `Du ${formatDateFr(operations[0].date)} au ${formatDateFr(operations[operations.length - 1].date)}`
      : 'Aucune opération';
  const colonnes: Colonne[] = [
    { titre: 'Date' },
    { titre: 'Désignation' },
    { titre: 'Rubrique' },
    { titre: 'Entrée', droite: true },
    { titre: 'Dépense', droite: true },
    { titre: 'Solde', droite: true },
  ];
  const lignes = operations.map((o) => [
    formatDateFr(o.date),
    [o.designation, o.apporteur ? `Apporteur : ${o.apporteur}` : '', o.note ?? ''].filter(Boolean).join('\n'),
    o.rubriqueNom ?? '',
    dtOuVide(o.entreeMillimes),
    dtOuVide(o.depenseMillimes),
    dt(o.soldeMillimes),
  ]);
  const total = ['', 'Total', '', dt(caisse.totalEntreesMillimes), dt(caisse.totalDepensesMillimes), dt(caisse.soldeMillimes)];
  const repart =
    repartition.length > 0
      ? `<h2>Répartition des dépenses</h2>` +
        tableau(
          [{ titre: 'Rubrique' }, { titre: 'Montant (DT)', droite: true }],
          repartition.map((r) => [r.nom ?? 'Sans rubrique', dt(r.totalMillimes)]),
          ['Total', dt(caisse.totalDepensesMillimes)],
        )
      : '';
  return section(
    caisse.nom,
    sousTitre(aujourdhui, `Dépenses et recettes · ${periode} · montants en dinars (DT)`) + (caisse.description ? ` — ${caisse.description}` : ''),
    tableau(colonnes, lignes, total) + repart + (bilanGlobal ? bilan(bilanGlobal) : ''),
  );
}

/** One section (and so one page break) per caisse, in the order given. */
export function htmlCaisses(caisses: DonneesCaisse[]): string {
  return page(caisses.length === 1 ? caisses[0].caisse.nom : 'Caisses', caisses.map(sectionCaisse).join(''));
}

export function htmlStock({ stock, mouvements }: DonneesStock, aujourdhui: string): string {
  return page(
    'Stock',
    section(
      'Stock',
      sousTitre(aujourdhui, 'Ce qu’il reste par produit et par site'),
      tableau(
        [{ titre: 'Produit' }, { titre: 'Site' }, { titre: 'Quantité', droite: true }, { titre: 'Unité' }],
        stock.map((s) => [s.produit, s.site ?? '', s.milli === undefined ? '' : formatQuantite(s.milli), s.unite]),
      ) +
        `<h2>Mouvements</h2>` +
        tableau(
          [{ titre: 'Date' }, { titre: 'Site' }, { titre: 'Produit' }, { titre: 'Mouvement' }, { titre: 'Quantité', droite: true }, { titre: 'Note' }],
          mouvements.map((m) => [
            formatDateFr(m.date),
            m.site,
            m.produit,
            m.sens === 'entree' ? 'Entrée' : 'Sortie',
            formatQuantite(m.milli, m.unite),
            m.note ?? '',
          ]),
        ),
    ),
  );
}

export function htmlAppro(interne: ApprovisionnementLigne[], externe: ApprovisionnementLigne[], aujourdhui: string): string {
  const colonnes: Colonne[] = [
    { titre: 'Date' },
    { titre: 'Article / Produit acheté' },
    { titre: 'Valeur (DT)', droite: true },
    { titre: 'Fournisseur' },
    { titre: 'N° Bon de livraison' },
  ];
  const cote = (titre: string, achats: ApprovisionnementLigne[]) =>
    `<h2>${echapper(titre)}</h2>` +
    tableau(
      colonnes,
      achats.map((a) => [formatDateFr(a.date), a.produit, dt(a.valeurMillimes), a.fournisseurNom ?? '', a.numBonLivraison ?? '']),
      ['', 'Total', dt(achats.reduce((somme, a) => somme + a.valeurMillimes, 0)), '', ''],
    );
  return page('Achats', section('Achats', sousTitre(aujourdhui), cote('De notre société', interne) + cote('Hors société', externe)));
}
