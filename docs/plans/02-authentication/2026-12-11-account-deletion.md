# Account Deletion with a 30-Day Grace Period — Implementation Plan

Implementation status: Implemented and live 2026-12-12. Backend rollout complete and verified; app build and external web deletion page pending.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a signed-in user schedule deletion of their account and data, lock the app for a 30-day grace period, allow cancellation or immediate deletion, and purge everything at the deadline.

**Architecture:** A `deletion_requests` row drives an app-wide pending state. Two Supabase Edge Functions (`delete-account`, `purge-deletion-requests`) own the request/cancel/delete-now actions and the hourly purge. The purge deletes PostHog persons, `receipt_jobs`, receipt storage objects, then the auth user; the auth cascade removes the remaining tables.

**Tech Stack:** Expo SDK 58, React Native 0.88, Supabase JS v2, Supabase Postgres/Edge Functions/Cron, PostHog API, Jest with `react-test-renderer`.

**Spec:** `docs/specs/02-authentication/2026-12-10-account-deletion-design.md`

## Global Constraints

- The grace period is exactly 30 days from the first request. Repeated requests while pending return the original `purge_after`; they do not extend it.
- One row per user: `deletion_requests.user_id` is the primary key. Re-requesting after a cancellation updates that row.
- The app is locked behind `DeletionPendingScreen` for the entire grace period. Only cancel, delete-now, and sign-out are available.
- `cancel` succeeds only while `status = 'pending'` and `purge_after > now()`. After the deadline it returns 409 and the pending screen shows “Deletion is in progress.”
- `request` deletes the user's `push_tokens`; cancel re-registers the device token when `Bootstrap` remounts.
- `process-recurring` keeps posting transactions during grace. No `process-recurring` change is made.
- Purge order: PostHog persons → `receipt_jobs` → `receipts` storage → `auth.users`. If an earlier step fails, do not delete the auth user; retry on the next cron run.
- PostHog deletion includes the Supabase user ID and every `receipt_jobs.id` for that user. Missing PostHog configuration fails closed.
- Deleting the account never cancels a Google Play subscription. The confirmation modal and pending screen warn and link to Play.
- RevenueCat purchase records and Supabase/PostHog backups are retained and disclosed; the app only logs out of RevenueCat when the session ends.
- The external web deletion resource is out of scope for this iteration and remains a Play-submission blocker.
- Brand tokens come from `src/theme`; no hard-coded colours or fonts.
- Every Edge Function secret stays server-side. The PostHog personal API key never ships in the app.

## Review Focus

These are the failure modes most likely to bite a real user; each one gets a test in the owning task.

1. **Cancel at or after the deadline** — a stale pending screen or direct call must not cancel a deletion that is already due. Expect 409 and no row change.
2. **Another device after purge** — its local session outlives the auth user; it must land on login, not a Bootstrap foreign-key error.
3. **PostHog unavailable or unconfigured** — the purge must stop before deleting the auth user and retry, rather than leave PostHog data behind.
4. **User with no receipts, jobs, or tokens** — request, purge, and cancel must be idempotent no-ops, not errors.
5. **Re-request after cancel** — one row, a new 30-day clock, no duplicate and no stale `purge_after`.

---

### Task 1: Database schema

**Files:**
- Create: `supabase/migrations/20261211000000_account_deletion.sql`

**Interfaces:**
- Produces table `public.deletion_requests` with columns `user_id`, `requested_at`, `purge_after`, `requested_via`, `status`, `cancelled_at`.
- Produces index `deletion_requests_due_idx` on `(purge_after) where status = 'pending'`.
- RLS select policy `"own deletion request"`; no insert/update/delete policies for clients.

- [ ] **Step 1: Write the migration**

```sql
create table if not exists public.deletion_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now(),
  purge_after timestamptz not null default (now() + interval '30 days'),
  requested_via text not null default 'app' check (requested_via in ('app', 'web')),
  status text not null default 'pending' check (status in ('pending', 'cancelled')),
  cancelled_at timestamptz
);

create index if not exists deletion_requests_due_idx
  on public.deletion_requests (purge_after)
  where status = 'pending';

alter table public.deletion_requests enable row level security;

drop policy if exists "own deletion request" on public.deletion_requests;
create policy "own deletion request" on public.deletion_requests
  for select using (auth.uid() = user_id);
```

- [ ] **Step 2: Apply the migration**

Run: `supabase db push` against the linked project, or apply the SQL in the Supabase SQL editor.

- [ ] **Step 3: Verify columns, index, and policy**

Run:

```sql
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'deletion_requests';

select indexname from pg_indexes
where schemaname = 'public' and tablename = 'deletion_requests';

select policyname, cmd from pg_policies
where schemaname = 'public' and tablename = 'deletion_requests';
```

Expected: six columns, `deletion_requests_due_idx`, and one `SELECT` policy.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261211000000_account_deletion.sql
git commit -m "feat: add deletion requests schema"
```

---

### Task 2: Shared deletion helpers

**Files:**
- Create: `supabase/functions/_shared/deletion.ts`
- Create: `supabase/functions/__tests__/deletion.test.ts`

**Interfaces:**
- Consumes: none; PostHog deletion is injected by the calling Edge Function (Task 3 produces it).
- Produces:

```ts
export type DeletionAdmin = {
  from: (table: string) => any;
  storage: { from: (bucket: string) => any };
  auth: {
    admin: {
      deleteUser: (id: string) => Promise<{ error: { status?: number; message: string } | null }>;
    };
  };
};

export function isDueForPurge(purgeAfter: string, now: Date): boolean;
export function receiptPaths(userId: string, names: string[]): string[];
export async function listReceiptJobIds(admin: DeletionAdmin, userId: string): Promise<string[]>;
export async function deleteReceiptJobs(admin: DeletionAdmin, userId: string): Promise<void>;
export async function deleteReceipts(admin: DeletionAdmin, userId: string): Promise<void>;
export async function purgeUser(
  admin: DeletionAdmin,
  userId: string,
  deps: { deletePostHogPersons: (ids: string[]) => Promise<unknown> },
): Promise<void>;
```

- [ ] **Step 1: Write failing tests**

`supabase/functions/__tests__/deletion.test.ts`:

```ts
import {
  isDueForPurge,
  listReceiptJobIds,
  purgeUser,
  receiptPaths,
} from '../_shared/deletion';

it('is due at or after purge_after', () => {
  const now = new Date('2026-12-11T00:00:00Z');
  expect(isDueForPurge('2026-12-11T00:00:00Z', now)).toBe(true);
  expect(isDueForPurge('2026-12-11T00:00:01Z', now)).toBe(false);
});

it('builds receipt paths under the user folder', () => {
  expect(receiptPaths('u1', ['a.jpg', 'b.png'])).toEqual(['u1/a.jpg', 'u1/b.png']);
});

it('paginates receipt job ids until a short page', async () => {
  const range = jest
    .fn()
    .mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => ({ id: `j${i}` })), error: null })
    .mockResolvedValueOnce({ data: [{ id: 'last' }], error: null });
  const admin = { from: () => ({ select: () => ({ eq: () => ({ range }) }) }) } as any;

  const ids = await listReceiptJobIds(admin, 'u1');

  expect(ids).toHaveLength(1001);
  expect(range).toHaveBeenNthCalledWith(1, 0, 999);
  expect(range).toHaveBeenNthCalledWith(2, 1000, 1999);
});

it('purges PostHog, jobs, receipts, then the auth user', async () => {
  const calls: string[] = [];
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ range: async () => ({ data: [{ id: 'j1' }], error: null }) }) }),
      delete: () => ({ eq: async () => { calls.push('jobs'); return { error: null }; } }),
    }),
    storage: {
      from: () => ({
        list: async () => ({ data: [{ id: '1', name: 'a.jpg' }], error: null }),
        remove: async () => { calls.push('receipts'); return { error: null }; },
      }),
    },
    auth: { admin: { deleteUser: async () => { calls.push('auth'); return { error: null }; } } },
  } as any;

  await purgeUser(admin, 'u1', {
    deletePostHogPersons: async (ids) => { calls.push(`posthog:${ids.join(',')}`); },
  });

  expect(calls).toEqual(['posthog:u1,j1', 'jobs', 'receipts', 'auth']);
});

it('stops before the auth user when PostHog deletion fails', async () => {
  const deleteUser = jest.fn();
  const admin = {
    from: () => ({ select: () => ({ eq: () => ({ range: async () => ({ data: [], error: null }) }) }) }),
    storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
    auth: { admin: { deleteUser } },
  } as any;

  await expect(
    purgeUser(admin, 'u1', {
      deletePostHogPersons: async () => { throw new Error('posthog down'); },
    }),
  ).rejects.toThrow('posthog down');

  expect(deleteUser).not.toHaveBeenCalled();
});

it('is a no-op when the user has no receipts', async () => {
  const remove = jest.fn();
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ range: async () => ({ data: [], error: null }) }) }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
    storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove }) },
    auth: { admin: { deleteUser: async () => ({ error: null }) } },
  } as any;

  await purgeUser(admin, 'u1', { deletePostHogPersons: async () => {} });

  expect(remove).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest supabase/functions/__tests__/deletion.test.ts --runInBand`

Expected: FAIL because `_shared/deletion.ts` does not exist.

- [ ] **Step 3: Implement the helpers**

- `PAGE_SIZE = 1000`.
- `isDueForPurge`: `Date.parse(purgeAfter) <= now.getTime()`.
- `receiptPaths`: `${userId}/${name}`.
- `listReceiptJobIds`: loop `select('id').eq('user_id', userId).range(from, from + PAGE_SIZE - 1)`; push ids; break when the page is shorter than `PAGE_SIZE`; throw on error.
- `deleteReceiptJobs`: `admin.from('receipt_jobs').delete().eq('user_id', userId)`; throw on error.
- `deleteReceipts`: loop `storage.from('receipts').list(userId, { limit: PAGE_SIZE })`; keep entries with `id !== null`; if none, break; `remove(receiptPaths(...))`; throw on error; break on a short page.
- `purgeUser`: `jobIds = await listReceiptJobIds`; `await deps.deletePostHogPersons([userId, ...jobIds])`; `await deleteReceiptJobs`; `await deleteReceipts`; `const { error } = await admin.auth.admin.deleteUser(userId)`; ignore only a missing-user error (`status === 404` or `/not found/i.test(error.message)`); otherwise throw.

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest supabase/functions/__tests__/deletion.test.ts --runInBand`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/deletion.ts supabase/functions/__tests__/deletion.test.ts
git commit -m "feat: add account deletion helpers"
```

---

### Task 3: PostHog deletion helper

**Files:**
- Create: `supabase/functions/_shared/posthog.ts`
- Create: `supabase/functions/__tests__/posthog.test.ts`

**Interfaces:**
- Produces:

```ts
export interface PostHogDeleteOptions {
  apiKey?: string;
  projectId?: string;
  apiHost?: string;
  fetcher?: typeof fetch;
}

export async function deletePostHogPersons(
  distinctIds: string[],
  options?: PostHogDeleteOptions,
): Promise<{ batches: number; queued: number }>;
```

- [ ] **Step 1: Write failing tests**

`supabase/functions/__tests__/posthog.test.ts`:

```ts
import { deletePostHogPersons } from '../_shared/posthog';

function response(body: unknown, status = 202) {
  return new Response(JSON.stringify(body), { status });
}

it('chunks distinct ids at 1000', async () => {
  const fetcher = jest.fn().mockResolvedValue(
    response({ persons_found: 1, persons_queued_for_deletion: 1, deletion_errors: [] }),
  );
  const ids = Array.from({ length: 1001 }, (_, i) => `id-${i}`);

  const result = await deletePostHogPersons(ids, {
    apiKey: 'phx_test',
    projectId: '123',
    apiHost: 'https://us.posthog.com/',
    fetcher: fetcher as unknown as typeof fetch,
  });

  expect(result).toEqual({ batches: 2, queued: 2 });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetcher.mock.calls[0][1].body).distinct_ids).toHaveLength(1000);
  expect(JSON.parse(fetcher.mock.calls[1][1].body).distinct_ids).toEqual(['id-1000']);
  expect(fetcher.mock.calls[0][0]).toBe(
    'https://us.posthog.com/api/projects/123/persons/bulk_delete/',
  );
});

it('treats persons_found 0 as success', async () => {
  const fetcher = jest.fn().mockResolvedValue(
    response({ persons_found: 0, persons_queued_for_deletion: 0, deletion_errors: [] }),
  );

  await expect(
    deletePostHogPersons(['u1'], { apiKey: 'k', projectId: '1', fetcher } as any),
  ).resolves.toEqual({ batches: 1, queued: 0 });
});

it('throws when deletion_errors is non-empty', async () => {
  const fetcher = jest.fn().mockResolvedValue(
    response({ persons_found: 1, persons_queued_for_deletion: 0, deletion_errors: [{ person_uuid: 'x' }] }),
  );

  await expect(
    deletePostHogPersons(['u1'], { apiKey: 'k', projectId: '1', fetcher } as any),
  ).rejects.toThrow('PostHog deletion returned errors');
});

it('throws when configuration is missing', async () => {
  await expect(
    deletePostHogPersons(['u1'], {
      apiKey: '',
      projectId: '',
      fetcher: jest.fn() as unknown as typeof fetch,
    }),
  ).rejects.toThrow('PostHog deletion is not configured');
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest supabase/functions/__tests__/posthog.test.ts --runInBand`

Expected: FAIL because the helper does not exist.

- [ ] **Step 3: Implement the helper**

- Read `apiKey`, `projectId`, and `apiHost` from options or `Deno.env.get`, guarded by `typeof Deno !== 'undefined'`. Default host `https://us.posthog.com`.
- Throw `PostHog deletion is not configured` when the key or project ID is missing.
- For each chunk of 1000: `POST ${apiHost}/api/projects/${projectId}/persons/bulk_delete/` with `Authorization: Bearer ${apiKey}` and JSON `{ distinct_ids: chunk, delete_events: true, delete_recordings: true }`.
- Non-2xx throws `PostHog deletion failed with ${status}`.
- Parse JSON; non-empty `deletion_errors` throws `PostHog deletion returned errors`.
- Return `{ batches, queued }`, summing `persons_queued_for_deletion`.

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest supabase/functions/__tests__/posthog.test.ts --runInBand`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/posthog.ts supabase/functions/__tests__/posthog.test.ts
git commit -m "feat: add PostHog person deletion helper"
```

---

### Task 4: `delete-account` Edge Function

**Files:**
- Create: `supabase/functions/delete-account/index.ts`
- Modify: `supabase/config.toml`

**Interfaces:**
- Consumes: `purgeUser` from `../_shared/deletion.ts` (Task 2); `deletePostHogPersons` from `../_shared/posthog.ts` (Task 3).
- Produces HTTP `POST /functions/v1/delete-account`:
  - Body `{ "action": "request" | "cancel" | "delete-now" }`.
  - Request returns `{ purgeAfter: string }`.
  - Cancel and delete-now return `{ ok: true }`.
  - Errors `{ error: string }` with 400 unknown action, 401 no session, 409 cancel after deadline, 500 failed action.
- CORS: 204 for `OPTIONS`; allow `authorization, x-client-info, apikey, content-type`.

- [ ] **Step 1: Implement the function**

- Create a user-scoped client with `SUPABASE_ANON_KEY` and the caller's `Authorization` header; `auth.getUser()` must resolve a user or return 401.
- Create an admin client with `SUPABASE_SERVICE_ROLE_KEY`.
- `request`: select a pending row; if present return its `purge_after`; otherwise upsert `{ user_id, requested_at: now, purge_after: now + 30 days, requested_via: 'app', status: 'pending', cancelled_at: null }` on `user_id`. Then delete `push_tokens` for the user, catching and logging failures.
- `cancel`: update `status = 'cancelled'`, `cancelled_at = now` where `user_id = caller`, `status = 'pending'`, and `purge_after > now`; select the updated row. If no row was updated but a pending row exists, return 409. Otherwise return `{ ok: true }`.
- `delete-now`: `await purgeUser(admin, user.id, { deletePostHogPersons })`.
- Wrap each action in `try/catch`; log and return 500 without leaking internal details.

- [ ] **Step 2: Add the function config**

In `supabase/config.toml`:

```toml
[functions.delete-account]
verify_jwt = true
```

- [ ] **Step 3: Verify the contract locally**

Run: `supabase functions serve delete-account`

With a disposable user's access token and the anon key:

```bash
curl -i -X POST "$SUPABASE_URL/functions/v1/delete-account" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"action":"request"}'
```

Expected: 200 `{ "purgeAfter": "..." }`; a second request while pending returns the same `purgeAfter`. `cancel` returns `{ "ok": true }`; requesting again after a cancel returns a new, later `purgeAfter` on the same row. Without a token, 401. After setting `purge_after` in the past, `cancel` returns 409.

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/delete-account/index.ts supabase/config.toml
git commit -m "feat: add delete-account edge function"
```

---

### Task 5: `purge-deletion-requests` Edge Function

**Files:**
- Create: `supabase/functions/purge-deletion-requests/index.ts`
- Modify: `supabase/config.toml`

**Interfaces:**
- Consumes: `purgeUser` from `../_shared/deletion.ts` (Task 2); `deletePostHogPersons` from `../_shared/posthog.ts` (Task 3).
- Produces HTTP `POST /functions/v1/purge-deletion-requests` with `{ purged: number, failed: number }`, protected by `x-cron-secret`.

- [ ] **Step 1: Implement the function**

- Require `x-cron-secret` to equal `CRON_SECRET`; otherwise 401.
- Select up to 50 pending rows where `purge_after <= now()`, ordered by `purge_after`.
- For each row, call `purgeUser(admin, user_id, { deletePostHogPersons })`; count success and failure. Log failures without exposing user data.
- Return `{ purged, failed }`. A failed row stays pending for the next hourly run.

- [ ] **Step 2: Add the function config**

In `supabase/config.toml`:

```toml
[functions.purge-deletion-requests]
verify_jwt = false
```

- [ ] **Step 3: Verify with a disposable user**

Set `purge_after = now() - interval '1 day'` for the test user, then:

```bash
curl -i -X POST "$SUPABASE_URL/functions/v1/purge-deletion-requests" \
  -H "x-cron-secret: $CRON_SECRET"
```

Expected: 200 `{ "purged": 1, "failed": 0 }`; auth user, `receipt_jobs`, receipt objects, and PostHog person are gone. Without the secret, 401.

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/purge-deletion-requests/index.ts supabase/config.toml
git commit -m "feat: add deletion purge function"
```

---

### Task 6: Client types and date helpers

**Files:**
- Create: `src/types/deletion.ts`
- Create: `src/lib/deletion.ts`
- Create: `src/lib/__tests__/deletion.test.ts`

**Interfaces:**
- Produces:

```ts
export interface DeletionRequest {
  userId: string;
  requestedAt: string;
  purgeAfter: string;
  requestedVia: 'app' | 'web';
  status: 'pending' | 'cancelled';
}

export function formatPurgeDate(iso: string, locale?: string): string;
export function daysUntilPurge(purgeAfter: string, now?: Date): number;
export function isPurgeOverdue(purgeAfter: string, now?: Date): boolean;
```

- [ ] **Step 1: Write failing tests**

`src/lib/__tests__/deletion.test.ts`:

```ts
import { daysUntilPurge, formatPurgeDate, isPurgeOverdue } from '../deletion';

it('formats the purge date', () => {
  expect(formatPurgeDate('2027-01-09T12:00:00', 'en-US')).toBe('January 9, 2027');
});

it('returns the input for an invalid date', () => {
  expect(formatPurgeDate('not-a-date')).toBe('not-a-date');
});

it('counts whole days remaining and clamps at zero', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  expect(daysUntilPurge('2027-01-09T12:00:00.000Z', now)).toBe(30);
  expect(daysUntilPurge('2026-12-01T12:00:00.000Z', now)).toBe(0);
});

it('detects an overdue purge', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  expect(isPurgeOverdue('2026-12-10T12:00:00.000Z', now)).toBe(true);
  expect(isPurgeOverdue('2026-12-11T12:00:00.000Z', now)).toBe(false);
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest src/lib/__tests__/deletion.test.ts --runInBand`

Expected: FAIL because the helpers do not exist.

- [ ] **Step 3: Implement the type and helpers**

- `formatPurgeDate`: `new Date(iso).toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })`; return `iso` when invalid.
- `daysUntilPurge`: `Math.max(0, Math.ceil((Date.parse(purgeAfter) - now.getTime()) / 86_400_000))`; return 0 for invalid input.
- `isPurgeOverdue`: `Date.parse(purgeAfter) <= now.getTime()`.

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest src/lib/__tests__/deletion.test.ts --runInBand`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/types/deletion.ts src/lib/deletion.ts src/lib/__tests__/deletion.test.ts
git commit -m "feat: add deletion types and date helpers"
```

---

### Task 7: Client deletion repository

**Files:**
- Create: `src/data/repositories/deletionRepo.ts`
- Create: `src/data/repositories/__tests__/deletionRepo.test.ts`

**Interfaces:**
- Produces:

```ts
export async function getDeletionRequest(): Promise<DeletionRequest | null>;
export async function requestDeletion(): Promise<{ purgeAfter: string }>;
export async function cancelDeletion(): Promise<void>;
export async function deleteAccountNow(): Promise<void>;
```

- [ ] **Step 1: Write failing tests**

`src/data/repositories/__tests__/deletionRepo.test.ts`:

```ts
jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: jest.fn(),
    functions: { invoke: jest.fn() },
  },
}));

import { supabase } from '../../lib/supabase';
import { getDeletionRequest, requestDeletion, cancelDeletion } from '../deletionRepo';

it('maps the deletion request row', async () => {
  const maybeSingle = jest.fn().mockResolvedValue({
    data: {
      user_id: 'u1',
      requested_at: '2026-12-11T00:00:00Z',
      purge_after: '2027-01-10T00:00:00Z',
      requested_via: 'app',
      status: 'pending',
    },
    error: null,
  });
  (supabase.from as jest.Mock).mockReturnValue({
    select: jest.fn(() => ({ maybeSingle })),
  });

  await expect(getDeletionRequest()).resolves.toEqual({
    userId: 'u1',
    requestedAt: '2026-12-11T00:00:00Z',
    purgeAfter: '2027-01-10T00:00:00Z',
    requestedVia: 'app',
    status: 'pending',
  });
});

it('invokes request and returns purgeAfter', async () => {
  (supabase.functions.invoke as jest.Mock).mockResolvedValue({
    data: { purgeAfter: '2027-01-10T00:00:00Z' },
    error: null,
  });

  await expect(requestDeletion()).resolves.toEqual({ purgeAfter: '2027-01-10T00:00:00Z' });
  expect(supabase.functions.invoke).toHaveBeenCalledWith('delete-account', {
    body: { action: 'request' },
  });
});

it('surfaces the function error message', async () => {
  (supabase.functions.invoke as jest.Mock).mockResolvedValue({
    data: null,
    error: { message: 'FunctionsHttpError', context: { json: async () => ({ error: 'deletion_in_progress' }) } },
  });

  await expect(cancelDeletion()).rejects.toThrow('deletion_in_progress');
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest src/data/repositories/__tests__/deletionRepo.test.ts --runInBand`

Expected: FAIL because the repository does not exist.

- [ ] **Step 3: Implement the repository**

- `getDeletionRequest`: `supabase.from('deletion_requests').select('user_id, requested_at, purge_after, requested_via, status').maybeSingle()`; map snake_case to camelCase; throw on error.
- `invokeDeletion(action)`: `supabase.functions.invoke('delete-account', { body: { action } })`; on error, try `error.context.json()` and use `body.error`; fall back to `error.message`.
- `requestDeletion`: validate and return `data.purgeAfter`.
- `cancelDeletion` and `deleteAccountNow`: invoke and ignore the body.

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest src/data/repositories/__tests__/deletionRepo.test.ts --runInBand`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/data/repositories/deletionRepo.ts src/data/repositories/__tests__/deletionRepo.test.ts
git commit -m "feat: add deletion repository"
```

---

### Task 8: Deletion context and resilient sign-out

**Files:**
- Create: `src/context/DeletionContext.tsx`
- Modify: `src/context/AuthContext.tsx`
- Create: `src/context/__tests__/DeletionContext.test.tsx`

**Interfaces:**
- Consumes: `getDeletionRequest`, `requestDeletion`, `cancelDeletion`, `deleteAccountNow` (Task 7).
- Produces:

```ts
interface DeletionContextValue {
  loading: boolean;
  request: DeletionRequest | null;
  requestDeletion: () => Promise<{ purgeAfter: string }>;
  cancelDeletion: () => Promise<void>;
  deleteAccountNow: () => Promise<void>;
}

export function DeletionProvider({ children }: { children: React.ReactNode }): JSX.Element;
export function useDeletion(): DeletionContextValue;
```

- [ ] **Step 1: Write failing tests**

Render a small probe component inside the provider and cover:

- `loading` starts true and becomes false after the query;
- no request leaves `request` null;
- a pending request populates `request`;
- a query error fails open (`request` null, `loading` false);
- `supabase.auth.getUser()` returning 401 calls `signOut`;
- `requestDeletion` sets a pending request with the returned `purgeAfter`;
- `cancelDeletion` clears the request;
- `deleteAccountNow` calls the repository and `signOut`;
- `AppState` becoming `active` re-fetches.

Mock `../AuthContext` (`session`, `signOut`), `../../lib/supabase` (`auth.getUser`), `../../data/repositories/deletionRepo`, and `AppState`.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest src/context/__tests__/DeletionContext.test.tsx --runInBand`

Expected: FAIL because the provider does not exist.

- [ ] **Step 3: Implement the provider**

- Load on session change and on `AppState` active. Before the query, call `supabase.auth.getUser()`; on 401/403/404, call `signOut()` and stop. Other errors fail open.
- A query error logs and leaves `request` null with `loading` false.
- `requestDeletion` calls the repository and sets a pending request with the returned `purgeAfter`; `cancelDeletion` clears it; `deleteAccountNow` calls the repository then `signOut()`.
- Update `AuthContext.signOut` to fall back to `supabase.auth.signOut({ scope: 'local' })` when the server sign-out fails, so a purged auth user still clears the local session.

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest src/context/__tests__/DeletionContext.test.tsx --runInBand`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/context/DeletionContext.tsx src/context/AuthContext.tsx src/context/__tests__/DeletionContext.test.tsx
git commit -m "feat: add deletion state provider"
```

---

### Task 9: Delete account confirmation modal

**Files:**
- Create: `src/components/DeleteAccountModal.tsx`
- Create: `src/components/__tests__/DeleteAccountModal.test.tsx`

**Interfaces:**
- Consumes: `useAuth` (session email and identities), `useDeletion().requestDeletion`, `PLAY_STORE_SUBSCRIPTIONS_URL`.
- Produces: `export function DeleteAccountModal({ visible, onClose }: { visible: boolean; onClose: () => void }): JSX.Element`.

- [ ] **Step 1: Write failing tests**

Cover:

- renders the title “Delete your PrettyCash account?”;
- the submit button is disabled until the field equals `DELETE` case-insensitively;
- linked sign-in methods render (`Email`, `Google`) from `session.user.identities`;
- the Play subscription warning and “Manage subscription” are present;
- a successful submit calls `requestDeletion` and `onClose`;
- a rejected submit keeps the modal open and shows the error.

Mock `../context/AuthContext`, `../context/DeletionContext`, `../context/ThemeContext`, and `Linking`.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest src/components/__tests__/DeleteAccountModal.test.tsx --runInBand`

Expected: FAIL because the modal does not exist.

- [ ] **Step 3: Implement the modal**

- Full-screen `Modal` with `SafeAreaView` and `ScrollView`.
- Copy from spec §8.4, including the recurring-transactions note, what will be deleted, linked methods, Play warning with a `Manage subscription` link, and the retention note.
- Type-to-confirm `TextInput` with placeholder `DELETE`; submit disabled until `confirmation.trim().toUpperCase() === 'DELETE'`.
- Submit calls `requestDeletion`, then `onClose`; on error, show `AlertBanner` and keep the modal open.
- Use `colors.expenseText` / `colors.dangerSurface` for destructive styling; no hard-coded colours.

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest src/components/__tests__/DeleteAccountModal.test.tsx --runInBand`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/DeleteAccountModal.tsx src/components/__tests__/DeleteAccountModal.test.tsx
git commit -m "feat: add delete account confirmation modal"
```

---

### Task 10: Pending deletion screen and gate

**Files:**
- Create: `src/screens/DeletionPendingScreen.tsx`
- Create: `src/components/DeletionGate.tsx`
- Create: `src/screens/__tests__/DeletionPendingScreen.test.tsx`
- Create: `src/components/__tests__/DeletionGate.test.tsx`

**Interfaces:**
- Consumes: `useDeletion()` (`request`, `cancelDeletion`, `deleteAccountNow`), `useAuth().signOut`, `formatPurgeDate`, `isPurgeOverdue`, `PLAY_STORE_SUBSCRIPTIONS_URL`, `WebFrame`, `AppSplash`.
- Produces:

```ts
export function DeletionPendingScreen(): JSX.Element;
export function DeletionGate({ children }: { children: React.ReactNode }): JSX.Element;
```

- [ ] **Step 1: Write failing tests**

Screen tests cover:

- renders “Account scheduled for deletion” and the formatted purge date;
- the Play warning and “Manage subscription” link are present;
- pressing “Cancel deletion” calls `cancelDeletion`;
- pressing “Delete now” shows the confirmation alert and calls `deleteAccountNow` only after confirmation;
- an overdue request hides “Cancel deletion” and shows “Deletion is in progress”;
- “Sign out” calls `signOut`.

Gate tests cover:

- `loading` renders `AppSplash` inside `WebFrame`;
- a pending request renders `DeletionPendingScreen` inside `WebFrame`;
- no request renders children.

Mock the contexts, `Linking`, `Alert`, and the screen/splash components.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest src/screens/__tests__/DeletionPendingScreen.test.tsx src/components/__tests__/DeletionGate.test.tsx --runInBand`

Expected: FAIL because the screen and gate do not exist.

- [ ] **Step 3: Implement the screen and gate**

- Screen: safe-area layout with `BrandMark`, title, date copy, and the subscription warning/retention note.
- Primary “Cancel deletion” when not overdue; destructive “Delete now” with an `Alert` confirmation.
- Overdue state shows “Deletion is in progress” and only sign-out.
- Inline error display on cancel/delete-now failure; keep the screen usable.
- Gate: `AppSplash` inside `WebFrame` while loading, `DeletionPendingScreen` inside `WebFrame` when pending, otherwise children.

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest src/screens/__tests__/DeletionPendingScreen.test.tsx src/components/__tests__/DeletionGate.test.tsx --runInBand`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/screens/DeletionPendingScreen.tsx src/components/DeletionGate.tsx src/screens/__tests__/DeletionPendingScreen.test.tsx src/components/__tests__/DeletionGate.test.tsx
git commit -m "feat: add pending deletion screen and gate"
```

---

### Task 11: Profile entry and App wiring

**Files:**
- Modify: `src/screens/ProfileScreen.tsx`
- Modify: `App.tsx`

**Interfaces:**
- Consumes: `DeletionProvider`, `DeletionGate`, `DeleteAccountModal`.
- Produces: a `Delete account` row above Sign out; the authenticated tree wrapped as `DeletionProvider → DeletionGate → Bootstrap`.

- [ ] **Step 1: Add the Profile entry**

Add a `deleteVisible` state, a danger-styled “Delete account” row above Sign out, and the modal at the bottom of the screen. Subtitle: “Permanently remove your data after a 30-day grace period.” Use `delete-outline` and the existing danger tokens.

- [ ] **Step 2: Wire the app**

In `App.tsx`, wrap the authenticated `Bootstrap` subtree:

```tsx
<DeletionProvider>
  <DeletionGate>
    <Bootstrap>...</Bootstrap>
  </DeletionGate>
</DeletionProvider>
```

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npx expo start --web` and open Profile.
Expected: the row opens the modal inside the 430 px frame; requesting deletion shows the pending screen; cancel returns to the app.

- [ ] **Step 4: Commit**

```bash
git add src/screens/ProfileScreen.tsx App.tsx
git commit -m "feat: add account deletion entry point"
```

---

### Task 12: Documentation and rollout checklist

**Files:**
- Modify: `docs/architecture/02-authentication.md`
- Modify: `docs/architecture/architecture-index.md`
- Modify: `docs/plans/plans-index.md`
- Modify: `docs/specs/02-authentication/2026-12-10-account-deletion-design.md` (final status only)

- [ ] **Step 1: Update the architecture docs**

Add an “Account deletion” section to `02-authentication.md`: request → grace → cancel/delete-now → purge, the PostHog/`receipt_jobs`/storage/auth order, and the web-resource gap. Add a matching bullet to §5.2 of the architecture index. Add the plan to `plans-index.md`.

- [ ] **Step 2: Record the rollout steps**

In the plan or architecture note, list:

1. Apply the migration.
2. Deploy `delete-account` and `purge-deletion-requests`.
3. Set `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, `POSTHOG_API_HOST`.
4. Confirm `CRON_SECRET`; create the hourly Supabase Cron job for the purge function with `x-cron-secret`.
5. Run the spec's manual integration checks.
6. Keep Play submission blocked on the external web deletion page and privacy-policy update.

- [ ] **Step 3: Update statuses**

After the integration checks pass, set the spec's implementation status to `Implemented` and this plan's status to `Implemented`.

- [ ] **Step 4: Commit**

```bash
git add docs/architecture/02-authentication.md docs/architecture/architecture-index.md docs/plans/plans-index.md docs/specs/02-authentication/2026-12-10-account-deletion-design.md
git commit -m "docs: document account deletion rollout"
```

---

### Task 13: Full verification

**Files:** none (verification only).

- [ ] **Step 1: Run the full test suite**

Run: `npm test -- --runInBand`
Expected: all suites pass.

- [ ] **Step 2: Run TypeScript**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Run the manual integration checks**

From the spec §11, against a disposable account:

1. Request → pending screen; one pending row; `purge_after` 30 days out.
2. Cancel → app loads; row cancelled; push token re-registered; grace-period transactions present.
3. Request again → same row, pending, new 30-day clock; no duplicate.
4. Delete now → auth user, app rows, `receipt_jobs`, `scan_usage`, receipt objects, and PostHog persons gone.
5. Set `purge_after` in the past and invoke the purge function → same cleanup.
6. User A cannot read or affect user B's request.
7. Expired cancel returns 409.
8. Web build: modal and pending screen stay inside the 430 px frame.

- [ ] **Step 4: Report**

Summarize the test counts, `tsc` result, and any manual check that could not be run. Do not claim completion without the outputs.
