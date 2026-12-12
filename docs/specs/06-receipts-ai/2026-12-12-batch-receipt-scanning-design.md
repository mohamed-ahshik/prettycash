---
title: "Batch Receipt Scanning"
type: spec
status: implemented
date: 2026-12-12
section: receipts
tags:
  - prettycash
  - spec
  - receipts
  - batch
  - scanning
---

# PrettyCash — Batch Receipt Scanning

**Date:** 2026-12-12
**Status:** Implemented in code
**Implementation status:** Implemented in code 2026-12-12. Migration, native rebuild, and the manual device matrix remain rollout steps.

---

## Related

- Architecture: [[06-receipts-ai]], [[04-home]], [[03-data-platform]], [[05-transactions]]
- Split add entry: [[2026-10-24-split-add-button-design]]
- Async analysis: [[2026-09-13-async-receipt-analysis-design]]
- Retry and idempotency: [[2026-10-24-receipt-analysis-retry-design]]
- Analyzing stages: [[2026-10-25-analyzing-stages-design]]
- ADR: `docs/adr/0001-local-only-batch-drafts.md`
- Web extension: [[2026-12-12-batch-receipt-scanning-web-design]] (proposed)
- Design reference: external screenshots, mapped to `src/theme` tokens; not committed.

## 1. Objective

Let a user scan one or many receipts in one session, leave the capture screen immediately, and review
the results later without blocking the app, losing images, or corrupting totals.

The flow has four parts:

1. Capture 1–10 receipts from the camera or gallery.
2. Send and analyze at most two receipts at a time.
3. Keep finished analyses as local drafts until the user confirms them.
4. Confirm, edit, retry, or remove each receipt independently.

## 2. Decisions

| Area | Decision |
|---|---|
| Platform | Mobile only. Web keeps the current single-image flow. |
| Entry | Existing center add button. Mobile: camera tap scans, hold 2s opens gallery. Web: camera tap opens Take photo / Choose photos / Enter manually. No separate “Scan Receipts” button. |
| Camera | System camera loop. No `expo-camera`. |
| Gallery | Multi-select, up to 10. Submission starts immediately. |
| Batch size | 10 for camera and gallery. |
| Concurrency | 2 active pipeline slots. A slot covers send + poll. |
| Image | Resize long edge to 1600 px, JPEG quality 0.7, before storage. |
| Capture persistence | Save each capture immediately; discard unsent captures on app close. |
| Submitted jobs | Persist and resume after app close. |
| Drafts | Local only, per user, no expiry. |
| Sign-out | Delete the user’s queue and files; cancel in-flight work. |
| Queue lifetime | In-app, persisted. No OS background task. |
| Auto-open | Never. Home card, Home banner, and Home tab indicator. |
| Completion state | Every valid finished analysis is Ready. No confidence gating. |
| Warning | Amber “Check total” chip is visual only; it does not block confirm when required fields exist. |
| Confirm all | Confirms every valid Ready receipt, including `items_mismatch` warnings. Skips invalid, Reading, and Failed. |
| Failed actions | Retry + Edit in the row. Retake and Remove live inside Edit. |
| Confirm idempotency | Atomic RPC + unique `transactions.capture_id` per user. |
| Quota | Gate on `isReady` and `canScan` before opening camera or gallery. |
| Draft entry | Home card + Home-only banner + Home tab indicator. |
| Backend | No Vision API change. One Supabase migration + confirm RPC. |

## 3. Terms

**Batch**:
One capture session with 1–10 receipts.

**Capture**:
An image taken or picked, before the user taps Scan now.

**Draft**:
A finished analysis that waits for confirmation. It is local to the device.

**Job**:
One asynchronous receipt-analysis request in the vision backend.

**Ready**:
A job that finished and can be confirmed.

**Failed**:
A job that cannot produce a draft without retry, retake, or manual entry.

**Owner**:
The Supabase user ID that created the batch item. It never changes for that item.

## 4. Current and Target Behavior

| Area | Current | Target |
|---|---|---|
| Camera | One image, then analyze | 1–10 images per session |
| Gallery | One image | Multi-select, up to 10 |
| Analysis | One blocking sheet | Two-slot queue, non-blocking |
| Result | Immediate transaction form | Local draft, confirm later |
| Failure | One sheet, start over | Per-receipt Retry / Edit / Remove |
| Totals | Every transaction counts | Drafts are not transactions until confirmed |
| Home | One list | “Ready to confirm” card above the list |

The old single-image camera/gallery flow does **not** auto-open a form. A single receipt follows the
same Scan now → Home card path. Manual entry still opens the form directly.

## 5. User Flows

### 5.1 Entry and quota

The center add button keeps its camera/pen split.

- **Mobile:** tapping the camera starts a batch; holding it for 2 seconds opens the gallery.
- **Web:** tapping the camera opens a direct tap menu with **Take photo**, **Choose photos**, and
  **Enter manually**. The menu is required because browsers block file pickers opened from a timer.
- The pencil side remains a direct manual shortcut on both platforms.

Every option is a direct tap on web; no camera or gallery file picker is hidden behind a long press.

Before the camera or gallery opens:

- `!isReady`: keep the entry disabled or show “Checking subscription…”. Do not launch.
- `isReady && canScan`: continue.
- `isReady && !canScan`: open the paywall. Do not launch.

A mid-batch `SUBSCRIPTION_REQUIRED` error stops the queue and opens the paywall once. See §9.

### 5.2 Camera

Use the system camera (`ImagePicker.launchCameraAsync`) with
`preferredAssetRepresentationMode: Compatible` on iOS. Do not add `expo-camera`.

```text
center add → Add menu → Take photo → camera → photo
  → capture bar: thumbnails, “Scan now (N)”, “+ Add another”, close
  → + Add another reopens the system camera and increments N
  → Scan now submits all captures and closes the bar
  → close asks “Discard N photos?” and deletes them
```

- The capture bar is a bottom sheet. It shows thumbnails, count, and the two actions.
- Maximum 10. At 10, disable **+ Add another** and show “10 of 10”.
- Each capture is copied to the user’s session folder immediately and saved in the session store.
- Backgrounding the app keeps the session. A cold start deletes unreferenced session captures; see
  §6.4. A pending Android picker result is recovered with `getPendingResultAsync` when possible.
- The hint copy is: **“Photos are discarded if you close the app before scanning.”**

### 5.3 Gallery

On mobile, hold the camera for 2 seconds to open the multi-select picker. On web, choose
**Choose photos** from the add menu. Both open the same multi-select behavior:

```text
launchImageLibraryAsync({
  mediaTypes: ['images'],
  allowsMultipleSelection: true,
  selectionLimit: 10,
  quality: 1,
  preferredAssetRepresentationMode: 'compatible',
})
```

Picking 1 or N images submits them immediately. There is no Scan now step. Each image is copied,
resized, stored, and queued.

### 5.4 Capture bar

- Header: “N of 10”.
- Horizontal thumbnails; tap to retake or remove.
- **Scan now (N)**: promote the session files, persist the queue, then start the workers.
- **+ Add another**: reopen the camera.
- Close: confirm discard when N > 0.
- No upload starts before Scan now.

### 5.5 Queue

On submit, each capture becomes a `BatchItem` with status `queued`.

```text
queued → sending → reading → ready
                        ↘ failed
```

- `sending` is the Vision POST. `reading` starts when `onJobId` provides the job ID.
- Storage upload to Supabase happens only at confirm. It is not part of this state machine.
- Two **pipeline slots** process items FIFO. A slot covers send + poll; there is no unlimited poll
  concurrency.
- `requestId` is generated before the POST and saved. It is reused on enqueue retry.
- The POST uses `analyzeReceipt` with `Idempotency-Key`.
- Auto-categorization: read the profile's `autoCategorize` and the expense categories once per batch.
  Build the same `buildCategoryPayload` as `AddTransactionSheet` and pass `autoCategorize` and
  `categories` to `analyzeReceipt`. On confirm, validate the draft category with
  `selectInitialCategoryId`; a deleted category falls back to Uncategorized.
- Persist `jobId` inside `onJobId` before the promise resolves. `analyzeReceipt` internally polls;
  `resumeReceiptAnalysis(jobId)` is the resume path.
- Every transition is written through the single-writer store before the next step.

### 5.6 App close and relaunch

- Unsent captures: deleted on cold start unless a queue item references them.
- `queued`: send again with the same `requestId`.
- `sending`: reset to `queued` and send again.
- `reading` with a `jobId`: `resumeReceiptAnalysis(jobId)`. A job that finished while the app was
  closed is collected.
- `ready` and `failed`: unchanged.
- Backgrounding pauses the workers; foregrounding resumes them.
- A missing local file becomes `failed` with `error.code = 'PHOTO_MISSING'`; Edit and Remove remain.

### 5.7 Home card

Place a **Ready to confirm** card above **Daily transactions**. It is collapsed by default.

```text
Ready to confirm            [3]                         ⌄
[avatars] 3 receipts ready                    −$60.70
          1 needs details · 1 reading · 1 failed
          [Confirm all (3)]
View all (6) · 1 needs details · 1 reading · 1 failed   Review
```

- The collapsed summary shows the avatar stack, valid Ready count, status summary, valid Ready
  total, **Confirm all (N)**, and the **View all / Review** footer.
- Tapping the header expands the card into up to 3 individual rows.
- The card is shown only when at least one `ready` item exists, including items that need details.
  When only `reading`/`failed` items remain, the card hides and the Home banner carries the state.
- `ready` items that need details remain visible in the summary (`N needs details`) and in Edit.
- Expanded rows show up to 3, sorted **Ready > Failed > Reading/queued**. If more, use **View all (N)**.
- Header count, total, and **Confirm all (N)** count only **valid Ready** items.
- `items_mismatch` and missing optional fields do not block.
- `missing_name` or `missing_amount` show “Needs details” and are skipped by Confirm all; the row
  opens Edit.
- Tapping a Ready row opens Edit. **Confirm** confirms directly.
- Failed rows show the error and **Retry** / **Edit**. Remove is inside Edit.
- The card never shows amounts when balance visibility is hidden; use the existing mask.

### 5.8 Home banner and tab indicator

- A compact banner above the tab bar on Home only.
- Precedence: **Ready > Reading > Failed**.
  - Ready: “N receipts ready to review” + **Action needed**.
  - Reading: “Reading N receipts” + “X of Y done” + progress bar.
  - Failed only: “N receipts need attention”.
- The banner count `Y` is all active items; `X` is ready + failed (settled).
- Tapping opens the review.
- A separate badge on the Home tab is an **indicator only**, not an entry point. The current
  focused-tab dot stays untouched. The review opens from the card or banner.
- No auto-open.

### 5.9 Batch review

A single full-screen modal opened from the card or banner.

- Header: “Receipts” with the count and **Discard all**.
- Rows use the same layout as the Home card; all items are listed.
- **Confirm all (N)** confirms valid Ready items, including `items_mismatch` warnings.
- Individual **Confirm** confirms one valid item.
- Tapping a row opens Edit inside the same modal; do not nest a `BottomSheet` modal inside a
  full-screen modal on iOS.
- Edit uses a dedicated `ReceiptBatchEdit` component (BottomSheet + `TransactionForm`) that receives
  `captureId`, `localUri`, `receiptPath`, `receiptData`, and the draft. Do **not** reuse
  `AddTransactionSheet`'s analyze/capture path; it generates a new `captureId` and `requestId`, which
  breaks confirm idempotency. Pass the draft date and `selectInitialCategoryId` result as initial
  values.
- Failed rows show **Retry** / **Edit**.
- Reading rows show progress and **Cancel**.
- Ready and Failed rows have a **Remove** action in Edit.
- Each row shows a receipt thumbnail. Ready/Failed use the local URI; after a confirm upload, use a
  signed URL.
- **Discard all** asks for confirmation and deletes every local draft and file for the user, cancels
  in-flight work, and removes any remote object uploaded by a failed confirm.
- Empty state: “No receipts waiting.” Close on X, Android back, or when the last item leaves.

### 5.10 Failure

One failed receipt never stops the others.

- Failed items keep the local image and any partial draft.
- **Retry** follows the error matrix in §9.
- **Edit** opens the form with the partial draft, **Retake photo**, **Remove**, and manual fields.
- **Retake** replaces the image, resets the job, and queues the new image.
- Manual save uses the same `capture_id` and confirm path.
- `NOT_A_RECEIPT` has no Retry; only Edit/Retake.

## 6. Data Model

### 6.1 Local queue

```ts
type BatchItemStatus = 'queued' | 'sending' | 'reading' | 'ready' | 'failed';
type BatchWarning = 'items_mismatch' | 'missing_name' | 'missing_amount';

interface BatchItem {
  captureId: string;
  ownerId: string;
  localFileName: string; // relative to the user's receipt folder
  mimeType: 'image/jpeg';
  createdAt: number;
  updatedAt: number;
  scanDate?: string;
  scanTime?: string;
  useReceiptTime?: boolean;
  transactionDate?: string;
  transactionTime?: string;
  status: BatchItemStatus;
  requestId: string;
  jobId?: string;
  phase?: 'enqueue' | 'poll';
  draft?: ReceiptDraft;
  receiptData?: unknown;
  receiptPath?: string;
  warnings?: BatchWarning[];
  error?: { code: string; message: string; retryable: boolean };
  resumeOnPro?: boolean;
}
```

No `raw` blob is persisted. `draft` and `receiptData` are enough to build the transaction.

### 6.2 Storage layout

Per user:

```text
@prettycash/receiptBatch/v1/<userId>/index
@prettycash/receiptBatch/v1/<userId>/item/<captureId>
@prettycash/receiptCaptureSession/v1/<userId>
```

Files:

```text
<documentDirectory>/receipts/<userId>/<captureId>.jpg
<documentDirectory>/receipts/<userId>/session/<captureId>.jpg
```

- `localFileName` stores the relative name, never the absolute URI. Resolve it with
  `Paths.document`.
- Store each item under its own AsyncStorage key; the index holds `captureId`, `status`, and
  `updatedAt`. This avoids one large JSON write and lost updates.
- A single-writer store serializes reads and writes. Every mutation writes the item first, then the
  index.

### 6.3 Capture promotion

The submit sequence is fixed:

```text
1. Move each session file to the final folder.
2. Persist the queue item with the final relative name.
3. Delete the session file and session record.
```

On cold start, reconcile:

```text
queue item → final file exists? keep
           → final missing, session file exists? move it, keep
           → both missing? mark PHOTO_MISSING
session file not referenced by a queue item? delete
final file not referenced by a queue item? delete
```

This prevents the launch session purge from deleting a queued image.

### 6.4 Owner pin and auth changes

- Every item stores `ownerId`.
- Before every Vision request, storage upload, RPC call, or local write, assert
  `session.user.id === item.ownerId` and the current store generation.
- On `SIGNED_OUT` or a user change: cancel the queue and confirm loop, ignore late results, then
  delete the old user’s keys and files. Capture the previous user ID before the session becomes null.
- `deleteAccountNow` calls the same purge even if sign-out fails.
- `storageRepo.uploadReceipt` must accept the expected `ownerId` and verify it against
  `auth.getUser()` before writing.

### 6.5 Transaction confirm

Add a client key and an atomic RPC:

```sql
alter table public.transactions
  add column if not exists capture_id text;

create unique index if not exists transactions_user_capture_key
  on public.transactions (user_id, capture_id)
  where capture_id is not null;
```

`capture_id` is `text`, not `uuid`: `createId()` can return a non-UUID fallback on native.

```sql
create or replace function public.confirm_receipt_transaction(
  p_capture_id text,
  p_name text,
  p_date date,
  p_time text,
  p_category_id uuid,
  p_type text,
  p_amount numeric,
  p_icon text,
  p_note text,
  p_receipt_path text,
  p_receipt_data jsonb,
  p_items jsonb
) returns uuid
language plpgsql
security invoker
as $$
declare
  v_id uuid;
begin
  insert into public.transactions (
    capture_id, name, date, time, category_id, type, amount, icon, note,
    receipt_path, receipt_data
  ) values (
    p_capture_id, p_name, p_date, p_time, p_category_id, p_type, p_amount,
    p_icon, p_note, p_receipt_path, p_receipt_data
  )
  on conflict (user_id, capture_id) where capture_id is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id
    from public.transactions
    where user_id = auth.uid() and capture_id = p_capture_id;
    return v_id;
  end if;

  insert into public.transaction_items (transaction_id, name, quantity, price, position)
  select v_id, x.name, x.quantity, x.price, x.position
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb))
    as x(name text, quantity numeric, price numeric, position integer);

  return v_id;
end;
$$;
```

- The function inserts the transaction and its items in one transaction. A crash cannot leave a
  transaction without items.
- The client calls this RPC through a new `confirmReceiptTransaction(input)` repository function.
  It must **not** use the current `insertTransaction` path, which does not send `capture_id`.
- On success or conflict, delete the draft and local file. The remote receipt object stays because
  the transaction references it.
- On any other error, keep the item and its `receiptPath`; retry skips a second upload.
- Supabase errors are plain objects, not `Error` instances. Inspect `error.code`; `23505` is handled
  inside the RPC. Map other codes to a readable message and keep the draft.
- If an upload succeeded but the RPC failed, the item keeps `receiptPath`; **Remove** deletes the
  remote object.

### 6.6 Draft to transaction

A pure `draftToTransactionInput` maps the draft:

- `name`: trimmed merchant; empty → invalid, force Edit.
- `amount`: > 0; otherwise invalid, force Edit.
- `date`: the item’s local **scan date**, captured when the camera/gallery image was prepared.
  A manual date in Edit wins.
- `time`: the item’s local **scan time**, captured at the same moment. A manual time in Edit wins.
- `useReceiptTime`: only when the user taps **Use** on the “Receipt date/time” hint in Edit; then
  `date`/`time` come from `draft.date`/`draft.time` when present.
- `categoryId`: `selectInitialCategoryId(draft.categoryId, expenseCategories)`; a deleted category
  falls back to Uncategorized.
- `type`: `expense`.
- `icon`, `note`, `items`, `receiptData`: from the draft and analysis.
- `receiptPath`: from the confirm upload, if any.
- After a batch confirm, set the visible month to the month of the most recent confirmed receipt,
  matching the current single-receipt behavior.

`missing_name` and `missing_amount` are invalid; `items_mismatch` is valid and only warns.

The receipt date/time from analysis is retained on the item but is **not** the default transaction
date/time. It is offered in Edit as “Receipt: <date> · <time>” with a **Use** action. If the draft
has no receipt date/time, the hint is hidden and the scan values stay.

A pure warning helper computes:

- `missing_name`: trimmed merchant is empty.
- `missing_amount`: amount is not greater than zero.
- `items_mismatch`: `abs(sum(items.price) - amount) > max(0.01, 0.01 * amount)`.
- Missing date is not a warning; it defaults to today.

Display priority: missing name/amount → “Needs details”; otherwise items mismatch → “Check total”.

## 7. Queue Engine

New modules:

- `src/context/ReceiptBatchContext.tsx` — provider, `openReview`, `enqueue`, `retry`, `remove`,
  `confirm`.
- `src/services/receiptBatch/store.ts` — per-user store, serialized writes, generation.
- `src/services/receiptBatch/queue.ts` — two-slot FIFO runner, AppState pause/resume.
- `src/services/receiptBatch/images.ts` — copy, resize, promote, delete, resolve relative paths.
- `src/data/repositories/receiptBatchRepo.ts` — `confirmReceiptTransaction` RPC.

Mount `ReceiptBatchProvider` inside `AuthProvider`, `SubscriptionProvider`, `CategoriesProvider`, and
`TransactionsProvider`, above the navigator. It needs the session, `isReady`/`canScan`, categories,
and `confirmReceiptTransaction`.

Workers:

```text
slot 1: item → sending → reading → ready/failed
slot 2: item → sending → reading → ready/failed
```

A slot holds its item until the job settles. At most two Vision requests and two polls are active.
Confirm runs separately and sequentially.

## 8. Image Pipeline

Add:

- `expo-file-system`
- `expo-image-manipulator`

For each capture:

1. Copy the picker/camera asset to a session file.
2. Resize with `maxWidth: 1600, maxHeight: 1600`, JPEG quality 0.7.
3. Save as `<captureId>.jpg`.
4. Set `mimeType = 'image/jpeg'`, never the picker’s HEIC type.
5. Delete the temporary file.

Use `preferredAssetRepresentationMode: 'compatible'` for iOS. Process images serially. A prepare
failure marks that item failed with `PREPARE_FAILED`, Retake, and Remove; other items continue.

No image is uploaded to Supabase storage before confirm. This preserves the local-only ADR and
avoids orphaned receipt objects.

## 9. Retry, Quota, and Errors

`ReceiptAnalysisError` carries a `code` and a `phase`. Retry by case:

| Case | Action |
|---|---|
| Enqueue network error | Same `requestId`, send again |
| Poll network error or timeout with a `jobId` | `resumeReceiptAnalysis(jobId)`; no new request |
| Terminal backend failure (`FAILED`, `INTERNAL`) | New `requestId`, new job |
| `NOT_A_RECEIPT` | No Retry; Edit / Retake only |
| `SUBSCRIPTION_REQUIRED` | Stop the queue; paywall; `resumeOnPro = true` |
| Unauthorized / 401 | Stop; ask the user to sign in again; no paywall |
| `PHOTO_MISSING` / `PREPARE_FAILED` | Retake or Remove |

Paywall rules:

- Gate with `isReady` and `canScan`, never `canScan` alone.
- Match `error.code === 'SUBSCRIPTION_REQUIRED'`; do not treat every 403 as a paywall.
- Open the paywall once with a guard.
- After purchase or a successful entitlement refresh, requeue stopped items with the same
  `requestId`.
- If the user dismisses, keep an “Upgrade to continue” row that reopens the paywall.

## 10. UI and Brand

Use `src/theme` only. No hardcoded colors or font names.

| Element | Token |
|---|---|
| Card | `colors.card`, `radii.lg`, `colors.border`, `shadows.e1`, padding 20 |
| Header | `text.overline`, `colors.mutedForeground` |
| Count chip | `colors.secondary`, `colors.secondaryForeground` |
| Confirm all | `colors.primary`, `colors.primaryForeground` |
| Row Confirm | `colors.secondary`, `colors.secondaryForeground` |
| Amount | `text.money` + `text.bodyLg`/`fonts.semibold`, `colors.expenseText` |
| Reading | `colors.muted`, `colors.primary` progress, `colors.mutedForeground` |
| Failed | `colors.dangerSurface`, `colors.expenseText` |
| Warning | `colors.accent`, `colors.accentForeground` |
| Banner | `colors.card`, `colors.border`, `shadows.e1` |
| Scrim | `colors.overlay` |

- Use `useCurrency` and `formatSignedAmount`; never hardcode `$`.
- Use `useBalanceVisibility`; mask amounts when hidden, with an accessibility label.
- New components: `ReceiptBatchCard`, `ReceiptBatchRow`, `ReceiptBatchBanner`,
  `ReceiptBatchScreen`, `CaptureBar`, `ReceiptBatchEdit`.
- The review and edit share one full-screen modal with internal views; do not nest modals.
- Accessibility: buttons ≥44 px hit area, roles/labels for Confirm/Retry/Edit/Remove/Cancel, progress
  `accessibilityRole="progressbar"`, announcements for Ready/Failed, and dark-mode acceptance.
- The banner does not compete with the center FAB.

## 11. Analytics

PostHog events, no merchant or amount:

- `batch_started` — `{ source, count }`
- `batch_item_finished` — `{ status }`
- `batch_confirmed` — `{ count, mode }` with actual successes
- `batch_confirm_failed` — `{ count, reason }`
- `batch_retried` — `{ count, code }`
- `batch_paywall` — `{ stopped }`
- `batch_discarded` — `{ count }`

## 12. Testing

Unit:

- Store: item/index writes, serialized updates, generation, per-user purge.
- Promotion and reconciliation: move/persist/clear, kill during submit, missing files.
- Owner pin: sign-out during send, upload, and confirm; no writes for the old owner.
- Queue: two slots, FIFO, pause/resume, 10 items.
- Retry matrix: enqueue network, poll network, timeout with `jobId`, terminal, `NOT_A_RECEIPT`, 401,
  `SUBSCRIPTION_REQUIRED`.
- Confirm RPC: success, conflict, items failure, retry, no duplicate; `capture_id` actually sent.
- `createId`: path-safe length and the same value reused across retries.
- `draftToTransactionInput`: empty name, zero amount, deleted category, missing date, items mismatch.
- Image: HEIC → JPEG, 1600 px, serial prepare, 48 MP OOM, cleanup.
- Balance visibility and currency formatting.

Component:

- Home card with Ready, Reading, Failed, Warning, Needs details; 3-row cap and sort.
- Confirm all counts valid Ready only.
- Banner precedence and counts.
- Review: per-item Remove, receipt preview, empty state, close/back.
- Dark mode and accessibility labels.

Manual device:

- Camera 1, 3, 10; gallery 1, 5, 10; 11th blocked.
- Background then resume; kill while Reading; kill during submit; kill during confirm.
- Airplane mode; Retry; timeout resume; rejected receipt.
- Paywall: cold start, purchase mid-batch, dismiss, 401.
- Sign out during upload/confirm; account deletion with drafts; second user sees nothing.
- Category deleted while Ready; cross-month receipt; hidden balances.
- Web: batch entry hidden; single-image flow unchanged.

Run:

```text
npm run test:brand
npm test -- --runInBand
npx tsc --noEmit
```

## 13. Rollout

1. Apply `20261212000000_add_transaction_capture_id.sql` and the confirm RPC.
2. Install `expo-file-system` and `expo-image-manipulator`.
3. Build a new native binary. No `expo-updates`.
4. No Vision API change. The Supabase migration is a database change.
5. Stage on internal testing before production.

## 14. Non-Goals

- Server-side drafts or multi-device drafts.
- Recovering unsent captures after app close.
- OS background uploads while the app is closed.
- Full web support.
- Confidence-based gating or a model confidence score.
- A batch API endpoint.
- PDF or multi-page receipts.
- Automatic draft expiry.
- Undo after Confirm all.

## 15. Architecture Updates Required Before Implementation

- `docs/architecture/06-receipts-ai.md`: batch responsibilities, modules, queue, retry, confirm RPC.
- `docs/architecture/04-home.md`: Home card, banner, tab indicator.
- `docs/architecture/03-data-platform.md` and `05-transactions.md`: `capture_id`, RPC.
- `docs/architecture/architecture-index.md`: add this spec to the 06 row.
- `docs/specs/specs-index.md`: already indexed.
- `design/brand.md`: no change; existing tokens cover the UI.

## 16. Open Questions

None. The review identified upload timing, date/month, `subscription_required`, per-item discard,
retry semantics, owner pinning, file promotion, and atomic confirm; all are settled above.
