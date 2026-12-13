# 02 — Authentication and Identity

Implementation status: Implemented; live provider matrix verified 2026-12-10; account deletion live 2026-12-12 — migration, Edge Functions, PostHog secrets, and hourly purge cron deployed, request/cancel/delete-now verified end-to-end; app build and external web deletion page pending

## Purpose

Own user authentication, session restoration, identity propagation, and login surfaces across web and native.

## Responsibilities

- Restore, persist, and refresh Supabase sessions.
- Support browser OAuth on web.
- Support native Google Sign-In through Google Play Services / iOS Google SDK.
- Support email OTP/magic links.
- Support the Play reviewer email/password path.
- Handle deep links and PKCE code exchange.
- Keep the UI aligned with the providers that are actually enabled.
- Keep PostHog identity synchronized with the Supabase user.
- Remove the device push token on sign-out.
- Clear the cached Google account on sign-out so the next Google sign-in shows the account picker.
- Own account-deletion requests, the 30-day pending state, and local sign-out after a purge.
- Decide whether the app shows login or an anonymous session.

## Main files

- `src/context/AuthContext.tsx` — session state, auth actions, deep-link handling, PostHog identity.
- `src/context/session.ts` — initial session/anonymous-session resolution.
- `src/lib/supabase.ts` — Supabase client, PKCE, storage adapter.
- `src/lib/reviewerEmail.ts` — identifies the Play reviewer account.
- `src/screens/LoginScreen.tsx` — email, Google, Facebook, and reviewer entry points.
- `src/services/googleAuth.ts` — native Google SDK → Supabase ID-token exchange; clears the cached Google account on sign-out.
- `src/lib/notifications.ts` — push-token cleanup on sign-out.
- `src/context/DeletionContext.tsx` — deletion request state, app-wide pending gate, cancel/delete-now actions.
- `src/components/DeletionGate.tsx` — renders the pending screen instead of the app while a request is pending.
- `src/screens/DeletionPendingScreen.tsx` — grace-period screen with cancel, delete-now, and sign-out.
- `src/components/DeleteAccountModal.tsx` — confirmation with type-to-confirm, linked sign-in methods, and the Play warning.
- `src/data/repositories/deletionRepo.ts` — reads `deletion_requests`, invokes `delete-account`.
- `supabase/functions/delete-account/` — request, cancel, and delete-now actions.
- `supabase/functions/purge-deletion-requests/` — hourly cron purge.
- `supabase/functions/_shared/deletion.ts` — purge order helpers (`purgeUser`, storage pagination).
- `supabase/functions/_shared/posthog.ts` — PostHog person deletion in chunks of 1000.
- `supabase/migrations/20261211000000_account_deletion.sql` — `deletion_requests` table, index, and RLS.
- `src/config.ts` — `SHOW_AUTH_UI` and backend URL resolution.

## Login methods

Live provider status comes from the Supabase project settings (`/auth/v1/settings`), checked 2026-12-10.

| Method | Entry point | Platform | Status | Notes |
|---|---|---|---|---|
| Email magic link | email field → Continue | Android, web | **Enabled** | Normal path for users and reviewers. Sent via `signInWithOtp`; the link returns to the app/web origin. |
| Email + password | email equals `EXPO_PUBLIC_TEST_EMAIL` | Android, web | **Enabled for reviewer only** | The password field replaces the magic link for the Play reviewer account. The password is typed, never stored or bundled. |
| Google | Continue with Google | Android native; web OAuth | **Enabled** | Android uses the Google SDK then `supabase.auth.signInWithIdToken`; web uses browser OAuth. iOS client ID is deferred. |
| Facebook | Continue with Facebook | Native browser OAuth; web OAuth | **Disabled in Supabase** | The button is currently visible in `LoginScreen`, but the provider is off; tapping it fails until Facebook is enabled. |
| Apple | none | — | **Not implemented** | Supabase Apple provider is off. iOS is out of scope for now; an Apple private-relay email would be a separate account unless manually linked. |

Provider settings on the live project: `email: true`, `google: true`, `facebook: false`, `apple: false`, `mailer_autoconfirm: false`, `disable_signup: false`.

## Authentication flows

### Browser OAuth

Used on web for Google, and on all platforms for Facebook when the provider is enabled.

```text
LoginScreen
  → AuthContext.signInWithProvider
  → supabase.auth.signInWithOAuth
  → provider
  → Supabase callback
  → app / browser session
```

### Native Google

```text
Google button
  → GoogleSignin.signIn
  → Google ID token
  → supabase.auth.signInWithIdToken({ provider: 'google' })
  → Supabase session
```

Native Google requires:

- an Android OAuth client with the package name and EAS keystore SHA-1,
- an iOS OAuth client and reversed URL scheme for iOS,
- the Web client ID as the token audience,
- an EAS development/production build.

### Email OTP / magic link

```text
email → supabase.auth.signInWithOtp
     → email link → app deep link (prettycash://auth/callback)
     → exchangeCodeForSession
```

This is a magic-link flow, not a password signup. If the email already belongs to a confirmed user created with Google, Supabase sends the magic link and signs into that same user. The “no email sent / obfuscated response” behaviour applies to email/password signup, not to the magic-link endpoint.

### Identity linking

Supabase's default linking domain automatically links identities with the same **verified** email to one `auth.users` user:

- Email magic link → Google with the same verified email: same user, same profile, transactions and RevenueCat customer.
- Google → email magic link with the same verified email: same user.
- Apple “Hide My Email” returns a private relay address, which is a different email and therefore a different user unless manual linking is added.
- The app does not currently expose `getUserIdentities`, `linkIdentity`, or `unlinkIdentity`; users cannot merge accounts manually.

## Identity and analytics

`AuthProvider` subscribes to Supabase auth changes. When a user signs in, PostHog receives `identify(user.id, { email, name })`; on sign-out, PostHog resets. Email, display name, and Google/Facebook metadata are read from the Supabase user.

## Account deletion

Google Play's User Data policy requires a readily discoverable way to delete an account and its data. The in-app flow lives in Profile and grants a 30-day grace period. The external web deletion resource that Play also requires is **not built yet**; see the rollout note at the end of this section.

### Flow

```text
Profile "Delete account"
  → DeleteAccountModal (type DELETE, linked sign-in methods, Play warning)
  → DeletionProvider.requestDeletion
  → delete-account Edge Function { action: 'request' } (JWT verified)
  → deletion_requests row: pending, purge_after = now + 30 days
  → DeletionPendingScreen locks the app for the grace period

during grace
  → "Cancel deletion" → delete-account { action: 'cancel' }     → status = cancelled
  → "Delete now"      → delete-account { action: 'delete-now' } → purge immediately
  → deadline passed   → purge-deletion-requests (hourly Cron)   → purge
```

- `delete-account` establishes identity with `auth.getUser()` on a user-scoped client; the caller's `user.id` is never read from the request body.
- `deletion_requests.user_id` is the primary key, so a user can never accumulate duplicate rows. Re-requesting after a cancel reuses the row with a fresh 30-day clock; repeated requests while pending return the original `purge_after` and never extend the grace period.
- `request` deletes the caller's `push_tokens` rows, so reminders stop during grace. On `cancel`, the app re-registers the device token when `Bootstrap` remounts.
- `DeletionGate` sits **before** `Bootstrap`, so a pending account never loads or seeds profile or category data. A query failure fails open: a network blip must not lock a user out, because the scheduled purge still runs.
- Recurring items keep posting transactions during grace, so cancelling leaves a complete ledger rather than a gap.
- Cancel succeeds only while the row is pending and `purge_after > now()`. After the deadline `delete-account` returns 409 and the pending screen shows "Deletion is in progress" with sign-out only.
- A purged auth user on another device lands on login: the provider checks `auth.getUser()` and local sign-out falls back to `signOut({ scope: 'local' })`.

### Purge order

The hourly `purge-deletion-requests` Edge Function (`verify_jwt = false`, requires `x-cron-secret` equal to `CRON_SECRET`, up to 50 due rows per run) calls `purgeUser` from `supabase/functions/_shared/deletion.ts`:

1. **PostHog persons** — the Supabase user ID plus every `receipt_jobs.id` for that user, because backend `$ai_generation` events use the job ID as their distinct ID. Chunked at 1000 IDs; missing configuration fails closed.
2. **`receipt_jobs` rows** — the table is backend-owned with `user_id on delete set null`, so deleting the auth user first would orphan job rows and their extracted results.
3. **Receipt storage objects** under `receipts/<user_id>/` — `storage.objects` does not cascade from `auth.users`.
4. **The auth user** via `admin.auth.admin.deleteUser`, whose cascade removes `profiles`, `categories`, `transactions`, `transaction_items`, `recurring_items`, `recurring_occurrences`, `push_tokens`, `scan_usage`, and the `deletion_requests` row.

The UID is the only key to the storage prefix and the job rows, so steps 1–3 must succeed before step 4. If PostHog, `receipt_jobs`, or storage removal fails, the function leaves the auth user in place and the next hourly run retries; the job is idempotent and an already-missing auth user counts as success. The purge never touches RevenueCat purchase records or Supabase backups; both are retained and must be disclosed in the privacy policy.

### Rollout

1. Apply the migration `20261211000000_account_deletion.sql` (`supabase db push` or the SQL editor).
2. Deploy both Edge Functions: `supabase functions deploy delete-account` and `supabase functions deploy purge-deletion-requests`.
3. Set the function secrets `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, and `POSTHOG_API_HOST` (the API host, e.g. `https://us.posthog.com`, not the ingestion host). The personal key needs the `person:write` scope.
4. Confirm `CRON_SECRET` is set, then create an hourly Supabase Cron job calling `purge-deletion-requests` with the `x-cron-secret` header, matching the `process-recurring` setup.
5. Run the spec's manual integration checks against a disposable account (request, cancel, re-request, delete-now, cron purge, RLS isolation, PostHog person removal, web 430 px frame).
6. Keep the Play submission blocked until the external web deletion page is hosted and its URL is entered in Play Console → App content → Data safety, and the privacy policy covers the grace period, RevenueCat purchase-record retention, PostHog AI-event copy retention, and backup retention.

## Known gaps

- Facebook is visible in the login UI while the Supabase provider is disabled.
- No manual link/unlink UI for Google/Apple identities.
- Apple sign-in is not configured (iOS is out of scope).
- Account deletion is implemented in the app. The external web deletion resource required by Play is not built, so Play submission stays blocked on that page and the privacy-policy update.
- The app-level pending lock does not block a device that stays open mid-session; every fresh load or foreground re-check shows the pending screen, and the purge still removes everything.

## Error handling

- Rate-limit errors are translated by `getAuthErrorMessage`.
- Google cancellation returns silently.
- Missing native module in Expo Go produces a development-build-required error.
- Deep-link errors set `authError`.
- Initial session failures surface through the bootstrap/auth error surface.

## Play reviewer sign-in

Normal accounts use the email magic link and never have a password. The single reviewer account is identified by `EXPO_PUBLIC_TEST_EMAIL`:

```text
typed email == reviewer email  → password field appears → signInWithPassword
any other email                → signInWithOtp (unchanged)
```

`src/lib/reviewerEmail.ts` compares normalized addresses. The password is typed by the reviewer and never stored or bundled; only the reviewer email ships in the build.

Create the reviewer account in Supabase, confirm its email and set a password, then enter the same credentials under **Play Console → App access**. Use a dedicated account with no real user data and no admin rights.

## Development login bypass

Set the following in the local `.env`:

```text
DEV_LOGIN_OFF=true
```

`app.config.ts` exposes this as `extra.devLoginOff`. On development builds (`__DEV__`), `src/config.ts` then sets `SHOW_AUTH_UI = false`, so `resolveInitialSession(false)` creates an anonymous Supabase session instead of showing `LoginScreen`.

This is intentionally ignored in production builds. Anonymous sign-ins must be enabled in Supabase for this to work.

## Boundaries

- Auth owns identity and session; it does not own profile fields beyond the initial creation call.
- Data RLS and profile persistence live in the data platform.
- Push-token registration lives in the foundation bootstrap; sign-out cleanup lives here.
- Account deletion owns the pending state and the purge. It never cancels a Google Play subscription or deletes RevenueCat purchase records, and the UI warns accordingly.

## Related documentation

- [[2026-09-16-hide-login-anonymous-auth-design]]
- [[2026-10-31-native-google-signin-design]]
- [[2026-12-10-account-deletion-design]]
- [[2026-09-16-hide-login-anonymous-auth]]
- [[2026-10-31-native-google-signin]]
- [[2026-12-11-account-deletion]]
- Cross-module: [[2026-09-13-supabase-auth-database-design]]
- Cross-module: [[2026-09-13-supabase-auth-database]]
- [[architecture-index|Back to architecture index]]
