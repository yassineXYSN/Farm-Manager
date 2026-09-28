import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

// Receipt photos. The picker hands back a file in the cache, which the system
// may clear: a photo is copied into the app's documents folder only when its
// entry is saved (persistPhoto), and deleted only after the entry that used it
// is gone from the database (deletePhotos).

const photosDir = () => new Directory(Paths.document, 'photos');

/** URI prefix of the app's photos folder, always ending with "/". */
const photosPrefix = () => {
  const uri = photosDir().uri;
  return uri.endsWith('/') ? uri : `${uri}/`;
};

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };

/** Opens the camera or the gallery; the picked image's cache URI, or null if cancelled or refused. */
export async function pickPhoto(source: 'camera' | 'galerie'): Promise<string | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Appareil photo',
        "L'application n'a pas accès à l'appareil photo. Autorisez-le dans les réglages du téléphone.",
      );
      return null;
    }
  }
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS)
      : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  if (result.canceled) {
    return null;
  }
  return result.assets[0]?.uri ?? null;
}

/** Copies a picked photo into the app's photos folder and returns its new URI. */
export async function persistPhoto(cacheUri: string): Promise<string> {
  const dir = photosDir();
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  const source = new File(cacheUri);
  const extension = source.extension ? `.${source.extension.replace(/^\./, '')}` : '.jpg';
  const target = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${extension}`);
  await source.copy(target);
  return target.uri;
}

/**
 * Best effort: a file already gone is skipped, and a file outside the app's
 * photos folder (a gallery original) is never touched.
 */
export function deletePhotos(uris: string[]): void {
  const prefix = photosPrefix();
  for (const uri of uris) {
    if (!uri.startsWith(prefix)) {
      continue;
    }
    try {
      const file = new File(uri);
      if (file.exists) {
        file.delete();
      }
    } catch (error) {
      console.warn(`Photo non supprimée : ${uri}`, error);
    }
  }
}

/**
 * Whether an entry's photo or document is on this phone. After a restore on
 * another phone (Phase 8) the entry keeps its reference, but backups carry
 * no photos. In doubt (a URI the file system cannot read), true: never hide
 * a photo that is there.
 */
export function documentPresent(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return true;
  }
}
