import { graphiqueMois } from '../graphique';

const DT = 1000;
const vert = '#1BAF7A';
const orange = '#EB6834';

describe('graphiqueMois', () => {
  it('draws nothing without months or when every value is 0', () => {
    expect(graphiqueMois([], [{ nom: 'Dépenses', couleur: orange, valeursMillimes: [] }])).toBeNull();
    expect(graphiqueMois(['2026-08', '2026-09'], [{ nom: 'Dépenses', couleur: orange, valeursMillimes: [0, 0] }])).toBeNull();
  });

  it('gives one bar per month for one series, labelled with the month, and the year where it starts, changes and ends', () => {
    const g = graphiqueMois(['2025-11', '2025-12', '2026-01', '2026-02'], [
      { nom: 'Ventes', couleur: vert, valeursMillimes: [1_000 * DT, 0, 3_000 * DT, 500] },
    ])!;

    expect(g.barres.map((b) => [b.value, b.label])).toEqual([
      [1_000 * DT, 'nov.\n2025'],
      [0, 'déc.\n'],
      [3_000 * DT, 'janv.\n2026'],
      // The chart opens scrolled to the end: the last month says its year too.
      [500, 'févr.\n2026'],
    ]);
    expect(g.barres.every((b) => b.frontColor === vert && b.spacing === 20 && b.labelWidth === 24)).toBe(true);
    expect(g.barWidth).toBe(24);
    expect(g.series.map((s) => s.nom)).toEqual(['Ventes']);
    expect(g.graduations).toMatchObject({ maxMillimes: 3_000 * DT, pasMillimes: 1_000 * DT });
  });

  it('pairs two series month by month, the label under the pair, the scale over both', () => {
    const g = graphiqueMois(['2026-01', '2026-02'], [
      { nom: 'Entrées', couleur: vert, valeursMillimes: [40_000 * DT, 0] },
      { nom: 'Dépenses', couleur: orange, valeursMillimes: [500 * DT, 1_000 * DT] },
    ])!;

    expect(g.barres).toEqual([
      { value: 40_000 * DT, frontColor: vert, spacing: 2, label: 'janv.\n2026', labelWidth: 32 },
      { value: 500 * DT, frontColor: orange, spacing: 20 },
      { value: 0, frontColor: vert, spacing: 2, label: 'févr.\n2026', labelWidth: 32 },
      { value: 1_000 * DT, frontColor: orange, spacing: 20 },
    ]);
    expect(g.barWidth).toBe(16);
    expect(g.graduations.maxMillimes).toBe(40_000 * DT);
  });

  it('leaves out a series with nothing in it, so a caisse of dépenses only gets single bars and no legend', () => {
    const g = graphiqueMois(['2025-10'], [
      { nom: 'Entrées', couleur: vert, valeursMillimes: [0] },
      { nom: 'Dépenses', couleur: orange, valeursMillimes: [34_770 * DT] },
    ])!;

    expect(g.series.map((s) => s.nom)).toEqual(['Dépenses']);
    expect(g.barres).toEqual([{ value: 34_770 * DT, frontColor: orange, spacing: 20, label: 'oct.\n2025', labelWidth: 24 }]);
  });

  it('makes the axis wide enough for its longest label', () => {
    const petit = graphiqueMois(['2026-01'], [{ nom: 'x', couleur: vert, valeursMillimes: [3 * DT] }])!;
    const grand = graphiqueMois(['2026-01'], [{ nom: 'x', couleur: vert, valeursMillimes: [150_250 * DT] }])!;

    expect(grand.graduations.libelles.at(-1)).toBe('200 000');
    expect(grand.largeurAxe).toBeGreaterThan(petit.largeurAxe);
    expect(petit.largeurAxe).toBeGreaterThanOrEqual(24);
  });
});
