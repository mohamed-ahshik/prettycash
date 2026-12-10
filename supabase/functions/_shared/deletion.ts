export type DeletionAdmin = {
  from: (table: string) => any;
  storage: { from: (bucket: string) => any };
  auth: {
    admin: {
      deleteUser: (id: string) => Promise<{ error: { status?: number; message: string } | null }>;
    };
  };
};

const PAGE_SIZE = 1000;

export function isDueForPurge(purgeAfter: string, now: Date): boolean {
  return Date.parse(purgeAfter) <= now.getTime();
}

export function receiptPaths(userId: string, names: string[]): string[] {
  return names.map((name) => `${userId}/${name}`);
}

export async function listReceiptJobIds(admin: DeletionAdmin, userId: string): Promise<string[]> {
  const ids: string[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await admin
      .from('receipt_jobs')
      .select('id')
      .eq('user_id', userId)
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;

    for (const row of data ?? []) {
      ids.push(row.id);
    }

    if ((data ?? []).length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return ids;
}

export async function deleteReceiptJobs(admin: DeletionAdmin, userId: string): Promise<void> {
  const { error } = await admin.from('receipt_jobs').delete().eq('user_id', userId);

  if (error) throw error;
}

export async function deleteReceipts(admin: DeletionAdmin, userId: string): Promise<void> {
  while (true) {
    const { data, error } = await admin.storage.from('receipts').list(userId, { limit: PAGE_SIZE });

    if (error) throw error;

    const entries = (data ?? []).filter((entry: { id: string | null; name: string }) => entry.id !== null);
    if (entries.length === 0) break;

    const { error: removeError } = await admin.storage
      .from('receipts')
      .remove(receiptPaths(userId, entries.map((entry: { name: string }) => entry.name)));

    if (removeError) throw removeError;

    if ((data ?? []).length < PAGE_SIZE) break;
  }
}

export async function purgeUser(
  admin: DeletionAdmin,
  userId: string,
  deps: { deletePostHogPersons: (ids: string[]) => Promise<unknown> },
): Promise<void> {
  const jobIds = await listReceiptJobIds(admin, userId);

  await deps.deletePostHogPersons([userId, ...jobIds]);
  await deleteReceiptJobs(admin, userId);
  await deleteReceipts(admin, userId);

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    const missing = error.status === 404 || /not found/i.test(error.message);
    if (!missing) throw error;
  }
}
