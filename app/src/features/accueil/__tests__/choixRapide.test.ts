import { choixRapide } from '../choixRapide';

describe('choixRapide', () => {
  it('creates the caisse or site first when there is none', () => {
    expect(choixRapide([])).toEqual({ type: 'creer' });
  });

  it('goes straight to the form when there is only one', () => {
    expect(choixRapide([{ id: 4, nom: 'Vigne' }])).toEqual({ type: 'direct', id: 4 });
  });

  it('asks which one when there are several', () => {
    const liste = [
      { id: 1, nom: 'Céréales' },
      { id: 2, nom: 'Vignes' },
    ];
    expect(choixRapide(liste)).toEqual({ type: 'choisir', options: liste });
  });
});
