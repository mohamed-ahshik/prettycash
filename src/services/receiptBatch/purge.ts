import { deleteReceipt } from '../../data/repositories/storageRepo';
import { clearUserFiles, deleteFile } from './images';
import { receiptBatchStore } from './store';

const purgingUsers = new Set<string>();

export function activateReceiptBatchUser(userId: string): void {
  purgingUsers.delete(userId);
}

export function isReceiptBatchUserPurging(userId: string): boolean {
  return purgingUsers.has(userId);
}

/**
 * Deletes every local draft and the remote object uploaded by a failed
 * confirm for one owner. Confirmed transactions keep their remote receipts.
 */
export async function purgeReceiptBatchUser(userId: string): Promise<void> {
  // Stop any in-flight worker before its next save can recreate the queue.
  purgingUsers.add(userId);
  let items: Awaited<ReturnType<typeof receiptBatchStore.load>> = [];
  try {
    items = await receiptBatchStore.load(userId);
  } catch {
    items = [];
  }

  await receiptBatchStore.clear(userId).catch(() => {});
  await clearUserFiles(userId);

  await Promise.all(
    items.flatMap((item) => {
      const removals: Promise<unknown>[] = [deleteFile(userId, item.localFileName)];
      if (item.receiptPath) {
        removals.push(deleteReceipt(item.receiptPath).catch(() => {}));
      }
      return removals;
    }),
  );
}
