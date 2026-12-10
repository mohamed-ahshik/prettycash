import { supabase } from '../../lib/supabase';
import { DeletionRequest } from '../../types/deletion';

type DeletionAction = 'request' | 'cancel' | 'delete-now';

function mapDeletionRequestRow(row: any): DeletionRequest {
  return {
    userId: row.user_id,
    requestedAt: row.requested_at,
    purgeAfter: row.purge_after,
    requestedVia: row.requested_via,
    status: row.status,
  };
}

async function invokeDeletion<T>(action: DeletionAction): Promise<T> {
  const { data, error } = await supabase.functions.invoke('delete-account', {
    body: { action },
  });

  if (error) {
    let detail: unknown;
    try {
      const body = await error.context?.json?.();
      detail = body?.error;
    } catch {
      detail = undefined;
    }
    throw new Error(
      typeof detail === 'string' && detail
        ? detail
        : error.message || 'deletion request failed',
    );
  }

  return data as T;
}

export async function getDeletionRequest(): Promise<DeletionRequest | null> {
  const { data, error } = await supabase
    .from('deletion_requests')
    .select('user_id, requested_at, purge_after, requested_via, status')
    .eq('status', 'pending')
    .maybeSingle();

  if (error) throw error;
  return data ? mapDeletionRequestRow(data) : null;
}

export async function requestDeletion(): Promise<{ purgeAfter: string }> {
  const data = await invokeDeletion<{ purgeAfter?: unknown }>('request');
  const purgeAfter = data?.purgeAfter;

  if (typeof purgeAfter !== 'string' || !purgeAfter) {
    throw new Error('deletion request did not return a purge date');
  }

  return { purgeAfter };
}

export async function cancelDeletion(): Promise<void> {
  await invokeDeletion('cancel');
}

export async function deleteAccountNow(): Promise<void> {
  await invokeDeletion('delete-now');
}
