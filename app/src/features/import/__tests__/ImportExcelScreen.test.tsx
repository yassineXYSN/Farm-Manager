import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { readFileSync } from 'fs';
import { join } from 'path';

import { createCaisse, listCaisses } from '../../../db/caisses';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { choisirFichier } from '../../sauvegarde/stockage';
import { ImportExcelScreen } from '../ImportExcelScreen';

// The import screen on real SQLite with his real workbook; only the natives
// are faked: the file picker, the file read and the backups folder. Writing
// his 645 operations takes a moment when the whole suite runs in parallel.

const LENT = { timeout: 15_000 };
jest.setTimeout(60_000);

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));

const mockReference = join(__dirname, '../../../../../reference/caisse 2025 - 2026.xlsx');
const mockCopies: string[] = [];
jest.mock('../../sauvegarde/stockage', () => ({
  choisirFichier: jest.fn(),
  lireOctets: jest.fn(async () => new Uint8Array(jest.requireActual('fs').readFileSync(mockReference))),
  ecrireSauvegarde: jest.fn(async (nom: string) => {
    mockCopies.push(nom);
    return `file:///docs/sauvegardes/${nom}`;
  }),
  supprimerAnciennes: jest.fn(),
}));

const mockNavigation = { navigate: jest.fn(), reset: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

async function afficher() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <ImportExcelScreen />
    </QueryClientProvider>,
  );
}

describe('ImportExcelScreen', () => {
  beforeEach(async () => {
    mockDb = await createMigratedTestDb();
    mockCopies.length = 0;
    jest.mocked(choisirFichier).mockResolvedValue({ uri: 'file:///cache/caisse.xlsx', nom: 'caisse 2025 - 2026.xlsx' });
    expect(readFileSync(mockReference).length).toBeGreaterThan(0);
  });
  afterEach(() => mockDb.close());

  it('previews each sheet against the solde Excel shows, puts Vignes into his Vigne, then imports after a copy', async () => {
    await createCaisse(mockDb, { nom: 'Vigne' });
    await afficher();
    await fireEvent.press(await screen.findByText('Choisir le fichier Excel'));

    expect(await screen.findByText('Feuille « céréales »', {}, LENT)).toBeTruthy();
    expect(screen.getAllByText('✓ Identique au solde de la feuille Excel')).toHaveLength(4);
    expect(screen.getByText("Caisse « Vigne » (déjà dans l'application)")).toBeTruthy();
    expect(screen.getByText('Nouvelle caisse « SGR »')).toBeTruthy();
    expect(screen.getByText('Sans tableau de caisse, ignorée(s) : Feuil1.')).toBeTruthy();

    // He leaves the Caisse sheet out.
    await fireEvent.press(screen.getByText('Feuille « Caisse »'));
    const bouton = await screen.findByText(`Importer ${161 + 374 + 63} opérations`, {}, LENT);
    await fireEvent.press(bouton);

    expect(await screen.findByText('Import terminé', {}, LENT)).toBeTruthy();
    expect(mockCopies).toEqual([expect.stringMatching(/^ferme-avant-import-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.json$/)]);
    expect((await listCaisses(mockDb)).map((c) => [c.nom, c.nbOperations])).toEqual([
      ['Vigne', 374],
      ['céréales', 161],
      ['SGR', 63],
    ]);
  });

  it('says there is nothing new the second time', async () => {
    await afficher();
    await fireEvent.press(await screen.findByText('Choisir le fichier Excel'));
    await fireEvent.press(await screen.findByText('Importer 645 opérations', {}, LENT));
    await screen.findByText('Import terminé', {}, LENT);

    await fireEvent.press(screen.getByText('Voir les caisses'));
    expect(mockNavigation.reset).toHaveBeenCalled();
    await screen.unmount();

    await afficher();
    await fireEvent.press(await screen.findByText('Choisir le fichier Excel'));
    await waitFor(() =>
      expect(screen.getAllByText('Toutes ces opérations sont déjà dans cette caisse : rien ne sera ajouté.')).toHaveLength(4),
    LENT);
    expect(screen.getByText('Rien à importer')).toBeTruthy();
  });
});
