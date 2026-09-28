import { render, screen } from '@testing-library/react-native';

import { ParMois } from '../ParMois';

// What a phone whose dev client lacks the chart's native modules would do:
// the chart component throws when it renders.
jest.mock('../MoisChart', () => ({
  MoisChart: () => {
    throw new Error('Invariant Violation: requireNativeComponent: "RNSVGSvgView" was not found in the UIManager.');
  },
}));

const NBSP = ' ';

beforeEach(() => {
  // React logs the caught error; expected here.
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('keeps the table and says the chart is unavailable when the chart cannot be drawn', async () => {
  await render(
    <ParMois
      mois={['2026-08', '2026-09']}
      series={[{ nom: 'Ventes', couleur: '#1BAF7A', valeursMillimes: [3_200_000, 0] }]}
      vide="Aucune vente."
    />,
  );

  expect(screen.getByText('Graphique indisponible. Les montants restent dans le tableau.')).toBeTruthy();
  expect(screen.getByText('Montants en dinars (DT)')).toBeTruthy();
  expect(screen.getByText('Ventes')).toBeTruthy();
  expect(screen.getByText(`3${NBSP}200,000`)).toBeTruthy();
  // A month with nothing reads as a dash, not 0,000.
  expect(screen.getByText('—')).toBeTruthy();
  expect(screen.getByText('Septembre 2026')).toBeTruthy();
});

it('says there is nothing, without trying to draw, when every month is 0', async () => {
  await render(<ParMois mois={['2026-09']} series={[{ nom: 'Ventes', couleur: '#1BAF7A', valeursMillimes: [0] }]} vide="Aucune vente." />);

  expect(screen.getByText('Aucune vente.')).toBeTruthy();
  expect(screen.queryByText(/Graphique indisponible/)).toBeNull();
});
