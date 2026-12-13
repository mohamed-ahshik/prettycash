# Google Account Picker After Sign-Out

Implementation status: Implemented; multi-account device verification pending

## Problem

On Android, Google sign-in caches the first account selected by the user. After signing out of
PrettyCash and tapping **Continue with Google** again, the Gmail account picker does not reopen; the
app silently signs in with the same account. Testers with multiple Google accounts on the device
cannot switch accounts.

## Root cause

Google Play Services, not the app or the `@react-native-google-signin/google-signin` wrapper, remembers
the account selected for the app. The wrapper's `signIn()` (`src/services/googleAuth.ts`) delegates to
the native interactive sign-in and never clears that state. PrettyCash's `signOut()`
(`src/context/AuthContext.tsx`) only clears the Supabase session, so Google keeps the account cached.

Google's `GoogleSignInClient.signOut()` documentation states it "clears the account previously selected
by the user and a future sign in attempt will require the user pick an account again."

Two independent confirmation checks agreed:

- No `GoogleSignin.signOut`, `revokeAccess`, or `signInSilently` call exists in the app.
- The installed library is a passthrough; `signOut()` maps to the GMS `GoogleSignInClient.signOut()`.
- Upstream issues #680, #609, #675, #997, and #1208 describe the same symptom and resolve it with
  `signOut()` on logout.

## Goal

After a user signs out of PrettyCash, the next **Continue with Google** shows the Android Gmail account
picker, so the user can choose any Google account on the device.

## Approach

1. Add `signOutFromGoogle()` to `src/services/googleAuth.ts`:
   - no-op on web or when the native module/web client ID is unavailable;
   - call `GoogleSignin.configure()` first (native `signOut()` rejects with
     `"apiClient is null - call configure() first"` on a cold start);
   - call `GoogleSignin.signOut()`;
   - swallow errors — signing out of PrettyCash must never be blocked by Google state.
2. Call `signOutFromGoogle()` from `AuthContext.signOut()` before the Supabase sign-out, best-effort.
   This covers Profile sign-out, the account-deletion pending flow, and any other caller.
3. Do not call `revokeAccess()` during normal sign-out. It removes PrettyCash from the user's
   authorized apps, forces a fresh consent screen, and can fail offline. Keep it only for a future
   explicit "disconnect Google" action.
4. Do not set `ConfigureParams.accountName`; it pins an account and would recreate the bug.

## Behavior

- Sign out of PrettyCash → next Google sign-in shows the account picker.
- Google sign-out failure (offline, module absent, no configured client, no previous Google session)
  is ignored; Supabase sign-out still completes.
- First-time Google sign-in, cancellation handling, and the Supabase ID-token exchange are unchanged.
- Email/password and Facebook flows are unchanged.

## Testing

- Extend `src/services/__tests__/googleAuth.test.ts`:
  - existing module mock gains `signOut: jest.fn()`;
  - configures before sign-out;
  - signs out on native;
  - no-op on web / missing module / missing client ID;
  - swallows a rejected `signOut()`.
- Manual device check on a phone with **two or more Google accounts**:
  1. Sign in with account A.
  2. Sign out of PrettyCash.
  3. Tap Continue with Google → picker appears.
  4. Sign in with account B.
  5. Repeat to confirm it is stable.
- Regression: first-time sign-in still works; cancelling the picker still returns silently.

## Out of scope

- `revokeAccess()` / "disconnect Google account" UX.
- Web OAuth account selection (`prompt: 'select_account'`). The web `signInWithOAuth` path can also
  skip the chooser when the browser already has a Google session; track that separately.
- Migrating to Credential Manager / Universal Sign In.
- iOS verification (no iOS build in this release).

## Risks

- A single-account device cannot show a choice even after `signOut()`; verification needs a
  multi-account device.
- `signOut()` clears the selected account but does not revoke the OAuth grant. That is expected.
- If `configure()` runs with a stale or invalid web client ID, the Google call fails; the helper must
  swallow it.

## References

- `src/context/AuthContext.tsx` — `signOut`
- `src/services/googleAuth.ts` — native Google flow
- `src/services/__tests__/googleAuth.test.ts`
- `docs/specs/02-authentication/2026-10-31-native-google-signin-design.md`
- Upstream: https://github.com/react-native-google-signin/google-signin/issues/680
- Google `GoogleSignInClient.signOut()` reference (legacy GMS)
