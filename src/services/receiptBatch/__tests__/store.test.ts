import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  assertOwner,
  OwnerMismatchError,
  ReceiptBatchStore,
} from '../store';
import type { BatchItem, SessionCapture } from '../types';

const item = (captureId: string, ownerId = 'user-1'): BatchItem => ({
  captureId,
  ownerId,
  localFileName: `${captureId}.jpg`,
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'queued',
  requestId: `request-${captureId}`,
});

const capture = (captureId: string): SessionCapture => ({
  captureId,
  fileName: `session/${captureId}.jpg`,
  mimeType: 'image/jpeg',
  createdAt: 1,
});

beforeEach(async () => {
  await AsyncStorage.clear();
});

it('saves and loads an item through the per-user index', async () => {
  const store = new ReceiptBatchStore();

  await store.saveItem('user-1', item('c1'));

  expect(await store.load('user-1')).toEqual([item('c1')]);
});

it('keeps both items when two saves race', async () => {
  const store = new ReceiptBatchStore();

  await Promise.all([
    store.saveItem('user-1', item('c1')),
    store.saveItem('user-1', item('c2')),
  ]);

  expect((await store.load('user-1')).map((entry) => entry.captureId).sort()).toEqual([
    'c1',
    'c2',
  ]);
});

it('clears only the target user', async () => {
  const store = new ReceiptBatchStore();
  await store.saveItem('user-1', item('c1'));
  await store.saveItem('user-2', item('c2', 'user-2'));

  await store.clear('user-1');

  expect(await store.load('user-1')).toEqual([]);
  expect((await store.load('user-2')).map((entry) => entry.captureId)).toEqual(['c2']);
});

it('round-trips the capture session and clears it', async () => {
  const store = new ReceiptBatchStore();
  await store.saveSession('user-1', [capture('c1')]);

  expect(await store.loadSession('user-1')).toEqual([capture('c1')]);

  await store.clearSession('user-1');

  expect(await store.loadSession('user-1')).toEqual([]);
});

it('rejects an item owned by another user', () => {
  expect(() => assertOwner(item('c1', 'user-2'), 'user-1')).toThrow(OwnerMismatchError);
});

it('recovers an item written before its index entry', async () => {
  const store = new ReceiptBatchStore();
  await AsyncStorage.setItem(
    '@prettycash/receiptBatch/v1/user-1/item/c1',
    JSON.stringify(item('c1')),
  );

  expect((await store.load('user-1')).map((entry) => entry.captureId)).toEqual(['c1']);
  expect(
    JSON.parse(
      (await AsyncStorage.getItem('@prettycash/receiptBatch/v1/user-1/index')) ?? '{}',
    ).captureIds,
  ).toEqual(['c1']);
});
