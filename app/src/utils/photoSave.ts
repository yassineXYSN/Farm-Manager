import { deletePhotos, persistPhoto } from './photos';

/**
 * Writes an entry together with its photo. A newly picked photo is copied
 * into the photos folder before the write and removed again if the write
 * fails; the photo it replaces (or that was removed) is deleted only once the
 * entry no longer points to it. So a failure can orphan a file, never lose
 * the photo of a surviving entry.
 *
 * @param picked the photo on the form: the entry's current one, a freshly
 *   picked cache URI, or null.
 * @param previous the photo the entry had when the form opened.
 * @param write saves the entry with the given (persisted) photo URI.
 */
export async function saveWithPhoto<T>(
  picked: string | null,
  previous: string | null,
  write: (photoUri: string | null) => Promise<T>,
): Promise<T> {
  const isNewPhoto = picked !== null && picked !== previous;
  const photoUri = isNewPhoto ? await persistPhoto(picked) : picked;
  let result: T;
  try {
    result = await write(photoUri);
  } catch (error) {
    if (isNewPhoto && photoUri) {
      deletePhotos([photoUri]);
    }
    throw error;
  }
  if (previous && previous !== photoUri) {
    deletePhotos([previous]);
  }
  return result;
}
