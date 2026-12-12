import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { createId } from '../../utils/ids';
import { deleteFile, prepareImage } from './images';
import { receiptBatchStore } from './store';
import type { SessionCapture } from './types';

export const MAX_BATCH_SIZE = 10;

function compatible(): ImagePicker.UIImagePickerPreferredAssetRepresentationMode {
  return ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible;
}

function preferredAssetOption(): Pick<
  ImagePicker.ImagePickerOptions,
  'preferredAssetRepresentationMode'
> | Record<string, never> {
  return Platform.OS === 'web'
    ? {}
    : { preferredAssetRepresentationMode: compatible() };
}

export async function pickCameraCapture(userId: string): Promise<SessionCapture | null> {
  const captureId = createId();
  const capture = await pickCameraImageFor(userId, captureId);
  if (!capture) return null;
  const existing = await receiptBatchStore.loadSession(userId);
  await receiptBatchStore.saveSession(userId, [...existing, capture].slice(0, MAX_BATCH_SIZE));
  return capture;
}

export async function pickCameraImageFor(
  userId: string,
  captureId: string,
): Promise<SessionCapture | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 1,
    ...preferredAssetOption(),
  });
  if (result.canceled || !result.assets[0]) return null;

  const capturedAt = Date.now();
  const prepared = await prepareImage(userId, captureId, result.assets[0].uri);
  return {
    captureId,
    fileName: prepared.fileName,
    mimeType: prepared.mimeType,
    createdAt: capturedAt,
  };
}

export async function pickGalleryCaptures(
  userId: string,
  limit: number = MAX_BATCH_SIZE,
): Promise<SessionCapture[]> {
  const existing = await receiptBatchStore.loadSession(userId);
  const remaining = Math.max(0, Math.min(limit, MAX_BATCH_SIZE - existing.length));
  if (remaining === 0) return [];

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: remaining,
    quality: 1,
    ...preferredAssetOption(),
  });
  if (result.canceled) return [];

  const captures: SessionCapture[] = [];
  for (const asset of result.assets.slice(0, remaining)) {
    const captureId = createId();
    const capturedAt = Date.now();
    try {
      const prepared = await prepareImage(userId, captureId, asset.uri);
      captures.push({
        captureId,
        fileName: prepared.fileName,
        mimeType: prepared.mimeType,
        createdAt: capturedAt,
      });
    } catch {
      // Other picked images still proceed.
    }
  }

  if (captures.length) {
    await receiptBatchStore.saveSession(userId, [...existing, ...captures]);
  }
  return captures;
}

export async function discardSessionCaptures(userId: string): Promise<void> {
  const captures = await receiptBatchStore.loadSession(userId);
  await Promise.all(captures.map((capture) => deleteFile(userId, capture.fileName)));
  await receiptBatchStore.clearSession(userId);
}

export async function removeSessionCapture(
  userId: string,
  captureId: string,
): Promise<void> {
  const captures = await receiptBatchStore.loadSession(userId);
  const target = captures.find((capture) => capture.captureId === captureId);
  if (target) await deleteFile(userId, target.fileName);
  await receiptBatchStore.saveSession(
    userId,
    captures.filter((capture) => capture.captureId !== captureId),
  );
}
