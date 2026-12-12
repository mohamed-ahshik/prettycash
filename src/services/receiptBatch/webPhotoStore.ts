const DB_NAME = 'prettycash-receipt-batch';
const DB_VERSION = 1;
const STORE = 'files';

interface WebPhotoRecord {
  key: string;
  blob: Blob;
  mimeType: 'image/jpeg';
  updatedAt: number;
}

export interface WebPhotoStore {
  isAvailable(): Promise<boolean>;
  put(userId: string, fileName: string, blob: Blob): Promise<void>;
  get(userId: string, fileName: string): Promise<Blob | null>;
  remove(userId: string, fileName: string): Promise<void>;
  list(userId: string): Promise<string[]>;
  clear(userId: string): Promise<void>;
  previewUri(userId: string, fileName: string): Promise<string | null>;
}

let databasePromise: Promise<IDBDatabase> | null = null;
let availabilityPromise: Promise<boolean> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable'));
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = null;
        availabilityPromise = null;
      };
      resolve(database);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error ?? new Error('Could not open IndexedDB'));
    };
    request.onblocked = () => {
      databasePromise = null;
      reject(new Error('IndexedDB upgrade blocked'));
    };
  });

  return databasePromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction failed'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function fullKey(userId: string, fileName: string): string {
  return `${userId}/${fileName}`;
}

function relativeName(userId: string, key: string | IDBValidKey): string | null {
  if (typeof key !== 'string') return null;
  const prefix = `${userId}/`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

async function rawKeys(userId: string): Promise<string[]> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE, 'readonly');
  const request = transaction.objectStore(STORE).getAllKeys();
  const keys = await requestResult<IDBValidKey[]>(request);
  return keys
    .map((key) => relativeName(userId, key))
    .filter((key): key is string => key !== null);
}

class BrowserPhotoStore implements WebPhotoStore {
  isAvailable(): Promise<boolean> {
    if (availabilityPromise) return availabilityPromise;
    availabilityPromise = openDatabase()
      .then(() => true)
      .catch(() => false);
    return availabilityPromise;
  }

  async put(userId: string, fileName: string, blob: Blob): Promise<void> {
    const database = await openDatabase();
    const transaction = database.transaction(STORE, 'readwrite');
    const record: WebPhotoRecord = {
      key: fullKey(userId, fileName),
      blob,
      mimeType: 'image/jpeg',
      updatedAt: Date.now(),
    };
    transaction.objectStore(STORE).put(record);
    await transactionDone(transaction);
  }

  async get(userId: string, fileName: string): Promise<Blob | null> {
    const database = await openDatabase();
    const transaction = database.transaction(STORE, 'readonly');
    const request = transaction.objectStore(STORE).get(fullKey(userId, fileName));
    const record = await requestResult<WebPhotoRecord | undefined>(request);
    return record?.blob ?? null;
  }

  async remove(userId: string, fileName: string): Promise<void> {
    const database = await openDatabase();
    const transaction = database.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).delete(fullKey(userId, fileName));
    await transactionDone(transaction);
  }

  list(userId: string): Promise<string[]> {
    return rawKeys(userId);
  }

  async clear(userId: string): Promise<void> {
    const keys = await rawKeys(userId);
    if (keys.length === 0) return;
    const database = await openDatabase();
    const transaction = database.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    for (const key of keys) store.delete(fullKey(userId, key));
    await transactionDone(transaction);
  }

  async previewUri(userId: string, fileName: string): Promise<string | null> {
    try {
      const blob = await this.get(userId, fileName);
      return blob ? URL.createObjectURL(blob) : null;
    } catch {
      return null;
    }
  }
}

export const webPhotoStore: WebPhotoStore = new BrowserPhotoStore();
