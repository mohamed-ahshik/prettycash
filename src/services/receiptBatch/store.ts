import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BatchItem, SessionCapture } from './types';

const BATCH_PREFIX = '@prettycash/receiptBatch/v1';
const SESSION_PREFIX = '@prettycash/receiptCaptureSession/v1';

export class OwnerMismatchError extends Error {
  constructor(expected: string, actual: string) {
    super(`Receipt batch owner mismatch: ${actual} !== ${expected}`);
    this.name = 'OwnerMismatchError';
  }
}

export function assertOwner(item: BatchItem, userId: string): void {
  if (item.ownerId !== userId) throw new OwnerMismatchError(userId, item.ownerId);
}

function indexKey(userId: string): string {
  return `${BATCH_PREFIX}/${userId}/index`;
}

function itemKey(userId: string, captureId: string): string {
  return `${BATCH_PREFIX}/${userId}/item/${captureId}`;
}

function sessionKey(userId: string): string {
  return `${SESSION_PREFIX}/${userId}`;
}

function parse<T>(value: string | null): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export class ReceiptBatchStore {
  private queue: Promise<unknown> = Promise.resolve();

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async readIndex(userId: string): Promise<string[]> {
    const index = parse<{ captureIds?: unknown }>(
      await AsyncStorage.getItem(indexKey(userId)),
    );
    return Array.isArray(index?.captureIds)
      ? index.captureIds.filter((value): value is string => typeof value === 'string')
      : [];
  }

  private async writeIndex(userId: string, captureIds: string[]): Promise<void> {
    await AsyncStorage.setItem(
      indexKey(userId),
      JSON.stringify({ captureIds: Array.from(new Set(captureIds)) }),
    );
  }

  load(userId: string): Promise<BatchItem[]> {
    return this.enqueue(async () => {
      const captureIds = await this.readIndex(userId);
      const itemPrefix = `${BATCH_PREFIX}/${userId}/item/`;
      const allKeys = await AsyncStorage.getAllKeys();
      const orphanKeys = allKeys.filter(
        (key) => key.startsWith(itemPrefix) && !captureIds.includes(key.slice(itemPrefix.length)),
      );
      const keys = [
        ...captureIds.map((captureId) => itemKey(userId, captureId)),
        ...orphanKeys,
      ];
      if (keys.length === 0) return [];

      const pairs = await AsyncStorage.multiGet(keys);
      const items = pairs
        .map(([, value]) => parse<BatchItem>(value))
        .filter((value): value is BatchItem => value !== null && value.ownerId === userId);

      if (orphanKeys.length > 0) {
        const known = new Set(captureIds);
        const rebuilt = [...captureIds];
        for (const item of items) {
          if (!known.has(item.captureId)) {
            rebuilt.push(item.captureId);
            known.add(item.captureId);
          }
        }
        await this.writeIndex(userId, rebuilt);
      }
      return items;
    });
  }

  saveItem(userId: string, item: BatchItem): Promise<void> {
    assertOwner(item, userId);
    return this.enqueue(async () => {
      await AsyncStorage.setItem(itemKey(userId, item.captureId), JSON.stringify(item));
      const captureIds = await this.readIndex(userId);
      if (!captureIds.includes(item.captureId)) {
        await this.writeIndex(userId, [...captureIds, item.captureId]);
      }
    });
  }

  removeItem(userId: string, captureId: string): Promise<void> {
    return this.enqueue(async () => {
      await AsyncStorage.removeItem(itemKey(userId, captureId));
      const captureIds = await this.readIndex(userId);
      await this.writeIndex(
        userId,
        captureIds.filter((value) => value !== captureId),
      );
    });
  }

  clear(userId: string): Promise<void> {
    return this.enqueue(async () => {
      const keys = await AsyncStorage.getAllKeys();
      const prefixes = [`${BATCH_PREFIX}/${userId}/`, `${SESSION_PREFIX}/${userId}`];
      const owned = keys.filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
      if (owned.length) await AsyncStorage.multiRemove(owned);
    });
  }

  loadSession(userId: string): Promise<SessionCapture[]> {
    return this.enqueue(async () => {
      const value = parse<SessionCapture[]>(await AsyncStorage.getItem(sessionKey(userId)));
      return Array.isArray(value) ? value : [];
    });
  }

  saveSession(userId: string, captures: SessionCapture[]): Promise<void> {
    return this.enqueue(() =>
      AsyncStorage.setItem(sessionKey(userId), JSON.stringify(captures)),
    );
  }

  clearSession(userId: string): Promise<void> {
    return this.enqueue(() => AsyncStorage.removeItem(sessionKey(userId)));
  }
}

export const receiptBatchStore = new ReceiptBatchStore();
