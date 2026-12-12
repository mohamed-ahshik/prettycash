import 'fake-indexeddb/auto';
import { webPhotoStore } from '../webPhotoStore';

const blob = (text: string) => new Blob([text], { type: 'image/jpeg' });

beforeEach(async () => {
  await webPhotoStore.clear('user-1');
  await webPhotoStore.clear('user-2');
});

it('round-trips a blob through the per-user store', async () => {
  await webPhotoStore.put('user-1', 'session/c1.jpg', blob('one'));

  const stored = await webPhotoStore.get('user-1', 'session/c1.jpg');
  expect(stored).not.toBeNull();
  expect(stored).toBeTruthy();
  expect(await webPhotoStore.list('user-1')).toEqual(['session/c1.jpg']);
});

it('isolates users', async () => {
  await webPhotoStore.put('user-1', 'c1.jpg', blob('one'));
  await webPhotoStore.put('user-2', 'c2.jpg', blob('two'));

  expect(await webPhotoStore.list('user-1')).toEqual(['c1.jpg']);
  expect(await webPhotoStore.list('user-2')).toEqual(['c2.jpg']);
});

it('removes one file and clears one user', async () => {
  await webPhotoStore.put('user-1', 'a.jpg', blob('a'));
  await webPhotoStore.put('user-1', 'b.jpg', blob('b'));

  await webPhotoStore.remove('user-1', 'a.jpg');
  expect(await webPhotoStore.list('user-1')).toEqual(['b.jpg']);

  await webPhotoStore.clear('user-1');
  expect(await webPhotoStore.list('user-1')).toEqual([]);
});

it('returns null for a missing blob', async () => {
  expect(await webPhotoStore.get('user-1', 'missing.jpg')).toBeNull();
});

it('reports availability when indexedDB is present', async () => {
  expect(await webPhotoStore.isAvailable()).toBe(true);
});
