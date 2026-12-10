# 02 — Authentication and Identity

Implementation status: Implemented; live provider matrix verified 2026-12-10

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
- Decide whether the app shows login or an anonymous session.

## Main files

- `src/context/AuthContext.tsx` — session state, auth actions, deep-link handling, PostHog identity.
- `src/context/session.ts` — initial session/anonymous-session resolution.
- `src/lib/supabase.ts` — Supabase client, PKCE, storage adapter.
- `src/lib/reviewerEmail.ts` — identifies the Play reviewer account.
- `src/screens/LoginScreen.tsx` — email, Google, Facebook, and reviewer entry points.
- `src/services/googleAuth.ts` — native Google SDK → Supabase ID-token exchange.
- `src/lib/notifications.ts` — push-token cleanup on sign-out.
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

## Known gaps

- Facebook is visible in the login UI while the Supabase provider is disabled.
- No manual link/unlink UI for Google/Apple identities.
- Apple sign-in is not configured (iOS is out of scope).
- Account deletion is not implemented yet; see the Android gap audit.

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

## Related documentation

- [[2026-09-16-hide-login-anonymous-auth-design]]
- [[2026-10-31-native-google-signin-design]]
- [[2026-09-16-hide-login-anonymous-auth]]
- [[2026-10-31-native-google-signin]]
- Cross-module: [[2026-09-13-supabase-auth-database-design]]
- Cross-module: [[2026-09-13-supabase-auth-database]]
- [[architecture-index|Back to architecture index]]
