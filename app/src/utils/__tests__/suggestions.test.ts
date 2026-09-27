import { suggestions } from '../suggestions';

const noms = ['Kefi', 'Chokri Belhadj', 'Kéfi Ahmed', 'Amine', 'association', 'Abouda', 'Ali', 'Anis'];

describe('suggestions', () => {
  it('offers names starting like what is typed, ignoring case and accents', () => {
    expect(suggestions(noms, 'kef')).toEqual(['Kefi', 'Kéfi Ahmed']);
    expect(suggestions(noms, 'KÉF')).toEqual(['Kefi', 'Kéfi Ahmed']);
  });

  it('hides the name once typed exactly', () => {
    expect(suggestions(noms, 'kefi')).toEqual(['Kéfi Ahmed']);
  });

  it('offers at most five names, in the given order, when nothing is typed', () => {
    expect(suggestions(noms, '')).toEqual(['Kefi', 'Chokri Belhadj', 'Kéfi Ahmed', 'Amine', 'association']);
  });

  it('can offer fewer', () => {
    expect(suggestions(noms, 'a', 2)).toEqual(['Amine', 'association']);
  });
});
