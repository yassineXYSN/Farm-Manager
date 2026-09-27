import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

import { deletePhotos, persistPhoto, pickPhoto } from '../photos';

// expo-file-system is native: an in-memory stand-in with the same File /
// Directory / Paths surface. URIs of directories end with "/".
const mockFiles = new Set<string>();
const mockDirs = new Set<string>();

jest.mock('expo-file-system', () => {
  const uriOf = (parts: (string | { uri: string })[], directory: boolean) => {
    const [first, ...rest] = parts.map((part) => (typeof part === 'string' ? part : part.uri));
    const joined = rest.reduce((uri, part) => `${uri.replace(/\/$/, '')}/${part}`, first);
    return directory && !joined.endsWith('/') ? `${joined}/` : joined;
  };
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
  }
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = uriOf(parts, false);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get extension() {
      return /\.[^./]+$/.exec(this.uri)?.[0] ?? '';
    }
    async copy(destination: File) {
      const folder = destination.uri.slice(0, destination.uri.lastIndexOf('/') + 1);
      if (!mockFiles.has(this.uri) || !mockDirs.has(folder)) {
        throw new Error(`copy failed: ${this.uri} → ${destination.uri}`);
      }
      mockFiles.add(destination.uri);
    }
    delete() {
      if (!mockFiles.delete(this.uri)) {
        throw new Error(`no such file ${this.uri}`);
      }
    }
  }
  return { Directory, File, Paths: { document: new Directory('file:///docs') } };
});

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;

beforeEach(() => {
  mockFiles.clear();
  mockDirs.clear();
  mockDirs.add('file:///docs/');
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('persistPhoto', () => {
  it('copies a picked photo into the photos folder under a new name, creating the folder on first use', async () => {
    mockFiles.add('file:///cache/ImagePicker/abc.jpg');

    const uri = await persistPhoto('file:///cache/ImagePicker/abc.jpg');

    expect(uri).toMatch(/^file:\/\/\/docs\/photos\/\d+-[a-z0-9]+\.jpg$/);
    expect(mockFiles.has(uri)).toBe(true);
  });

  it('gives two photos picked in the same instant different names', async () => {
    mockFiles.add('file:///cache/a.jpg');

    const first = await persistPhoto('file:///cache/a.jpg');
    const second = await persistPhoto('file:///cache/a.jpg');

    expect(first).not.toBe(second);
  });

  it('defaults to .jpg when the picked file has no extension', async () => {
    mockFiles.add('file:///cache/picked');

    expect(await persistPhoto('file:///cache/picked')).toMatch(/\.jpg$/);
  });
});

describe('deletePhotos', () => {
  it('deletes the photos of the app, skipping files already gone', () => {
    mockFiles.add('file:///docs/photos/a.jpg');

    expect(() => deletePhotos(['file:///docs/photos/a.jpg', 'file:///docs/photos/missing.jpg'])).not.toThrow();
    expect(mockFiles.has('file:///docs/photos/a.jpg')).toBe(false);
  });

  it('never deletes a file outside its photos folder, such as a gallery original', () => {
    mockFiles.add('file:///storage/DCIM/original.jpg');
    mockFiles.add('file:///docs/photos-old/x.jpg');

    deletePhotos(['file:///storage/DCIM/original.jpg', 'file:///docs/photos-old/x.jpg']);

    expect(mockFiles.has('file:///storage/DCIM/original.jpg')).toBe(true);
    expect(mockFiles.has('file:///docs/photos-old/x.jpg')).toBe(true);
  });
});

describe('pickPhoto', () => {
  it('returns the picked image from the gallery', async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/p.jpg' }] } as never);

    expect(await pickPhoto('galerie')).toBe('file:///cache/p.jpg');
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith({ mediaTypes: ['images'], quality: 0.6 });
  });

  it('returns null when the picker is cancelled', async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });

    expect(await pickPhoto('galerie')).toBeNull();
  });

  it('asks for the camera, then takes the photo', async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true } as never);
    picker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/c.jpg' }] } as never);

    expect(await pickPhoto('camera')).toBe('file:///cache/c.jpg');
  });

  it('explains and returns null when the camera is refused', async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false } as never);

    expect(await pickPhoto('camera')).toBeNull();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Appareil photo', expect.stringContaining('réglages'));
  });
});
