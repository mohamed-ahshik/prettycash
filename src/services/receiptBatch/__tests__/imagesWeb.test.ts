import { Platform } from 'react-native';

jest.mock('../webPhotoStore', () => ({
  webPhotoStore: {
    isAvailable: jest.fn(),
    list: jest.fn(),
    get: jest.fn(),
    put: jest.fn(),
    remove: jest.fn(),
    clear: jest.fn(),
    previewUri: jest.fn(),
  },
}));

import { reconcile } from '../images';
import { webPhotoStore } from '../webPhotoStore';
import type { BatchItem } from '../types';

const store = webPhotoStore as unknown as {
  list: jest.Mock;
  get: jest.Mock;
  put: jest.Mock;
  remove: jest.Mock;
  clear: jest.Mock;
};

const item = (captureId: string, overrides: Partial<BatchItem> = {}): BatchItem => ({
  captureId,
  ownerId: 'user-1',
  localFileName: `session/${captureId}.jpg`,
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'queued',
  requestId: `r-${captureId}`,
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  (Platform as unknown as { OS: string }).OS = 'web';
});

afterEach(() => {
  (Platform as unknown as { OS: string }).OS = 'ios';
});

it('promotes a session-only item to the final key', async () => {
  store.list.mockResolvedValue(['session/c1.jpg']);
  store.get.mockResolvedValue(new Blob(['one'], { type: 'image/jpeg' }));

  const result = await reconcile('user-1', [item('c1')]);

  expect(result[0].localFileName).toBe('c1.jpg');
  expect(store.put).toHaveBeenCalledWith('user-1', 'c1.jpg', expect.any(Blob));
  expect(store.remove).toHaveBeenCalledWith('user-1', 'session/c1.jpg');
});

it('keeps an item whose final blob exists', async () => {
  store.list.mockResolvedValue(['c1.jpg']);

  const result = await reconcile('user-1', [item('c1', { localFileName: 'c1.jpg' })]);

  expect(result[0].localFileName).toBe('c1.jpg');
  expect(store.put).not.toHaveBeenCalled();
});

it('marks a missing pair PHOTO_MISSING and deletes unreferenced blobs', async () => {
  store.list.mockResolvedValue(['session/orphan.jpg']);

  const result = await reconcile('user-1', [item('c1'), item('c2', { localFileName: 'c2.jpg' })]);

  expect(result[0]).toMatchObject({
    status: 'failed',
    error: { code: 'PHOTO_MISSING' },
  });
  expect(result[1]).toMatchObject({
    status: 'failed',
    error: { code: 'PHOTO_MISSING' },
  });
  expect(store.remove).toHaveBeenCalledWith('user-1', 'session/orphan.jpg');
});
