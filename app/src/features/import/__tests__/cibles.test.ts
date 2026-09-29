import { cibleParDefaut, nomLibre } from '../cibles';

const caisses = [
  { id: 1, nom: 'Vigne' },
  { id: 2, nom: 'Céréales' },
];

describe('where a sheet goes by default', () => {
  it('into the caisse that has its name, whatever the case, accents or plural', () => {
    expect(cibleParDefaut(caisses, 'Vignes')).toEqual({ type: 'existante', caisseId: 1 });
    expect(cibleParDefaut(caisses, 'céréales')).toEqual({ type: 'existante', caisseId: 2 });
    expect(cibleParDefaut(caisses, 'CEREALES ')).toEqual({ type: 'existante', caisseId: 2 });
  });

  it('else into a new caisse named after the sheet', () => {
    expect(cibleParDefaut(caisses, 'SGR')).toEqual({ type: 'nouvelle', nom: 'SGR' });
    expect(cibleParDefaut([], 'Caisse')).toEqual({ type: 'nouvelle', nom: 'Caisse' });
  });

  it('offers a new caisse only under a name no caisse has', () => {
    expect(nomLibre(caisses, 'vigne')).toBe(false);
    expect(nomLibre(caisses, 'Vignes')).toBe(true);
  });
});
