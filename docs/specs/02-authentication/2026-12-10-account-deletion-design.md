# Account Deletion with a 30-Day Grace Period

Implementation status: Implemented and live 2026-12-12. Migration, Edge Functions, PostHog secrets, and hourly purge cron deployed; request/cancel/delete-now verified end-to-end on a disposable account. App build and external web deletion page pending.

## 1. Intent

PrettyCash lets users create an account with email magic links or Google. Google Play's User Data policy therefore requires a readily discoverable way to delete the account and its data. This spec covers the **in-app** deletion feature: request deletion from Profile, keep the account recoverable for 30 days, then permanently delete the auth user, database rows, and receipt images.

The external web deletion resource required by Play is deliberately **out of scope for this iteration**. Play submission remains blocked until that page exists, but the in-app feature can ship and be tested without it.

## 2. Goals

- A "Delete account" entry in Profile.
- A confirmation step that explains what is deleted, warns about the Play subscription, and shows the linked sign-in methods.
- A 30-day grace period with an app-wide pending state.
- Cancel deletion or delete immediately from the pending state.
- A daily/hourly purge job that removes receipt objects, then the auth user, which cascades all public tables.
- Idempotent requests; exactly one deletion-request row per user.
- Unit tests for the client flow and shared purge logic.

## 3. Non-goals

- The external web deletion page (GitHub Pages / Storage / Netlify decision deferred).
- Cancelling a Google Play subscription. Deleting the account does not cancel it; the UI warns and links to Play.
- Deleting RevenueCat customer records or purchase history. Those are retained for accounting/tax and disclosed in the privacy policy.
- Manual identity link/unlink management.
- Deletion-request reminder emails. No transactional email provider is wired up.
- An admin/support UI. A disposable test account and the Supabase dashboard are enough for verification.
- Editing the privacy policy. That update is a release prerequisite, listed in §10.

## 4. Constraints

- Only the service role can delete an `auth.users` row, so deletion runs in Supabase Edge Functions, never in the client.
- Every public user table references `auth.users(id) on delete cascade`: `profiles`, `categories`, `transactions`, `transaction_items`, `recurring_items`, `recurring_occurrences`, `push_tokens`.
- `storage.objects` does not cascade. Receipts live at `<user_id>/<filename>` in the private `receipts` bucket and must be deleted explicitly.
- `receipt_jobs` is backend-owned but lives in the same Supabase database. Its `user_id` is `on delete set null`, so deleting the auth user would orphan job rows and their extracted results. The purge must delete `receipt_jobs` rows by `user_id` before deleting the auth user.
- `scan_usage` references `auth.users(id) on delete cascade`, so it is removed with the auth user.
- Storage and `receipt_jobs` must be cleared **before** the auth user is deleted; afterwards the UID needed to find them is gone.
- The existing `process-recurring` Edge Function establishes the cron pattern: `verify_jwt = false`, protected by the `x-cron-secret` header and `CRON_SECRET`.
- The app uses Supabase JS v2 with PKCE; Edge Functions are invoked with `supabase.functions.invoke`.
- Brand tokens come from `src/theme`; no hard-coded colours or fonts.
- Per the repository database rule, the new table must not accumulate duplicate rows and needs an index for its only hot query.

## 5. Approaches considered

### 5.1 Deletion model

| Approach | Trade-off | Decision |
|---|---|---|
| Immediate hard delete | One function, no table, no cron. No recovery from an accidental tap. | Rejected |
| **30-day grace period** | Needs a request table, a pending app state, and a cron purge, but gives users a recovery window. | **Chosen** |

### 5.2 What happens during the grace period

| Approach | Trade-off | Decision |
|---|---|---|
| **Lock the app behind a pending screen** | Clear, prevents adding data destined for deletion, still allows cancel/delete-now. | **Chosen** |
| Keep the app usable with a banner | Friendlier, but users can add a month of transactions that get purged and may miss the banner. | Rejected |
| Sign out and block; cancel only via emailed link | Simplest UI, but a lost email strands the user. | Rejected |

### 5.3 External web resource

Options considered: GitHub Pages, a public Supabase Storage bucket, or Netlify/Vercel with a custom domain. The choice is deferred; the in-app feature does not depend on it.

## 6. Data model

New migration: `supabase/migrations/<timestamp>_account_deletion.sql`.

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

Design notes:

- `user_id` is the primary key, so a user can never have two request rows. Re-requesting after a cancellation updates the same row.
- There is no `completed` status: a successful purge deletes the auth user, and the cascade removes the request row. A tombstone row would itself be retained personal data.
- No insert/update/delete policies for authenticated users. Only the Edge Function's service-role client writes this table.
- The partial index serves the purge query (`status = 'pending' and purge_after <= now()`), not the app read.
- `requested_via` already accepts `web` so the deferred external page can reuse the table.

## 7. Edge Functions

### 7.1 `delete-account`

Path: `supabase/functions/delete-account/index.ts`. JWT verification on (the default).

Request body:

```json
{ "action": "request" | "cancel" | "delete-now" }
```

Authentication:

1. Create a user-scoped Supabase client with the anon key and the caller's `Authorization` header.
2. Call `auth.getUser()`.
3. Reject with 401 when there is no user.
4. Derive `user.id` from the verified session. Never accept a user id from the body.

Actions:

- `request`
  - If a `pending` row already exists, return its current `purge_after` unchanged. Repeated requests must not extend the grace period.
  - Otherwise upsert `{ user_id, requested_at: now, purge_after: now + 30 days, requested_via: 'app', status: 'pending', cancelled_at: null }` on `user_id`.
  - After the row is written, delete all `push_tokens` rows for the caller. This is best-effort: a failure is logged but does not fail the request. It pauses reminders during grace.
  - Return `{ purgeAfter: string }`.
- `cancel`
  - Update `status = 'cancelled'`, `cancelled_at = now` where `user_id = caller`, `status = 'pending'`, and `purge_after > now()`.
  - If the deadline has passed and no row is updated, return 409 `{ error: 'deletion_in_progress' }`. The purge job is the only actor after the deadline.
  - Return `{ ok: true }` when the row is cancelled, or when no pending row exists.
  - The app re-registers the device push token when Bootstrap remounts after a successful cancel.
- `delete-now`
  - Run the shared purge routine for the caller immediately.
  - Return `{ ok: true }`.

CORS: handle `OPTIONS` with 204 and return `Access-Control-Allow-Origin: *` plus the Supabase headers (`authorization`, `x-client-info`, `apikey`, `content-type`). The Expo web build calls this function from a browser; native does not need CORS but is unaffected.

Errors: `{ error: string }` with 400 for an unknown action, 401 for no session, 409 for a cancelled-too-late deletion, and 500 for a failed purge.

### 7.2 `purge-deletion-requests`

Path: `supabase/functions/purge-deletion-requests/index.ts`. `verify_jwt = false`.

- Require `x-cron-secret` to equal `CRON_SECRET`; otherwise return 401. This mirrors `process-recurring`.
- Select pending rows where `purge_after <= now()`, ordered by `purge_after`, limited to 50 per run.
- For each row:
  1. Select the user's `receipt_jobs.id` values (paginated) and delete their PostHog persons: the Supabase user ID plus each job ID.
  2. Delete `receipt_jobs` rows where `user_id = user_id` using the service-role client.
  3. List and remove all objects under `receipts/<user_id>/` using the service-role client.
  4. Call `admin.auth.admin.deleteUser(user_id)`.
  5. Treat an already-missing user as success.
- If PostHog deletion, `receipt_jobs` deletion, or storage removal fails, skip the auth deletion for that user so the next run can retry; deleting the auth user first would orphan the job rows and images.
- Return `{ purged, failed }`. Failures are logged without exposing user data in the response.
- The job is idempotent: a retry re-lists storage and retries the auth deletion.

### 7.3 Shared helper

`supabase/functions/_shared/deletion.ts`:

- `isDueForPurge(purgeAfter: string, now: Date): boolean` — pure and unit-tested.
- `receiptPaths(userId: string, names: string[]): string[]` — builds `<uid>/<name>` paths; pure and unit-tested.
- `listReceiptJobIds(admin, userId)` — paginates `receipt_jobs.id` for the user so PostHog deletion can cover backend events keyed by job ID.
- `deletePostHogPersons(distinctIds)` — calls PostHog's bulk delete endpoint in chunks of 1000.
- `deleteReceiptJobs(admin, userId)` — deletes `receipt_jobs` rows for the user. This is a backend-owned table in the same Supabase database; no backend endpoint is needed.
- `deleteReceipts(admin, userId)` — paginates `storage.from('receipts').list(userId)` in batches of 1000 and removes the objects. Uploads are flat (`<uid>/<filename>`), so no recursive walk is needed; the helper still handles pagination.
- `purgeUser(admin, userId)` — PostHog persons, receipt jobs, and receipts first, then `admin.auth.admin.deleteUser(userId)`.

### 7.4 PostHog person deletion

The app and the Vision backend use the same PostHog project (verified: `EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN` equals the backend's `POSTHOG_PROJECT_API_KEY`). The purge requests deletion for:

- the Supabase user ID, which is the app's PostHog distinct ID; and
- every `receipt_jobs.id` for that user, because backend `$ai_generation` events currently use the job ID as their distinct ID.

API:

```http
POST {POSTHOG_API_HOST}/api/projects/{POSTHOG_PROJECT_ID}/persons/bulk_delete/
Authorization: Bearer {POSTHOG_PERSONAL_API_KEY}
Content-Type: application/json

{
  "distinct_ids": ["<user-id>", "<job-id>", "..."],
  "delete_events": true,
  "delete_recordings": true
}
```

- Use a **personal API key**, never the public project token. Required scope: `person:write`; add `person:read` for verification.
- `POSTHOG_API_HOST` is the API host (`https://us.posthog.com` or `https://eu.posthog.com`), not the ingestion host (`us.i.posthog.com`).
- A 202 response is success. Check `deletion_errors`: a non-empty array means those persons were not queued; throw and retry. `persons_found: 0` means the person is already gone and is success.
- Chunk at 1000 distinct IDs per request.
- PostHog queues person removal and event deletion asynchronously; the purge does not wait for event cleanup.
- If the PostHog call fails or the key is missing, abort the purge and retry; do not delete the auth user first.
- Retention to disclose: PostHog keeps a copy of `$ai_` event payloads for up to 30 days even after person deletion, and backups retain copies for their backup window.

## 8. Client design

### 8.1 Repository

`src/data/repositories/deletionRepo.ts`:

- `getDeletionRequest(): Promise<DeletionRequest | null>` — selects `user_id, requested_at, purge_after, requested_via, status` for the current user with `.maybeSingle()`. RLS limits it to the caller.
- `requestDeletion(): Promise<{ purgeAfter: string }>` — invokes `delete-account` with `{ action: 'request' }`.
- `cancelDeletion(): Promise<void>` — invokes `{ action: 'cancel' }`.
- `deleteAccountNow(): Promise<void>` — invokes `{ action: 'delete-now' }`.

All invoke errors surface the function's `error` message when present, falling back to the existing `getErrorMessage` helper.

`src/types/deletion.ts` holds:

```ts
export interface DeletionRequest {
  userId: string;
  requestedAt: string;
  purgeAfter: string;
  requestedVia: 'app' | 'web';
  status: 'pending' | 'cancelled';
}
```

Pure formatting helpers live in `src/lib/deletion.ts`:

- `formatPurgeDate(iso: string, locale?: string): string` — e.g. "January 9, 2027".
- `daysUntilPurge(purgeAfter: string, now?: Date): number` — clamped at zero, used for copy.

### 8.2 Pending state and gating

A `DeletionProvider` wraps the authenticated subtree:

```text
Gate (session exists)
└── DeletionProvider
    └── DeletionGate
        ├── loading → AppSplash inside WebFrame
        ├── pending → DeletionPendingScreen
        └── none/cancelled → Bootstrap → app
```

- The provider loads the request once per session and re-checks when the app returns to the foreground (`AppState`).
- A query failure fails open: log it and render the app. A network blip must not lock a user out; the scheduled purge still runs.
- Before rendering the authenticated tree, verify the session still resolves to a user (`supabase.auth.getUser()`). If the auth user was purged on another device, sign out locally and return to login instead of falling through to `Bootstrap`. If `Bootstrap` still hits a profile foreign-key error for a missing auth user, treat it as a deleted session and sign out.
- `DeletionGate` sits **before** `Bootstrap`, so a pending account never loads or seeds profile/category data.
- The provider exposes `{ request, state, purgeAfter, requestDeletion, cancelDeletion, deleteAccountNow }`; the Profile modal calls `requestDeletion`, and the gate re-renders into the pending screen without a manual navigation.
- On cancel, the provider clears the pending state and the app renders normally. `Bootstrap` remounts, loads the profile, and re-registers the device push token.
- On delete-now, the provider calls the function, shows a brief success alert, and calls `signOut()`. The auth user is already gone; local sign-out clears storage. The existing SubscriptionContext effect logs RevenueCat out when the session becomes null.
- The pending screen and splash stay inside `WebFrame` on web, so the 430 px phone frame is preserved.

### 8.3 Profile entry point

Profile gains an "Account" section above the existing Sign out row:

- Title: "Delete account"
- Subtitle: "Permanently remove your data after a 30-day grace period"
- Trash icon; danger text/surface tokens.

There is no separate "Account" heading if the existing "General" section can host it without crowding; the builder may place it directly above Sign out. It must remain visually distinct from Sign out.

### 8.4 Delete confirmation

New `src/components/DeleteAccountModal.tsx`, full-screen `Modal` with a scrollable body and safe-area padding. Contents:

1. Title: "Delete your PrettyCash account?"
2. Explanation: "Your account and data will be scheduled for deletion. You have 30 days to change your mind."
   - Add: recurring transactions continue to post during the grace period so cancelling leaves a complete ledger, but push reminders are paused.
3. "What will be deleted": profile, transactions, categories, recurring schedules, receipt images, and push token.
4. "Sign-in methods": read from `session.user.identities`; map `email` → "Email", `google` → "Google", `apple` → "Apple", `facebook` → "Facebook". If identities are missing, show the account email. Copy: "You will lose access through every method listed here."
5. Subscription warning, always visible when signed in:
   - "Deleting your account does not cancel a Google Play subscription. Cancel it in Play or you will keep being charged."
   - A "Manage subscription" link opens `PLAY_STORE_SUBSCRIPTIONS_URL`.
   - Show the warning even when `isPro`/`isTrial` are false, because a purchase can be pending or state can be stale.
6. Retention note: "Purchase records and encrypted backups may be retained for accounting, tax, or disaster recovery, as described in the Privacy Policy."
7. Type-to-confirm field labelled `Type DELETE to confirm`. The submit button stays disabled until the trimmed value equals `DELETE` case-insensitively.
8. Buttons: "Cancel" and a danger "Schedule deletion".
9. While submitting, disable both buttons and show a spinner. On error, keep the modal open and show the error inline.

### 8.5 Pending screen

New `src/screens/DeletionPendingScreen.tsx`:

- Brand mark and title: "Account scheduled for deletion".
- Body: "Your account and data will be permanently deleted on <date>."
- "You can cancel any time before then."
- Primary button: "Cancel deletion".
- Secondary danger button: "Delete now".
- "Delete now" opens a native `Alert` confirmation ("Delete immediately? This cannot be undone."), then calls the function.
- Always show the Play subscription warning and a "Manage subscription" link, plus the retention note. The pending screen is the last signed-in surface before deletion, including for users who reach it from another device.
- The "Delete now" confirmation repeats the subscription warning and the fact that the account cannot be recovered.
- If `purge_after` has already passed, replace the cancel button with "Deletion is in progress" and keep only a sign-out action. The hourly job should remove the account within an hour.
- A small "Sign out" text action is available. Signing back in returns to this same screen while the request is pending.
- Cancel and delete-now failures show inline errors and keep the screen usable.
- Accessibility roles/labels on all actions; haptic feedback on the destructive confirmation if the existing haptics helpers cover it.

### 8.6 Analytics

Capture, without PII:

- `account_deletion_requested`
- `account_deletion_cancelled`
- `account_deleted`

No purge date or email in event properties.

## 9. Deletion semantics

- The 30-day clock starts when the request is first stored. Repeated requests return the original `purge_after`.
- During grace, the account is locked in the app but the auth user still exists. A session on another device is blocked the next time it loads or foregrounds. No DB-level write lock is added in this iteration; the purge still removes everything. This is an accepted limitation, documented below.
- Recurring items keep posting transactions and creating pending occurrences during grace. Push tokens are deleted at request time, so no reminders are sent. If the user cancels, Bootstrap re-registers the device token and the posted transactions remain, so cancelling does not leave a ledger gap. If the user never cancels, the purge removes everything.
- At purge: `receipt_jobs` rows and receipt objects are removed, then the auth user. The cascade removes `profiles`, `categories`, `transactions`, `transaction_items`, `recurring_items`, `recurring_occurrences`, `push_tokens`, `scan_usage`, and the `deletion_requests` row.
- The Vision backend does not retain receipt images after processing: the image is transient in the Redis queue and is removed when the worker dequeues it. `receipt_jobs` stores only status and extracted-result metadata, and the purge deletes those rows. A job already queued during the purge may still be processed, but its row is gone, so the result update affects no rows and the image is discarded.
- PostHog persons for the user ID and all `receipt_jobs` IDs are deleted before the auth user. PostHog processes the request asynchronously; the account deletion is not blocked on event cleanup.
- PostHog keeps a copy of `$ai_` event payloads for up to 30 days and retains deleted data in backups for their backup window. The privacy policy must disclose both.
- RevenueCat purchase records are not deleted. They are retained for accounting/tax and must be disclosed in the privacy policy. The app logs out of RevenueCat locally when the session ends.
- Supabase encrypted backups may retain deleted rows for the project's backup retention window. They are not used to restore individual accounts and must be disclosed in the privacy policy.

## 10. Play Console and release prerequisites (outside this iteration)

- Host the external web deletion resource and enter its URL in Play Console → App content → Data safety.
- Update the privacy policy with the deletion process, the 30-day grace period, RevenueCat purchase-record retention, PostHog AI-event copy retention (up to 30 days), and backup retention.
- Configure the Edge Function secrets `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, and `POSTHOG_API_HOST`. Without them the purge fails closed rather than deleting the auth user while leaving PostHog data behind.
- The app cannot be submitted to Play until the web resource and privacy policy exist, even though the in-app flow ships first.

## 11. Testing

Unit tests:

- `src/data/repositories/__tests__/deletionRepo.test.ts` — each action invokes the function with the right body and maps results/errors.
- `src/lib/__tests__/deletion.test.ts` — `formatPurgeDate`, `daysUntilPurge` (including past dates).
- `src/context/__tests__/DeletionContext.test.tsx` — loading, no request, pending, cancel, delete-now, query failure fails open, cancel remounts Bootstrap and re-registers the push token.
- `src/components/__tests__/DeleteAccountModal.test.tsx` — submit disabled until `DELETE`; linked methods rendered; subscription warning present; error keeps the modal open.
- `src/screens/__tests__/DeletionPendingScreen.test.tsx` — date copy, cancel calls the API, delete-now requires confirmation, subscription warning and manage link are present, cancel is hidden after the deadline.
- Deleted auth user on another device signs out instead of showing a bootstrap error.
- `cancel` after `purge_after` returns 409 and leaves the pending row untouched.
- `supabase/functions/__tests__/deletion.test.ts` — `isDueForPurge`, `receiptPaths`, `listReceiptJobIds`, `deleteReceiptJobs`, and pagination index handling.
- `supabase/functions/__tests__/posthog.test.ts` — 1000-ID chunking, 202 success, `deletion_errors` failure, missing configuration, and `persons_found: 0` treated as success.

Integration checks (manual, against a disposable account):

1. Request deletion in the app → pending screen appears; `deletion_requests` has one pending row; `purge_after` is 30 days out.
2. Cancel → app loads normally; row is `cancelled`; the device push token is re-registered; recurring transactions posted during the grace period are still present.
3. Request again → the same row returns to `pending`; no duplicate row; the push token is deleted again.
4. Delete now → auth user gone; all app tables empty for that user; `receipt_jobs` and `scan_usage` have no rows for that user; `receipts/<uid>/` empty; app returns to login.
5. Set `purge_after` in the past, invoke `purge-deletion-requests` with the cron secret → same cleanup happens.
6. User A cannot read or affect user B's request (RLS).
7. Delete now → PostHog has no person for the user ID or any of that user's job IDs (`GET /persons?distinct_id=...`).
8. Web build: pending screen and modal stay inside the 430 px frame.

CI runs `npm test -- --runInBand` and `npx tsc --noEmit`. `supabase/functions` is excluded from the root tsconfig; the shared helpers are exercised through Jest like `_shared/recurrence.ts` today.

## 12. Rollout

1. Apply the migration.
2. Deploy `delete-account` and `purge-deletion-requests`.
3. Set the Edge Function secrets `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, and `POSTHOG_API_HOST` (API host, not ingestion host).
4. Confirm `CRON_SECRET` is set; create an hourly Supabase Cron job calling the purge function with `x-cron-secret`, matching the `process-recurring` setup.
5. Run the manual integration checks with a disposable account.
6. Ship the app; keep Play submission blocked until §10 is complete.

## 13. Decisions left to the builder

- Exact modal/screen layout and copy length, using the existing modals and brand tokens as the reference.
- Whether the Profile row lives under "General" or a new "Account" heading, as long as it is clearly separated from Sign out.
- Loading/error presentation details inside the modal and pending screen.
- Whether to add a foreground re-check interval in addition to `AppState`; the `AppState` check is required.
- Test mocks and fixtures, following the existing `react-test-renderer` patterns.

## 14. Known limitation

The app-level lock does not prevent a device that stays open mid-session from making API calls during the grace period. Tokens expire normally, and every fresh app load or foreground check shows the pending screen. A database-level RLS guard that blocks reads/writes for pending accounts would close this gap but would require touching every user-table policy and the storage policies; it is deliberately left out of this iteration.
