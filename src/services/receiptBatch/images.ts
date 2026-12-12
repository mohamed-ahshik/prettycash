import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import type { BatchItem, PreparedImage } from './types';
import { webPhotoStore } from './webPhotoStore';

const RESIZE = 1600;
const JPEG_QUALITY = 0.7;

function isWeb(): boolean {
  return Platform.OS === 'web';
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the receipt image.'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Could not read the receipt image.'));
        return;
      }
      resolve(result.split(',')[1] ?? '');
    };
    reader.readAsDataURL(blob);
  });
}

function userDirectory(userId: string): Directory {
  return new Directory(Paths.document, 'receipts', userId);
}

function sessionDirectory(userId: string): Directory {
  return new Directory(userDirectory(userId), 'session');
}

function ensureDirectories(userId: string): void {
  sessionDirectory(userId).create({ intermediates: true, idempotent: true });
}

function finalName(captureId: string): string {
  return `${captureId}.jpg`;
}

function sessionName(captureId: string): string {
  return `session/${captureId}.jpg`;
}

export function resolveFile(userId: string, fileName: string): File {
  const parts = fileName.split('/').filter(Boolean);
  const directory = parts[0] === 'session' ? sessionDirectory(userId) : userDirectory(userId);
  return new File(directory, ...parts.slice(parts[0] === 'session' ? 1 : 0));
}

export async function prepareImage(
  userId: string,
  captureId: string,
  uri: string,
): Promise<PreparedImage> {
  if (isWeb()) {
    const context = ImageManipulator.manipulate(uri, {
      maxWidth: RESIZE,
      maxHeight: RESIZE,
    });
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: JPEG_QUALITY,
      format: SaveFormat.JPEG,
    });
    try {
      const response = await fetch(saved.uri);
      const blob = await response.blob();
      await webPhotoStore.put(userId, sessionName(captureId), blob);
    } finally {
      try {
        URL.revokeObjectURL(saved.uri);
      } catch {}
    }
    return { fileName: sessionName(captureId), mimeType: 'image/jpeg' };
  }

  ensureDirectories(userId);

  const context = ImageManipulator.manipulate(uri, {
    maxWidth: RESIZE,
    maxHeight: RESIZE,
  });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    compress: JPEG_QUALITY,
    format: SaveFormat.JPEG,
  });

  const temporary = new File(saved.uri);
  const target = new File(sessionDirectory(userId), `${captureId}.jpg`);
  try {
    await temporary.copy(target, { overwrite: true });
  } finally {
    try {
      if (temporary.exists) temporary.delete();
    } catch {
      // A leftover cache file is cleaned by the OS.
    }
  }

  return { fileName: sessionName(captureId), mimeType: 'image/jpeg' };
}

export async function moveToFinal(
  userId: string,
  captureId: string,
): Promise<PreparedImage> {
  if (isWeb()) {
    const source = await webPhotoStore.get(userId, sessionName(captureId));
    if (!source) throw new Error('PHOTO_MISSING');
    await webPhotoStore.put(userId, finalName(captureId), source);
    await webPhotoStore.remove(userId, sessionName(captureId));
    return { fileName: finalName(captureId), mimeType: 'image/jpeg' };
  }

  ensureDirectories(userId);
  const source = new File(sessionDirectory(userId), `${captureId}.jpg`);
  if (!source.exists) throw new Error('PHOTO_MISSING');
  const target = new File(userDirectory(userId), finalName(captureId));
  await source.move(target, { overwrite: true });
  return { fileName: finalName(captureId), mimeType: 'image/jpeg' };
}

export async function deleteFile(userId: string, fileName: string): Promise<void> {
  if (isWeb()) {
    try {
      await webPhotoStore.remove(userId, fileName);
    } catch {
      // Removing a draft must not fail because its file is already gone.
    }
    return;
  }
  try {
    const file = resolveFile(userId, fileName);
    if (file.exists) file.delete();
  } catch {
    // Removing a draft must not fail because its file is already gone.
  }
}

export async function clearUserFiles(userId: string): Promise<void> {
  if (isWeb()) {
    try {
      await webPhotoStore.clear(userId);
    } catch {
      // A failed browser cleanup still leaves the next session isolated.
    }
    return;
  }
  try {
    const directory = userDirectory(userId);
    if (directory.exists) directory.delete();
  } catch {
    // A missing or partially deleted directory is already purged.
  }
}

export async function readImageBase64(
  userId: string,
  fileName: string,
): Promise<{ base64: string; mimeType: 'image/jpeg' }> {
  if (isWeb()) {
    const blob = await webPhotoStore.get(userId, fileName);
    if (!blob) throw new Error('PHOTO_MISSING');
    return { base64: await blobToBase64(blob), mimeType: 'image/jpeg' };
  }
  const file = resolveFile(userId, fileName);
  if (!file.exists) throw new Error('PHOTO_MISSING');
  return { base64: await file.base64(), mimeType: 'image/jpeg' };
}

export interface ReconciliationFiles {
  existsFinal(captureId: string): boolean;
  existsSession(captureId: string): boolean;
  moveSessionToFinal(captureId: string): Promise<void>;
  deleteSession(captureId: string): void | Promise<void>;
  deleteFinal(captureId: string): void | Promise<void>;
  listSessionIds(): string[];
  listFinalIds(): string[];
}

export async function reconcileItems(
  items: BatchItem[],
  files: ReconciliationFiles,
): Promise<BatchItem[]> {
  const now = Date.now();
  const next: BatchItem[] = [];

  for (const item of items) {
    const captureId = item.captureId;
    if (files.existsFinal(captureId)) {
      next.push({
        ...item,
        localFileName: finalName(captureId),
        updatedAt: item.localFileName === finalName(captureId) ? item.updatedAt : now,
      });
      continue;
    }

    if (files.existsSession(captureId)) {
      await files.moveSessionToFinal(captureId);
      const photoMissing = item.error?.code === 'PHOTO_MISSING';
      next.push({
        ...item,
        localFileName: finalName(captureId),
        status: photoMissing ? 'queued' : item.status,
        error: photoMissing ? undefined : item.error,
        updatedAt: now,
      });
      continue;
    }

    next.push({
      ...item,
      status: 'failed',
      error: {
        code: 'PHOTO_MISSING',
        message: 'The receipt photo is missing. Retake or remove it.',
        retryable: false,
      },
      updatedAt: now,
    });
  }

  const referenced = new Set(next.map((item) => item.captureId));
  await Promise.all(
    files
      .listSessionIds()
      .filter((captureId) => !referenced.has(captureId))
      .map((captureId) => files.deleteSession(captureId)),
  );
  await Promise.all(
    files
      .listFinalIds()
      .filter((captureId) => !referenced.has(captureId))
      .map((captureId) => files.deleteFinal(captureId)),
  );

  return next;
}

export async function reconcile(userId: string, items: BatchItem[]): Promise<BatchItem[]> {
  if (isWeb()) {
    const fileNames = new Set(await webPhotoStore.list(userId));
    const files: ReconciliationFiles = {
      existsFinal: (captureId) => fileNames.has(finalName(captureId)),
      existsSession: (captureId) => fileNames.has(sessionName(captureId)),
      moveSessionToFinal: async (captureId) => {
        const blob = await webPhotoStore.get(userId, sessionName(captureId));
        if (!blob) throw new Error('PHOTO_MISSING');
        await webPhotoStore.put(userId, finalName(captureId), blob);
        await webPhotoStore.remove(userId, sessionName(captureId));
        fileNames.delete(sessionName(captureId));
        fileNames.add(finalName(captureId));
      },
      deleteSession: async (captureId) => {
        await webPhotoStore.remove(userId, sessionName(captureId));
        fileNames.delete(sessionName(captureId));
      },
      deleteFinal: async (captureId) => {
        await webPhotoStore.remove(userId, finalName(captureId));
        fileNames.delete(finalName(captureId));
      },
      listSessionIds: () =>
        Array.from(fileNames)
          .filter((name) => name.startsWith('session/'))
          .map((name) => name.slice('session/'.length).replace(/\.jpg$/i, '')),
      listFinalIds: () =>
        Array.from(fileNames)
          .filter((name) => !name.startsWith('session/'))
          .map((name) => name.replace(/\.jpg$/i, '')),
    };
    return reconcileItems(items, files);
  }

  ensureDirectories(userId);
  const userDir = userDirectory(userId);
  const sessionDir = sessionDirectory(userId);

  const files: ReconciliationFiles = {
    existsFinal: (captureId) => new File(userDir, finalName(captureId)).exists,
    existsSession: (captureId) => new File(sessionDir, `${captureId}.jpg`).exists,
    moveSessionToFinal: async (captureId) => {
      await moveToFinal(userId, captureId);
    },
    deleteSession: (captureId) => {
      try {
        const file = new File(sessionDir, `${captureId}.jpg`);
        if (file.exists) file.delete();
      } catch {}
    },
    deleteFinal: (captureId) => {
      try {
        const file = new File(userDir, finalName(captureId));
        if (file.exists) file.delete();
      } catch {}
    },
    listSessionIds: () =>
      sessionDir
        .list()
        .filter((entry): entry is File => entry instanceof File)
        .map((entry) => entry.name.replace(/\.jpg$/i, '')),
    listFinalIds: () =>
      userDir
        .list()
        .filter((entry): entry is File => entry instanceof File)
        .map((entry) => entry.name.replace(/\.jpg$/i, '')),
  };

  return reconcileItems(items, files);
}
