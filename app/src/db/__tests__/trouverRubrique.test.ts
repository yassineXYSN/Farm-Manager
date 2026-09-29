import { trouverRubrique } from '../rubriques';

const rubriques = ['Manœuvre', 'Mazout', 'Divers', 'Engrais', 'Eau', 'Réparation et entretien', 'Location'].map((nom, id) => ({
  id,
  nom,
}));
const nom = (libelle: string, motEntier = false) => trouverRubrique(rubriques, libelle, { motEntier })?.nom ?? null;

describe('trouverRubrique', () => {
  it('matches a name whatever its case, accents and stray spaces', () => {
    expect(nom('Manœuvre ')).toBe('Manœuvre');
    expect(nom('MAZOUT')).toBe('Mazout');
    expect(nom('reparation et entretien ')).toBe('Réparation et entretien');
  });

  it('matches the spellings of the old sheets', () => {
    expect(nom('manœuvres ')).toBe('Manœuvre');
    expect(nom('divert')).toBe('Divers');
    expect(nom('Gasoil')).toBe('Mazout');
    expect(nom('location engin')).toBe('Location');
  });

  it('matches a whole word of a longer label only when asked', () => {
    expect(nom('Engrais NPK 20 sacs')).toBeNull();
    expect(nom('Engrais NPK 20 sacs', true)).toBe('Engrais');
    expect(nom('gasoil 200 L', true)).toBe('Mazout');
    expect(nom('eau de javel', true)).toBe('Eau');
    expect(nom('bureau', true)).toBeNull();
    expect(nom('Sacs plastique', true)).toBeNull();
    expect(nom('   ', true)).toBeNull();
  });
});
