import { makeCredit } from '../../../test-utils/makeCredit';
import { formatDinars } from '../../../utils/currency';
import { formatQuantite } from '../../../utils/quantite';
import { taches } from '../taches';

const today = '2026-10-15';
const resume = (liste: ReturnType<typeof taches>) => liste.map((t) => [t.titre, t.detail, t.ton]);

describe('taches', () => {
  it('lists late credits latest first, then those due within a week soonest first, then the rest', () => {
    const liste = taches({
      today,
      credits: [
        makeCredit({ id: 1, contrepartieNom: 'Karim', dateEcheance: '2026-10-12' }),
        makeCredit({ id: 2, contrepartieNom: 'Coop', type: 'fournisseur', dateEcheance: '2026-10-01', resteMillimes: 1_000_000 }),
        makeCredit({ id: 3, contrepartieNom: 'Chedly', dateEcheance: '2026-10-22' }),
        makeCredit({ id: 4, contrepartieNom: 'Salah', dateEcheance: '2026-10-15' }),
        makeCredit({ id: 5, contrepartieNom: 'Loin', dateEcheance: '2026-10-23' }),
        makeCredit({ id: 6, contrepartieNom: 'Sans date', dateEcheance: null }),
      ],
      negatifs: [{ id: 9, nom: 'Engrais', unite: 'kg', totalMilli: -20_000 }],
      sauvegarde: '2026-10-14',
    });
    expect(resume(liste)).toEqual([
      ['Coop', 'Nous devons · en retard de 14 jours', 'danger'],
      ['Karim', 'On nous doit · en retard de 3 jours', 'danger'],
      ['Salah', "On nous doit · échéance aujourd'hui", 'warning'],
      ['Chedly', 'On nous doit · échéance dans 7 jours', 'warning'],
      ['Engrais', 'Stock négatif : une entrée manque ?', 'warning'],
    ]);
    expect(liste[0].valeur?.texte).toBe(formatDinars(1_000_000));
    expect(liste[4].valeur?.texte).toBe(formatQuantite(-20_000, 'kg'));
    expect(liste.map((t) => t.ouvrir)).toEqual([
      { ecran: 'CreditDetail', creditId: 2 },
      { ecran: 'CreditDetail', creditId: 1 },
      { ecran: 'CreditDetail', creditId: 4 },
      { ecran: 'CreditDetail', creditId: 3 },
      { ecran: 'ProduitDetail', produitId: 9 },
    ]);
  });

  it('asks for a backup when there has never been one, or none for more than a week', () => {
    const avec = (sauvegarde: string | null | undefined) => resume(taches({ today, credits: [], negatifs: [], sauvegarde }));
    expect(avec(null)).toEqual([['Aucune sauvegarde', 'Tout est sur ce téléphone : faites-en une', 'danger']]);
    expect(avec('2026-10-01')).toEqual([['Faire une sauvegarde', "La dernière date d'il y a 14 jours", 'warning']]);
    expect(avec('2026-10-08')).toEqual([]);
    expect(avec(undefined)).toEqual([]);
  });

  it('has nothing to do when the blocks could not be read', () => {
    expect(taches({ today, credits: null, negatifs: null })).toEqual([]);
  });
});
