import * as DocumentPicker from 'expo-document-picker';

import { choisirFichier, ecrireExport, ecrireSauvegarde, lireFichier, listerSauvegardes, supprimerAnciennes } from '../stockage';

// expo-file-system is native: an in-memory stand-in with the same File /
// Directory / Paths surface. URIs of directories end with "/".
const mockFiles = new Map<string, string | Uint8Array>();
const mockDirs = new Set<string>();
const mockEcriture = { corrompre: false };

jest.mock('expo-file-system', () => {
  const uriOf = (parts: (string | { uri: string })[], directory: boolean) => {
    const [first, ...rest] = parts.map((part) => (typeof part === 'string' ? part : part.uri));
    const joined = rest.reduce((uri, part) => `${uri.replace(/\/$/, '')}/${part}`, first);
    return directory && !joined.endsWith('/') ? `${joined}/` : joined;
  };
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = uriOf(parts, false);
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get size() {
      const content = mockFiles.get(this.uri);
      return typeof content === 'string' ? Buffer.byteLength(content) : (content?.length ?? 0);
    }
    write(content: string | Uint8Array) {
      mockFiles.set(this.uri, mockEcriture.corrompre && typeof content === 'string' ? content.slice(0, 10) : content);
    }
    async text() {
      const content = mockFiles.get(this.uri);
      if (content === undefined) {
        throw new Error(`no such file ${this.uri}`);
      }
      return String(content);
    }
    delete() {
      if (!mockFiles.delete(this.uri)) {
        throw new Error(`no such file ${this.uri}`);
      }
    }
    async move(destination: File, options?: { overwrite?: boolean }) {
      if (mockFiles.has(destination.uri) && !options?.overwrite) {
        throw new Error('destination exists');
      }
      mockFiles.set(destination.uri, mockFiles.get(this.uri) as string);
      mockFiles.delete(this.uri);
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = uriOf(parts, true);
    }
    get exists() {
      return mockDirs.has(this.uri);
    }
    create() {
      mockDirs.add(this.uri);
    }
    list() {
      return [...mockFiles.keys()]
        .filter((uri) => uri.startsWith(this.uri) && !uri.slice(this.uri.length).includes('/'))
        .map((uri) => new File(uri));
    }
  }
  return { Directory, File, Paths: { document: new Directory('file:///docs'), cache: new Directory('file:///cache') } };
});

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

const DOSSIER = 'file:///docs/sauvegardes/';

beforeEach(() => {
  mockFiles.clear();
  mockDirs.clear();
  mockEcriture.corrompre = false;
});

describe('ecrireSauvegarde', () => {
  it('writes the backup into the backups folder and replaces the one of the same day', async () => {
    expect(await ecrireSauvegarde('ferme-backup-2026-09-28.json', '{"a":1}')).toBe(`${DOSSIER}ferme-backup-2026-09-28.json`);
    await ecrireSauvegarde('ferme-backup-2026-09-28.json', '{"a":2}');
    expect(mockFiles.get(`${DOSSIER}ferme-backup-2026-09-28.json`)).toBe('{"a":2}');
    expect([...mockFiles.keys()]).toEqual([`${DOSSIER}ferme-backup-2026-09-28.json`]);
  });

  it('keeps the previous backup when the new one does not read back as written', async () => {
    await ecrireSauvegarde('ferme-backup-2026-09-28.json', '{"ancienne": "sauvegarde complète"}');
    mockEcriture.corrompre = true;
    await expect(ecrireSauvegarde('ferme-backup-2026-09-28.json', '{"nouvelle": "sauvegarde complète"}')).rejects.toThrow(
      "n'a pas pu être écrite",
    );
    expect(mockFiles.get(`${DOSSIER}ferme-backup-2026-09-28.json`)).toBe('{"ancienne": "sauvegarde complète"}');
    expect([...mockFiles.keys()]).toEqual([`${DOSSIER}ferme-backup-2026-09-28.json`]);
  });
});

describe('listerSauvegardes / supprimerAnciennes', () => {
  it('lists the backups and copies newest first, and nothing else', async () => {
    expect(listerSauvegardes()).toEqual([]);
    await ecrireSauvegarde('ferme-backup-2026-09-20.json', 'x');
    await ecrireSauvegarde('ferme-avant-restauration-2026-09-28-15h02.json', 'yy');
    await ecrireSauvegarde('ferme-backup-2026-09-28.json', 'zzz');
    mockFiles.set(`${DOSSIER}notes.txt`, '');
    expect(listerSauvegardes().map((f) => [f.libelle, f.taille])).toEqual([
      ['Sauvegarde du 28/09/2026', 3],
      ['Copie avant restauration du 28/09/2026 à 15h02', 2],
      ['Sauvegarde du 20/09/2026', 1],
    ]);
  });

  it('deletes the backups past the 10 latest, never another file', async () => {
    for (let jour = 1; jour <= 12; jour += 1) {
      await ecrireSauvegarde(`ferme-backup-2026-09-${String(jour).padStart(2, '0')}.json`, 'x');
    }
    mockFiles.set(`${DOSSIER}notes.txt`, '');
    supprimerAnciennes();
    expect(listerSauvegardes()).toHaveLength(10);
    expect(mockFiles.has(`${DOSSIER}ferme-backup-2026-09-01.json`)).toBe(false);
    expect(mockFiles.has(`${DOSSIER}notes.txt`)).toBe(true);
  });
});

it('never throws while tidying up, even when the folder cannot be read', async () => {
  await ecrireSauvegarde('ferme-backup-2026-09-28.json', 'x');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const { Directory } = jest.requireMock('expo-file-system');
  const list = jest.spyOn(Directory.prototype, 'list').mockImplementation(() => {
    throw new Error('illisible');
  });
  expect(() => supprimerAnciennes()).not.toThrow();
  expect(warn).toHaveBeenCalled();
  list.mockRestore();
  warn.mockRestore();
});

describe('lireFichier / choisirFichier', () => {
  it('reads a file, and refuses one too big to be a backup', async () => {
    mockFiles.set('file:///cache/a.json', '{"format":"x"}');
    expect(await lireFichier('file:///cache/a.json')).toBe('{"format":"x"}');
    mockFiles.set('file:///cache/video.mp4', new Uint8Array(21 * 1024 * 1024));
    await expect(lireFichier('file:///cache/video.mp4')).rejects.toThrow('trop gros');
  });

  it('opens the picker on any file type and gives back the file picked', async () => {
    const picker = DocumentPicker.getDocumentAsync as jest.Mock;
    picker.mockResolvedValueOnce({ canceled: true, assets: null });
    expect(await choisirFichier()).toBeNull();
    picker.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/b.json', name: 'ferme-backup-2026-09-28.json', size: 1200 }] });
    expect(await choisirFichier()).toEqual({ uri: 'file:///cache/b.json', nom: 'ferme-backup-2026-09-28.json' });
    expect(picker).toHaveBeenLastCalledWith(expect.objectContaining({ type: '*/*', copyToCacheDirectory: true }));
  });
});

it('writes an export file in the cache', () => {
  const uri = ecrireExport('caisses-2026-09-28.xlsx', new Uint8Array([80, 75]));
  expect(uri).toBe('file:///cache/exports/caisses-2026-09-28.xlsx');
  expect(mockFiles.get(uri)).toEqual(new Uint8Array([80, 75]));
});
