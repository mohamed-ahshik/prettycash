import { deleteReceipt } from '../../data/repositories/storageRepo';
import { clearUserFiles, deleteFile } from './images';
import { receiptBatchStore } from './store';

/**
 * Deletes every local draft and the remote object uploaded by a failed
 * confirm for one owner. Confirmed transactions keep their remote receipts.
 */
export async function purgeReceiptBatchUser(userId: string): Promise<void> {
  let items: Awaited<ReturnType<typeof receiptBatchStore.load>> = [];
  try {
    items = await receiptBatchStore.load(userId);
  } catch {
    items = [];
  }

  await receiptBatchStore.clear(userId).catch(() => {});
  clearUserFiles(userId);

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
