import { createClient } from 'npm:@supabase/supabase-js@2';
import { purgeUser } from '../_shared/deletion.ts';
import { deletePostHogPersons } from '../_shared/posthog.ts';

const BATCH_LIMIT = 50;

Deno.serve(async (request) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || request.headers.get('x-cron-secret') !== cronSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  const { data: rows, error: selectError } = await admin
    .from('deletion_requests')
    .select('user_id')
    .eq('status', 'pending')
    .lte('purge_after', new Date().toISOString())
    .order('purge_after', { ascending: true })
    .limit(BATCH_LIMIT);

  if (selectError) {
    console.error('purge-deletion-requests: failed to select due rows', selectError);
    return Response.json({ purged: 0, failed: 0 }, { status: 500 });
  }

  let purged = 0;
  let failed = 0;

  for (const row of (rows ?? []) as { user_id: string }[]) {
    try {
      await purgeUser(admin, row.user_id, { deletePostHogPersons });
      purged += 1;
    } catch (error) {
      failed += 1;
      console.error('purge-deletion-requests: purge failed', error);
    }
  }

  return Response.json({ purged, failed });
});
