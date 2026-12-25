import { normalizeLabel } from '../../db/seed/rubriques';
import { estConnu, normaliserAvecPositions, rechercher, suggestions } from '../suggestions';

const noms = ['Karim', 'Chedly Mabrouk', 'Kàrim Ahmed', 'Aymen', 'association', 'Adel', 'Ali', 'Anis'];

describe('suggestions', () => {
  it('offers names starting like what is typed, ignoring case and accents', () => {
    expect(suggestions(noms, 'kar')).toEqual(['Karim', 'Kàrim Ahmed']);
    expect(suggestions(noms, 'KÀR')).toEqual(['Karim', 'Kàrim Ahmed']);
  });

  it('hides the name once typed exactly', () => {
    expect(suggestions(noms, 'karim')).toEqual(['Kàrim Ahmed']);
  });

  it('offers at most five names, in the given order, when nothing is typed', () => {
    expect(suggestions(noms, '')).toEqual(['Karim', 'Chedly Mabrouk', 'Kàrim Ahmed', 'Aymen', 'association']);
  });

  it('can offer fewer', () => {
    expect(suggestions(noms, 'a', 2)).toEqual(['Aymen', 'association']);
  });
});

describe('rechercher', () => {
  const produits = ['Nitrate de calcium', 'Soufre mouillable', 'Engrais soluble', 'Sulfate de potasse', 'Désherbant', 'soufre'];
  const noms = (typed: string, max?: number) => rechercher(produits, typed, max).map((s) => s.nom);

  it('offers the names that start like what is typed, then those with a word that does, then those containing it', () => {
    expect(noms('sou')).toEqual(['Soufre mouillable', 'soufre']);
    expect(noms('s')).toEqual(['Soufre mouillable', 'Sulfate de potasse', 'soufre', 'Engrais soluble', 'Désherbant']);
    expect(noms('ate')).toEqual(['Nitrate de calcium', 'Sulfate de potasse']);
  });

  it('ignores case and accents, and bolds the matching part of the name as written', () => {
    expect(rechercher(produits, 'DESHER')).toEqual([{ nom: 'Désherbant', debut: 0, fin: 6 }]);
    expect(rechercher(['Kàrim Ahmed'], 'ahm')).toEqual([{ nom: 'Kàrim Ahmed', debut: 6, fin: 9 }]);
    // « œ » is two letters once normalized: both point back to it.
    expect(rechercher(['Main-d’œuvre'], 'oeuv')).toEqual([{ nom: 'Main-d’œuvre', debut: 7, fin: 10 }]);
  });

  it('gives the first names when nothing is typed, and never the one typed in full, nor twice the same', () => {
    expect(noms('', 3)).toEqual(['Nitrate de calcium', 'Soufre mouillable', 'Engrais soluble']);
    expect(noms('soufre')).toEqual(['Soufre mouillable']);
    expect(rechercher(['Karim', 'kàrim', 'KARIM ali'], 'ka').map((s) => s.nom)).toEqual(['Karim', 'KARIM ali']);
  });

  it('finds nothing for a name never used', () => {
    expect(noms('zinc')).toEqual([]);
  });
});

it('normalizes exactly like normalizeLabel, keeping where each character comes from', () => {
  for (const nom of ['  Main-d’œuvre  agricole ', 'Kàrim Ahmed', "Station d'Agil", 'ÉLÉVAGE']) {
    const { texte, origine } = normaliserAvecPositions(nom);
    expect(texte).toBe(normalizeLabel(nom));
    expect(origine).toHaveLength(texte.length);
  }
});

it('knows a name already used, case and accents ignored', () => {
  expect(estConnu(['Station Agil'], ' station  agil ')).toBe(true);
  expect(estConnu(['Station Agil'], 'Agil')).toBe(false);
  expect(estConnu(['Station Agil'], ' ')).toBe(false);
});
