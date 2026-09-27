import { saveWithPhoto } from '../photoSave';
import { deletePhotos, persistPhoto } from '../photos';

// The photo files themselves are native: faked here, the order of operations is what is tested.
jest.mock('../photos', () => ({
  persistPhoto: jest.fn(async (uri: string) => `file:///docs/photos/${uri.split('/').pop()}`),
  deletePhotos: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe('saveWithPhoto', () => {
  it('copies a newly picked photo and writes the entry with the copy', async () => {
    const write = jest.fn(async (photoUri: string | null) => photoUri);

    await expect(saveWithPhoto('file:///cache/new.jpg', null, write)).resolves.toBe('file:///docs/photos/new.jpg');

    expect(write).toHaveBeenCalledWith('file:///docs/photos/new.jpg');
    expect(deletePhotos).not.toHaveBeenCalled();
  });

  it('neither copies nor deletes a photo that did not change', async () => {
    const write = jest.fn(async () => 1);

    await saveWithPhoto('file:///docs/photos/p.jpg', 'file:///docs/photos/p.jpg', write);

    expect(write).toHaveBeenCalledWith('file:///docs/photos/p.jpg');
    expect(persistPhoto).not.toHaveBeenCalled();
    expect(deletePhotos).not.toHaveBeenCalled();
  });

  it('deletes the replaced or removed photo, only after the entry is written', async () => {
    const order: string[] = [];
    jest.mocked(deletePhotos).mockImplementation((uris) => order.push(`delete ${uris.join()}`));
    const write = jest.fn(async () => {
      order.push('write');
    });

    await saveWithPhoto(null, 'file:///docs/photos/old.jpg', write);

    expect(order).toEqual(['write', 'delete file:///docs/photos/old.jpg']);
  });

  it('removes the copy and keeps the previous photo when the write fails', async () => {
    const write = jest.fn(async () => {
      throw new Error('disk full');
    });

    await expect(saveWithPhoto('file:///cache/new.jpg', 'file:///docs/photos/old.jpg', write)).rejects.toThrow('disk full');

    expect(deletePhotos).toHaveBeenCalledTimes(1);
    expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/new.jpg']);
  });
});
