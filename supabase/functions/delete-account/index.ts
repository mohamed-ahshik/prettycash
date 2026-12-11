import { createClient } from 'npm:@supabase/supabase-js@2';
import { purgeUser } from '../_shared/deletion.ts';
import { deletePostHogPersons } from '../_shared/posthog.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PURGE_DELAY_MS = 30 * 24 * 60 * 60 * 1000;

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  const authorization = request.headers.get('Authorization');

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: authorization ? { Authorization: authorization } : {} },
  });
  const admin = createClient(supabaseUrl, serviceRoleKey);

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !user) {
    return json({ error: 'no_session' }, 401);
  }

  let action: unknown;
  try {
    action = (await request.json())?.action;
  } catch {
    return json({ error: 'unknown_action' }, 400);
  }

  try {
    switch (action) {
      case 'request': {
        const { data: pending, error: pendingError } = await admin
          .from('deletion_requests')
          .select('purge_after')
          .eq('user_id', user.id)
          .eq('status', 'pending')
          .maybeSingle();

        if (pendingError) throw pendingError;

        if (pending) {
          return json({ purgeAfter: pending.purge_after });
        }

        const now = new Date();
        const purgeAfter = new Date(now.getTime() + PURGE_DELAY_MS).toISOString();

        const { error: upsertError } = await admin.from('deletion_requests').upsert(
          {
            user_id: user.id,
            requested_at: now.toISOString(),
            purge_after: purgeAfter,
            requested_via: 'app',
            status: 'pending',
            cancelled_at: null,
          },
          { onConflict: 'user_id' },
        );

        if (upsertError) throw upsertError;

        const { error: tokenError } = await admin
          .from('push_tokens')
          .delete()
          .eq('user_id', user.id);

        if (tokenError) {
          console.error(`delete-account: failed to delete push tokens for ${user.id}`, tokenError);
        }

        return json({ purgeAfter });
      }

      case 'cancel': {
        const now = new Date().toISOString();

        const { data: updated, error: updateError } = await admin
          .from('deletion_requests')
          .update({ status: 'cancelled', cancelled_at: now })
          .eq('user_id', user.id)
          .eq('status', 'pending')
          .gt('purge_after', now)
          .select('user_id');

        if (updateError) throw updateError;

        if ((updated ?? []).length > 0) {
          return json({ ok: true });
        }

        const { data: pending, error: pendingError } = await admin
          .from('deletion_requests')
          .select('user_id')
          .eq('user_id', user.id)
          .eq('status', 'pending')
          .maybeSingle();

        if (pendingError) throw pendingError;

        if (pending) {
          return json({ error: 'deletion_in_progress' }, 409);
        }

        return json({ ok: true });
      }

      case 'delete-now': {
        await purgeUser(admin, user.id, { deletePostHogPersons });
        return json({ ok: true });
      }

      default:
        return json({ error: 'unknown_action' }, 400);
    }
  } catch (error) {
    console.error('delete-account: action failed', error);
    return json({ error: 'action_failed' }, 500);
  }
});
