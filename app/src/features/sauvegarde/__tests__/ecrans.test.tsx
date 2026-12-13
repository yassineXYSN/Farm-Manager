import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { strFromU8, unzipSync } from 'fflate';
import type { ReactNode } from 'react';
import { Alert, type AlertButton } from 'react-native';

import * as backup from '../../../db/backup';
import { createCaisse } from '../../../db/caisses';
import type { Db } from '../../../db/types';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { remplirFerme } from '../../../test-utils/fermeDeTest';
import { ExportCard } from '../ExportCard';
import { partagerFichier } from '../partage';
import { enregistrerCopie } from '../stockage';
import { RestaurationScreen } from '../RestaurationScreen';
import { SauvegardeCard } from '../SauvegardeCard';
import { choisirFichier } from '../stockage';

// The backup screens on real SQLite; only the natives are faked: the files
// (an in-memory folder that keeps the real naming rules), the file picker and
// the share sheet.

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../db/baseVide', () => ({
  ouvrirBaseVide: async () => {
    const db = require('../../../test-utils/createTestDb').createTestDb();
    return { db, fermer: async () => db.close() };
  },
}));
// "Today" is fixed; a given date keeps its own day (the preview shows when a backup was made).
jest.mock('../../../utils/dates', () => {
  const actual = jest.requireActual('../../../utils/dates');
  return { ...actual, todayIso: (now?: Date) => (now ? actual.todayIso(now) : '2026-09-28') };
});

const mockFichiers = new Map<string, string | Uint8Array>();
jest.mock('../stockage', () => {
  const { decrireFichier, fichiersASupprimer } = jest.requireActual('../fichiers');
  const dossier = 'file:///docs/sauvegardes/';
  return {
    ecrireSauvegarde: jest.fn(async (nom: string, texte: string) => {
      mockFichiers.set(`${dossier}${nom}`, texte);
      return `${dossier}${nom}`;
    }),
    listerSauvegardes: jest.fn(() =>
      [...mockFichiers.keys()]
        .filter((uri) => uri.startsWith(dossier))
        .map((uri) => ({ nom: uri.slice(dossier.length), uri }))
        .filter(({ nom }) => decrireFichier(nom))
        .map(({ nom, uri }) => ({ ...decrireFichier(nom), nom, uri, taille: String(mockFichiers.get(uri)).length }))
        .sort((a: { tri: string }, b: { tri: string }) => b.tri.localeCompare(a.tri)),
    ),
    supprimerAnciennes: jest.fn(() => {
      const noms = [...mockFichiers.keys()].filter((uri) => uri.startsWith(dossier)).map((uri) => uri.slice(dossier.length));
      for (const nom of fichiersASupprimer(noms)) {
        mockFichiers.delete(`${dossier}${nom}`);
      }
    }),
    lireFichier: jest.fn(async (uri: string) => String(mockFichiers.get(uri))),
    choisirFichier: jest.fn(),
    enregistrerCopie: jest.fn(async () => 'Téléchargements'),
    ecrireExport: jest.fn((nom: string, octets: Uint8Array) => {
      mockFichiers.set(`file:///cache/exports/${nom}`, octets);
      return `file:///cache/exports/${nom}`;
    }),
    lireOctets: jest.fn(async (uri: string) => mockFichiers.get(uri)),
  };
});
// The system's printer: remembers the page it was given and leaves a four-byte "PDF" in the cache.
const mockPages: string[] = [];
jest.mock('../pdf', () => ({
  htmlEnPdf: jest.fn(async (html: string) => {
    mockPages.push(html);
    mockFichiers.set('file:///cache/Print/imprime.pdf', new Uint8Array([37, 80, 68, 70]));
    return 'file:///cache/Print/imprime.pdf';
  }),
}));
jest.mock('../partage', () => ({ ...jest.requireActual('../partage'), partagerFichier: jest.fn(async () => undefined) }));

const mockNavigation = { navigate: jest.fn(), reset: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const TABLES = ['caisses', 'rubriques', 'transactions', 'sites_vente', 'clients', 'ventes', 'fournisseurs', 'approvisionnements', 'credits', 'paiements_credit', 'parametres', 'produits', 'sites_stock', 'mouvements_stock', 'employes', 'pointages', 'versements_employe'];
async function contenu(db: Db) {
  const tables: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    tables[table] = await db.getAllAsync(`SELECT * FROM ${table} ORDER BY rowid`, []);
  }
  return tables;
}

function afficher(element: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
  return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}

/** Answers the next confirmation dialog with the given button. */
function repondre(bouton: string) {
  return jest.spyOn(Alert, 'alert').mockImplementationOnce((_titre, _message, boutons?: AlertButton[]) => {
    boutons?.find((b) => b.text === bouton)?.onPress?.();
  });
}

const bases: TestDb[] = [];
beforeEach(async () => {
  mockFichiers.clear();
  mockPages.length = 0;
  jest.clearAllMocks();
  mockDb = await createMigratedTestDb();
  bases.push(mockDb);
});
afterEach(() => {
  jest.restoreAllMocks();
  while (bases.length > 0) {
    bases.pop()?.close();
  }
});

describe('Paramètres → Sauvegarde', () => {
  it('exports every table to ferme-backup-<date>.json and opens the share sheet on it', async () => {
    await remplirFerme(mockDb);
    await afficher(<SauvegardeCard />);
    expect(await screen.findByText('Aucune sauvegarde pour l’instant.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Exporter une sauvegarde'));

    expect(await screen.findByText(/Sauvegarde enregistrée : ferme-backup-2026-09-28.json — 3 caisses, 8 opérations, 4 ventes, 4 approvisionnements, 8 crédits/)).toBeTruthy();
    const uri = 'file:///docs/sauvegardes/ferme-backup-2026-09-28.json';
    const fichier = backup.lireJsonSauvegarde(String(mockFichiers.get(uri)));
    expect(fichier.tables).toEqual(await contenu(mockDb));
    expect(partagerFichier).toHaveBeenCalledWith(uri, expect.objectContaining({ mimeType: 'application/json' }), 'ferme-backup-2026-09-28.json');
    expect(await screen.findByText('Dernière sauvegarde : le 28/09/2026')).toBeTruthy();
  });

  it('says where the file is when the share sheet cannot open', async () => {
    (partagerFichier as jest.Mock).mockRejectedValueOnce(new (require('../../../db/errors').DomainError)('Le fichier est bien enregistré sur le téléphone : ferme-backup-2026-09-28.json.'));
    await afficher(<SauvegardeCard />);
    await fireEvent.press(await screen.findByText('Exporter une sauvegarde'));
    expect(await screen.findByText(/Le fichier est bien enregistré/)).toBeTruthy();
    expect(mockFichiers.has('file:///docs/sauvegardes/ferme-backup-2026-09-28.json')).toBe(true);
  });

  it('opens the restore screen', async () => {
    await afficher(<SauvegardeCard />);
    await fireEvent.press(await screen.findByText('Restaurer une sauvegarde'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Restauration');
  });
});

describe('Paramètres → Exporter et envoyer', () => {
  const feuilles = (nom: string) => {
    const parts = unzipSync(mockFichiers.get(`file:///cache/exports/${nom}`) as Uint8Array);
    return [...strFromU8(parts['xl/workbook.xml']).matchAll(/<sheet name="([^"]*)"/g)].map((m) => m[1]);
  };
  /** The card opens on PDF; the Excel tests switch it. */
  const enExcel = async () => fireEvent.press(await screen.findByText('Excel'));

  it('exports a caisse as a PDF by default, and sends it as a PDF', async () => {
    await remplirFerme(mockDb);
    await afficher(<ExportCard />);
    await fireEvent.press(await screen.findByText('Exporter en PDF'));
    await fireEvent.press(screen.getByText('Vignes'));

    expect(await screen.findByText('Fichier PDF créé : caisse-Vignes-2026-09-28.pdf.')).toBeTruthy();
    expect(mockFichiers.get('file:///cache/exports/caisse-Vignes-2026-09-28.pdf')).toEqual(new Uint8Array([37, 80, 68, 70]));
    expect(mockPages).toHaveLength(1);
    expect(mockPages[0]).toContain('<h1>Vignes</h1>');
    await fireEvent.press(screen.getByText("Envoyer à quelqu'un"));
    expect(partagerFichier).toHaveBeenCalledWith(
      'file:///cache/exports/caisse-Vignes-2026-09-28.pdf',
      expect.objectContaining({ mimeType: 'application/pdf' }),
      'caisse-Vignes-2026-09-28.pdf',
    );
  });

  it('keeps the PDF on the phone with its own type', async () => {
    await remplirFerme(mockDb);
    await afficher(<ExportCard />);
    await fireEvent.press(await screen.findByText('Exporter en PDF'));
    await fireEvent.press(screen.getByText('Toutes les caisses'));
    await fireEvent.press(await screen.findByText('Enregistrer sur le téléphone'));

    expect(await screen.findByText('Enregistré dans « Téléchargements ».')).toBeTruthy();
    expect(enregistrerCopie).toHaveBeenCalledWith('file:///cache/exports/caisses-2026-09-28.pdf', 'caisses-2026-09-28.pdf', 'application/pdf');
  });

  it('exports the stock and the achats as PDF too', async () => {
    await remplirFerme(mockDb);
    await afficher(<ExportCard />);
    await fireEvent.press(await screen.findByText('Exporter le stock en PDF'));
    expect(await screen.findByText('Fichier PDF créé : stock-2026-09-28.pdf.')).toBeTruthy();
    expect(mockPages[0]).toContain('<h1>Stock</h1>');

    await fireEvent.press(screen.getByText('Exporter les achats en PDF'));
    expect(await screen.findByText('Fichier PDF créé : approvisionnements-2026-09-28.pdf.')).toBeTruthy();
    expect(mockPages[1]).toContain('<h1>Achats</h1>');
  });

  it('exports every caisse, one sheet each, and shares the workbook', async () => {
    await remplirFerme(mockDb);
    await afficher(<ExportCard />);
    await enExcel();
    await fireEvent.press(await screen.findByText('Exporter en Excel'));
    expect(screen.getByText('Quelles caisses ?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Toutes les caisses'));

    expect(await screen.findByText('Fichier Excel créé : caisses-2026-09-28.xlsx.')).toBeTruthy();
    expect(feuilles('caisses-2026-09-28.xlsx')).toEqual(['Céréales', 'Vignes', 'Vide']);
    // Making the file does not open the share sheet by itself: he chooses to keep it or send it.
    expect(partagerFichier).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Envoyer à quelqu'un"));
    expect(partagerFichier).toHaveBeenCalledWith(
      'file:///cache/exports/caisses-2026-09-28.xlsx',
      expect.objectContaining({ mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      'caisses-2026-09-28.xlsx',
    );
  });

  it('keeps a copy of the workbook on the phone, in the folder he picks', async () => {
    await remplirFerme(mockDb);
    await afficher(<ExportCard />);
    await enExcel();
    await fireEvent.press(await screen.findByText('Exporter en Excel'));
    await fireEvent.press(screen.getByText('Toutes les caisses'));
    await fireEvent.press(await screen.findByText('Enregistrer sur le téléphone'));

    expect(await screen.findByText('Enregistré dans « Téléchargements ».')).toBeTruthy();
    expect(enregistrerCopie).toHaveBeenCalledWith(
      'file:///cache/exports/caisses-2026-09-28.xlsx',
      'caisses-2026-09-28.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  });

  it('exports one caisse alone', async () => {
    await remplirFerme(mockDb);
    await afficher(<ExportCard />);
    await enExcel();
    await fireEvent.press(await screen.findByText('Exporter en Excel'));
    expect(screen.getByText('7 opérations')).toBeTruthy();
    await fireEvent.press(screen.getByText('Vignes'));
    expect(await screen.findByText('Fichier Excel créé : caisse-Vignes-2026-09-28.xlsx.')).toBeTruthy();
    expect(feuilles('caisse-Vignes-2026-09-28.xlsx')).toEqual(['Vignes']);
  });

  it('says there is nothing to export without a caisse', async () => {
    await afficher(<ExportCard />);
    expect(await screen.findByText('Aucune caisse à exporter')).toBeTruthy();
  });
});

describe('Restaurer une sauvegarde', () => {
  /** A backup of the test farm kept on the phone, and the phone holding something else. */
  async function preparer() {
    const source = await createMigratedTestDb();
    bases.push(source);
    await remplirFerme(source);
    const sauvegarde = await backup.creerSauvegarde(source, { versionApplication: '1.0.0', plateforme: 'android', maintenant: new Date(2026, 8, 20, 18, 30) });
    mockFichiers.set('file:///docs/sauvegardes/ferme-backup-2026-09-20.json', backup.sauvegardeEnJson(sauvegarde));
    await createCaisse(mockDb, { nom: 'Test après la sauvegarde' });
    return source;
  }

  async function ouvrirApercu() {
    await afficher(<RestaurationScreen />);
    expect(screen.getByText(/Restaurer remplace toutes les données/)).toBeTruthy();
    await fireEvent.press(await screen.findByText('Restaurer'));
    expect(await screen.findByText('Sauvegarde du 20/09/2026 à 18:30')).toBeTruthy();
  }

  it('lists the backups kept on the phone, each to restore or send again', async () => {
    await preparer();
    await afficher(<RestaurationScreen />);
    expect(await screen.findByText('Sauvegarde du 20/09/2026')).toBeTruthy();
    await fireEvent.press(screen.getByText('Envoyer'));
    expect(partagerFichier).toHaveBeenCalledWith('file:///docs/sauvegardes/ferme-backup-2026-09-20.json', expect.anything(), 'ferme-backup-2026-09-20.json');
  });

  it('shows what the backup holds against what the phone holds', async () => {
    await preparer();
    await ouvrirApercu();
    expect(screen.getByText('Android · version 1.0.0')).toBeTruthy();
    expect(screen.getByText('Sauvegarde vérifiée : elle est complète et lisible.')).toBeTruthy();
    expect(screen.getByText('Sauvegarde')).toBeTruthy();
    expect(screen.getByText('Téléphone')).toBeTruthy();
    expect(await screen.findByLabelText('Opérations : 8 dans la sauvegarde, 0 sur ce téléphone')).toBeTruthy();
    expect(screen.getByLabelText('Caisses : 3 dans la sauvegarde, 1 sur ce téléphone')).toBeTruthy();
    expect(screen.getByLabelText('Rubriques : 30 dans la sauvegarde, 30 sur ce téléphone')).toBeTruthy();
    expect(screen.getByLabelText('Paiements : 3 dans la sauvegarde, 0 sur ce téléphone')).toBeTruthy();
  });

  it('changes nothing when the dialog is cancelled', async () => {
    await preparer();
    const avant = await contenu(mockDb);
    await ouvrirApercu();
    const dialogue = repondre('Annuler');
    await waitFor(() => expect(screen.getByText('Remplacer mes données par cette sauvegarde')).toBeEnabled());
    await fireEvent.press(screen.getByText('Remplacer mes données par cette sauvegarde'));

    expect(dialogue).toHaveBeenCalledWith(
      'Remplacer toutes les données ?',
      expect.stringContaining('Les données actuelles de ce téléphone (1 caisse) seront remplacées par celles de la sauvegarde du 20/09/2026 à 18:30'),
      expect.anything(),
      expect.anything(),
    );
    expect(await contenu(mockDb)).toEqual(avant);
    expect([...mockFichiers.keys()].some((uri) => uri.includes('avant-restauration'))).toBe(false);
  });

  it('keeps a copy of the phone’s data, then replaces it with the backup, then goes back to the Accueil', async () => {
    const source = await preparer();
    const avant = await contenu(mockDb);
    await ouvrirApercu();
    repondre('Remplacer');
    await waitFor(() => expect(screen.getByText('Remplacer mes données par cette sauvegarde')).toBeEnabled());
    await fireEvent.press(screen.getByText('Remplacer mes données par cette sauvegarde'));

    expect(await screen.findByText('Sauvegarde restaurée')).toBeTruthy();
    expect(screen.getByText('3 caisses, 8 opérations, 4 ventes, 4 approvisionnements, 8 crédits')).toBeTruthy();
    expect(await contenu(mockDb)).toEqual(await contenu(source));

    const copie = [...mockFichiers.keys()].find((uri) => /ferme-avant-restauration-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.json$/.test(uri));
    expect(copie).toBeDefined();
    expect(backup.lireJsonSauvegarde(String(mockFichiers.get(copie!))).tables).toEqual(avant);
    expect(screen.getByText(/Une copie des données d'avant est gardée sur le téléphone : Copie avant restauration du \d{2}\/\d{2}\/\d{4} à \d{2}h\d{2}/)).toBeTruthy();

    await fireEvent.press(screen.getByText("Retour à l'accueil"));
    expect(mockNavigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Onglets', params: { screen: 'Accueil' } }] });
  });

  it('says a restore that failed changed nothing', async () => {
    await preparer();
    const avant = await contenu(mockDb);
    jest.spyOn(backup, 'remplacerDonnees').mockRejectedValueOnce(new Error('disque plein'));
    await ouvrirApercu();
    repondre('Remplacer');
    await waitFor(() => expect(screen.getByText('Remplacer mes données par cette sauvegarde')).toBeEnabled());
    await fireEvent.press(screen.getByText('Remplacer mes données par cette sauvegarde'));

    expect(await screen.findByText(/La restauration a échoué : .*disque plein.* Rien n'a été modifié\./)).toBeTruthy();
    expect(await contenu(mockDb)).toEqual(avant);
  });

  it('refuses a file that is not a backup, and changes nothing', async () => {
    await createCaisse(mockDb, { nom: 'Test' });
    const avant = await contenu(mockDb);
    mockFichiers.set('file:///cache/photo.jpg', 'ÿØÿà JFIF');
    (choisirFichier as jest.Mock).mockResolvedValueOnce({ uri: 'file:///cache/photo.jpg', nom: 'photo.jpg' });
    await afficher(<RestaurationScreen />);
    await fireEvent.press(screen.getByText('Choisir un fichier…'));

    expect(await screen.findByText("Ce fichier n'est pas une sauvegarde de Firemti. Rien n'a été modifié.")).toBeTruthy();
    expect(screen.queryByText('Aperçu')).toBeNull();
    expect(await contenu(mockDb)).toEqual(avant);
  });
});
