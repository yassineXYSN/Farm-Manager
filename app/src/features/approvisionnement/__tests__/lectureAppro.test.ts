import { lireClasseur } from '../../../utils/xlsxLecture';
import { ecrireClasseur, type Cellule } from '../../../utils/xlsx';
import { lireAppro } from '../lectureAppro';

const t = (texte: string): Cellule => ({ valeur: { texte } });
const entete = ['Date', 'Article / Produit acheté', 'Valeur (DT)', 'Fournisseur / Source', 'N° Bon de Livraison'].map(t);

function lire(feuilles: { nom: string; rangees: (Cellule | undefined)[][] }[]) {
  const octets = ecrireClasseur(
    feuilles.map((f) => ({ nom: f.nom, largeurs: [], lignes: [{ cellules: entete }, ...f.rangees.map((cellules) => ({ cellules }))] })),
    { cree: new Date('2026-10-29') },
  );
  return lireAppro(lireClasseur(octets));
}

describe('lireAppro', () => {
  it('reads both sources and skips rows without a date', () => {
    const lu = lire([
      {
        nom: 'Appro interne',
        rangees: [
          [t('01/09/2026'), t('Dap 30 tonnes'), { valeur: { nombre: '23700' } }, t('abcd'), t('BL-1'), t('Céréales ')],
          [undefined, t('5 kg floria'), { valeur: { nombre: '391' } }, t('fertipest')],
        ],
      },
      { nom: 'Appro externe', rangees: [[{ valeur: { date: 46000 } }, t('30 sécateurs'), { valeur: { nombre: '180.5' } }, t('fawzi')]] },
    ])!;
    expect(lu.lignes).toHaveLength(2);
    expect(lu.lignes[0]).toMatchObject({ source: 'interne', date: '2026-09-01', valeurMillimes: 23700000, numBonLivraison: 'BL-1' });
    expect(lu.lignes[1]).toMatchObject({ source: 'externe', valeurMillimes: 180500 });
    expect(lu.lignes[0]).not.toHaveProperty('caisse');
    expect(lu.ignorees).toEqual([expect.objectContaining({ ligneExcel: 3, raison: 'date manquante ou illisible' })]);
  });

  it('returns null when no sheet has the purchases header', () => {
    const octets = ecrireClasseur([{ nom: 'X', largeurs: [], lignes: [{ cellules: [t('Bonjour')] }] }], { cree: new Date('2026-10-29') });
    expect(lireAppro(lireClasseur(octets))).toBeNull();
  });
});
