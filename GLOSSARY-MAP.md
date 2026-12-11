# Glossary Map

## Contexts

PrettyCash has one bounded context: the personal ledger. Receipt analysis, recurring scheduling, account access, and billing are satellite workflows that share the core ledger vocabulary. They add their own terms but do not define separate meanings for **Transaction**, **Category**, **Month**, or **Transaction Type**.

- [PrettyCash](./GLOSSARY.md) — the whole product: ledger, receipts, recurring schedules, access, billing, and planned account deletion.

## Sections and code areas

| Glossary section | Governs | Primary code areas |
|---|---|---|
| Ledger | transactions, categories, months, insights | `src/types/index.ts`, `src/types/category.ts`, `src/data/repositories/`, `src/utils/aggregate.ts`, `src/utils/insights.ts`, `src/screens/HomeScreen.tsx`, `src/screens/InsightsScreen.tsx` |
| Receipts and AI | captures, receipt analysis, drafts, auto-categorization | `src/services/receiptAnalysis.ts`, `src/components/AddTransactionSheet.tsx`, `src/components/AnalysisProgress.tsx`, `src/components/AnalysisErrorCard.tsx`, `src/data/repositories/storageRepo.ts` |
| Recurring | recurring items, occurrences, posting, reminders | `src/context/PendingRecurringContext.tsx`, `src/components/AddRecurringModal.tsx`, `src/components/RecurringConfirmationModal.tsx`, `supabase/functions/process-recurring/`, `supabase/migrations/20261031000000_recurring_schedule.sql`, `supabase/migrations/20261031000100_recurring_rpcs.sql` |
| Account and access | users, profiles, sessions, sign-in methods | `src/context/AuthContext.tsx`, `src/context/session.ts`, `src/screens/LoginScreen.tsx`, `src/services/googleAuth.ts`, `src/lib/reviewerEmail.ts`, `supabase/migrations/20260913000000_init.sql` |
| Billing | subscriptions, entitlements, Pro, trials, paywall | `src/context/SubscriptionContext.tsx`, `src/lib/entitlement.ts`, `src/lib/revenuecatKey.ts`, `src/lib/paywallResult.ts`, `src/services/billing.ts` |
| Account deletion (planned) | deletion requests, grace period, purge | `docs/specs/02-authentication/2026-12-10-account-deletion-design.md` (no implementation yet) |
| Analytics | PostHog events and traces | `src/lib/posthog.ts`, `src/context/TransactionsContext.tsx`, `src/services/receiptAnalysis.ts` |

## Relationships

- **Ledger → Receipts**: **Receipt Analysis** produces a **Receipt Draft**, which becomes a **Transaction** with a **Receipt**.
- **Ledger → Recurring**: a **Recurring Item** produces **Recurring Occurrences**; **Post** creates a **Transaction**.
- **Ledger → Insights**: **Insights** reads **Transactions** and **Categories** grouped by **Month**; it writes nothing.
- **Account → everything**: a **User** owns every **Transaction**, **Category**, **Recurring Item**, and **Push Token**; a **Profile** is one-to-one with the **User**.
- **Billing → Receipts**: **PrettyCash Pro** gates **Receipt Analysis**; **Scan Access** is the app's derived boolean.
- **Account deletion → all**: a **Purge** removes **Receipt Images** and then the **User**, cascading the ledger, recurring data, and push tokens.
- **Analytics** observes every section but owns no domain data.

## Known gaps

The glossary records the agreed meaning; these are places where the current code still differs.

- **User Timezone**: the glossary defines a stable, user-controlled home timezone. The app currently overwrites the stored zone with the latest foregrounded device on every start or foreground (`App.tsx:170-187`). Planned: a Profile timezone row with “Use device time zone,” and no automatic overwrite.
- **Recurring Reminders**: the glossary says `notifications_enabled` gates delivery. `process-recurring` currently does not read it, so the “Payment Reminders” switch has no effect.
- **Monthly balance**: the glossary uses **Month Balance**. Home still labels the value “Total balance.”
- **Uncategorized**: the glossary treats it as the real expense system category plus the income display fallback. Insights can currently show a separate synthetic Uncategorized bucket alongside the real one.
- **Account deletion**: the glossary section is planned; no schema or code exists.

## External vocabularies

These are integration terms, not PrettyCash domain terms:

- **RevenueCat**: **CustomerInfo**, **Offering**, **Entitlement**, **RevenueCat Customer**.
- **Google Play**: **Subscription**, **Plan**, **Billing Grace Period**, **Manage Subscription**.
- **Supabase**: **User**, **Session**, **Sign-in Method**, **Magic Link**.
- **PostHog**: **Analytics Event**, **Distinct ID**, **AI Generation Trace**.
