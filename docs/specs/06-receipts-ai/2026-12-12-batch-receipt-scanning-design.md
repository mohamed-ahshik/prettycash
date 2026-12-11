---
title: "Batch Receipt Scanning"
type: spec
status: proposed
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
**Status:** Proposed
**Implementation status:** Not implemented. Spec only. This PR does not change code, dependencies, the database, or configuration.

---

## Related

- Architecture: [[06-receipts-ai]], [[04-home]], [[03-data-platform]], [[05-transactions]]
- Split add entry: [[2026-10-24-split-add-button-design]]
- Async analysis: [[2026-09-13-async-receipt-analysis-design]]
- Retry and idempotency: [[2026-10-24-receipt-analysis-retry-design]]
- Analyzing stages: [[2026-10-25-analyzing-stages-design]]
- ADR: `docs/adr/0001-local-only-batch-drafts.md`
- Design reference: external screenshots, mapped to `src/theme` tokens; not committed.

## 1. Objective

Let a user scan one or many receipts in one session, leave the capture screen immediately, and review
the results later without blocking the app or corrupting totals.

The flow has four parts:

1. Capture 1–10 receipts from the camera or gallery.
2. Upload and analyze at most two receipts at a time.
3. Keep finished analyses as local drafts until the user confirms them.
4. Confirm, edit, retry, or discard each receipt independently.

## 2. Decisions

| Area | Decision |
|---|---|
| Platform | Mobile only. Web keeps the current single-image flow. |
| Entry | Existing center add button. No separate “Scan Receipts” button. |
| Camera | System camera loop. No `expo-camera`. |
| Gallery | Multi-select, up to 10. Submission starts immediately. |
| Batch size | 10 for camera and gallery. |
| Concurrency | 2 uploads at a time. |
| Image | Resize long edge to 1600 px, JPEG quality 0.7, before storage. |
| Capture persistence | Save each capture immediately; discard unsent captures on app close. |
| Submitted jobs | Persist and resume after app close. |
| Drafts | Local only, per user, no expiry. |
| Sign-out | Delete the user’s queue and files. |
| Queue lifetime | In-app, persisted. No OS background task. |
| Auto-open | Never. Home card, Home banner, and Home tab dot only. |
| Completion state | Every finished analysis is Ready. No confidence gating. |
| Warning | Amber “Check total” chip is visual only; it does not block confirm. |
| Confirm all | Confirms every Ready receipt, including warned ones. Skips Reading and Failed. |
| Failed actions | Retry and Edit in the row. Retake lives inside Edit. |
| Confirm idempotency | Unique `transactions.capture_id` per user. |
| Quota | Gate `canScan` before opening camera or gallery. |
| Draft entry | Home card + Home-only banner + Home tab dot. |
| Backend | No API change. One Supabase migration for `capture_id`. |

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

## 4. Current and Target Behavior

| Area | Current | Target |
|---|---|---|
| Camera | One image, then analyze | 1–10 images per session |
| Gallery | One image | Multi-select, up to 10 |
| Analysis | One blocking sheet | Two-at-a-time queue, non-blocking |
| Result | Immediate transaction form | Local draft, confirm later |
| Failure | One sheet, start over | Per-receipt Retry / Retake / Manual |
| Totals | Every transaction counts | Drafts are not transactions until confirmed |
| Home | One list | “Ready to confirm” card above the list |

## 5. User Flows

### 5.1 Entry and quota

The center add button keeps its current camera/pen split. The camera side starts a batch.

Before the camera or gallery opens, check `canScan` from `SubscriptionContext`.

- `canScan = true`: continue.
- `canScan = false`: open the paywall. Do not open the camera or picker.
- A mid-batch 403 marks the remaining items `subscription_required`, stops the queue, and opens the
  paywall once.

### 5.2 Camera

Use the system camera (`ImagePicker.launchCameraAsync`). Do not add `expo-camera`.

```text
center add → camera → photo
  → capture bar: thumbnails, “Scan now (N)”, “+ Add another”, close
  → + Add another reopens the system camera and increments N
  → Scan now submits all captures and closes the bar
  → close asks “Discard N photos?” and deletes them
```

- The capture bar is a bottom sheet. It shows the thumbnails, the count, and the two actions.
- The maximum is 10. At 10, disable **+ Add another** and show “10 of 10”.
- Each capture is copied to the user’s session folder immediately and saved in the session store.
  This makes thumbnails and retakes possible before submit.
- The session is not restored after an app close. On the next launch, delete all unsent captures and
  clear the session store. Only submitted jobs persist.

### 5.3 Gallery

The existing long-press gallery entry opens a multi-select picker:

```text
launchImageLibraryAsync({
  mediaTypes: ['images'],
  allowsMultipleSelection: true,
  selectionLimit: 10,
  quality: 1,
})
```

Picking 1 or N images submits them immediately. There is no Scan now step. Each selected image is
copied, resized, stored, and queued.

### 5.4 Capture bar

- Header: “N of 10”.
- Horizontal thumbnails; tap a thumbnail to retake it or remove it.
- **Scan now (N)**: submit the session.
- **+ Add another**: reopen the camera.
- Close: confirm discard when N > 0.
- The bar does not block the rest of the app; it is a sheet over the current screen.
- No upload starts before Scan now.

### 5.5 Queue

On submit, each capture becomes a `BatchItem` with status `queued`.

```text
queued → uploading → reading → ready
                             ↘ failed
```

- Two items upload at a time.
- `requestId` is generated before the POST and saved. It is reused on retry.
- The POST uses the existing `analyzeReceipt` client with `Idempotency-Key`.
- After enqueue, save `jobId` and poll with the existing `resumeReceiptAnalysis`.
- Every transition is written to AsyncStorage before the next step.
- The queue runs while the app is active. It pauses on background and resumes on `AppState =
  active`.

### 5.6 App close and relaunch

- Unsent captures: deleted on launch.
- `queued` items: upload again with the same `requestId`.
- `uploading` items: reset to `queued` and upload again.
- `reading` items with a `jobId`: poll again. A job that finished while the app was closed is
  collected.
- `ready` and `failed` items: unchanged.

### 5.7 Home card

Place a **Ready to confirm** card above **Daily transactions**.

```text
Ready to confirm            [4]
                            Confirm all (4)
[avatar] FairPrice     −$34.80   [Confirm]
         Tap to review • Food
[avatar] GrabFood      −$19.50   [Confirm]
         Tap to review • Food
[avatar] Reading receipt…
         ▓▓▓▓▓░░░░░                     [x]
[avatar] Couldn’t read receipt
         Photo blurry              [Retry] [Edit]
```

- Show up to 3 active rows. If more, add **View all (N)**.
- `Confirm all (N)` counts Ready items only.
- The card appears when at least one item is Reading, Ready, or Failed.
- The card is not a modal. It does not block the list.
- Tapping a Ready row opens Edit. The **Confirm** pill confirms directly.
- Reading rows show a skeleton and an X that cancels the job and deletes the item.
- Failed rows show the error and **Retry** / **Edit**.

### 5.8 Home banner and tab dot

- A compact banner above the tab bar on Home only.
- While reading: “Reading 2 of 4” with a progress bar.
- When ready: “4 receipts ready to review” with an **Action needed** chip.
- Tapping opens the batch review.
- The banner does not appear on other tabs.
- A dot on the Home tab appears when the batch has active items.
- No auto-open.

### 5.9 Batch review

A full-screen modal opened from the card, banner, or tab dot.

- Header: “Receipts” with the count and **Discard all**.
- Rows use the same layout as the Home card; all items are listed.
- **Confirm all (N)** confirms every Ready item, including warned items.
- Individual **Confirm** confirms one item.
- Tapping a row opens Edit.
- Failed rows show **Retry** / **Edit**.
- Reading rows show progress and **Cancel**.
- Empty state: “No receipts waiting.”
- **Discard all** asks for confirmation and deletes every local file and record.

### 5.10 Failure

One failed receipt never stops the others.

- Failed items keep the local image and any partial draft.
- **Retry** re-enqueues. If the failure was an enqueue network error, reuse `requestId`. If the
  backend job failed terminally, generate a new `requestId` and create a new job.
- **Edit** opens the form with the partial draft. It offers **Retake photo** and manual fields.
- **Retake** replaces the image, resets the job, and queues the new image.
- Manual save uses the same `capture_id` and confirm path.
- A 403 stops the queue and opens the paywall once.

## 6. Data Model

### 6.1 Local queue

```ts
type BatchItemStatus = 'queued' | 'uploading' | 'reading' | 'ready' | 'failed';

interface BatchItem {
  captureId: string;
  localUri: string;
  mimeType: string;
  createdAt: number;
  status: BatchItemStatus;
  requestId: string;
  jobId?: string;
  receiptPath?: string;
  draft?: ReceiptDraft;
  raw?: unknown;
  warning?: 'missing_fields' | 'items_mismatch';
  error?: { code: string; message: string; retryable: boolean };
}
```

Storage keys:

```text
@prettycash/receiptBatch/v1/<userId>          queue
@prettycash/receiptCaptureSession/v1/<userId> capture session
```

Files:

```text
<documentDirectory>/receipts/<userId>/<captureId>.jpg
<documentDirectory>/receipts/<userId>/session/<captureId>.jpg
```

On sign-out, delete both keys and the user’s folder. On launch, delete the session folder and key.

### 6.2 Transaction idempotency

Add a client key to transactions:

```sql
alter table public.transactions
  add column if not exists capture_id text;

create unique index if not exists transactions_user_capture_key
  on public.transactions (user_id, capture_id)
  where capture_id is not null;
```

`capture_id` is `text`, not `uuid`. `createId()` can fall back to a non-UUID string on native, and
the value is an opaque client key.

### 6.3 Confirm

```text
1. If receiptPath is missing, upload the image with captureId (upsert).
2. Insert the transaction with capture_id.
3. On success: delete the local file and queue item.
4. On 23505: the transaction already exists; treat as confirmed and delete the draft.
5. On any other error: keep the item and show the error.
```

Confirmation is sequential. A failure keeps that item and continues with the rest.

## 7. Image Pipeline

Add two Expo dependencies:

- `expo-file-system` — copy, persist, and delete images.
- `expo-image-manipulator` — resize and compress.

For each capture:

1. Copy the picker/camera asset to a temporary session file.
2. Resize the long edge to 1600 px.
3. Export JPEG at quality 0.7.
4. Save to the user’s folder.
5. Delete the temporary file.

At upload, read the file as base64 and call the existing `analyzeReceipt`.

## 8. UI and Brand

Use `src/theme` only. No hardcoded colors or font names.

| Element | Token |
|---|---|
| Card | `colors.card`, `radii.lg`, `colors.border`, `shadows.e1`, padding 20 |
| Header | `text.overline`, `colors.mutedForeground` |
| Count chip | `colors.secondary`, `colors.secondaryForeground` |
| Confirm all | `colors.primary`, `colors.primaryForeground` |
| Row Confirm | `colors.secondary`, `colors.secondaryForeground` |
| Amount | `text.money`, `colors.expenseText` |
| Reading | `colors.muted`, `colors.primary` progress, `colors.mutedForeground` cancel |
| Failed | `colors.dangerSurface`, `colors.expenseText` |
| Warning | `colors.accent`, `colors.accentForeground` |
| Banner | `colors.card`, `colors.border`, `shadows.e1` |

New components:

- `ReceiptBatchCard`
- `ReceiptBatchRow`
- `ReceiptBatchBanner`
- `ReceiptBatchScreen`
- `CaptureBar`

Reuse `CategoryAvatar`, `Icon`, `BottomSheet`, and `TransactionForm`.

The banner label is **Reading 2 of 4**, not “Background”. The queue pauses when the app closes.

## 9. Quota and Errors

- `canScan` false before capture: paywall, no camera or picker.
- 403 during the queue: stop uploads, mark remaining items `subscription_required`, open the paywall
  once.
- Network error: item becomes Failed with Retry.
- Timeout: keep polling until the existing analysis timeout rules mark it Failed.
- Rejected receipt: Failed; Retry, Edit, or Retake.
- Confirm network error: keep the item; retry confirm.

## 10. Analytics

PostHog events, no merchant or amount:

- `batch_started` — `{ source, count }`
- `batch_item_finished` — `{ status }`
- `batch_confirmed` — `{ count, mode: 'all' | 'single' }`
- `batch_failed` — `{ count, reason }`
- `batch_discarded` — `{ count }`

## 11. Testing

Unit:

- Queue store: save/load, status transitions, per-user purge, session purge.
- `createId()` value fits `capture_id`.
- Warning helper: missing fields, item-sum mismatch.
- Confirm: success, 23505, network error.
- Quota gate: `canScan` false blocks entry.
- Image pipeline: resize target and cleanup.

Component:

- Home card with Ready, Reading, Failed, Warning.
- Confirm all count excludes Failed and Reading.
- Review screen actions.
- Banner states.

Manual device:

- Camera 1, 3, 10; gallery 1, 5, 10; 11th blocked.
- Airplane mode during upload; Retry.
- Kill app while Reading; reopen; poll resumes.
- Kill app during confirm; reopen; no duplicate.
- Sign out; sign in; no previous drafts.
- Web: batch entry is hidden; single-image flow unchanged.

Run:

```text
npm run test:brand
npm test -- --runInBand
npx tsc --noEmit
```

## 12. Rollout

1. Apply `20261212000000_add_transaction_capture_id.sql`.
2. Install `expo-file-system` and `expo-image-manipulator`.
3. Build a new native binary. No `expo-updates`, so a new AAB/IPA is required.
4. No backend deployment.
5. Web build unchanged.

## 13. Non-Goals

- Server-side drafts or multi-device drafts.
- Recovering unsent captures after app close.
- OS background uploads while the app is closed.
- Full web support.
- Confidence-based gating or a model confidence score.
- A batch API endpoint.
- PDF or multi-page receipts.
- Automatic draft expiry.

## 14. Architecture Updates Required Before Implementation

- `docs/architecture/06-receipts-ai.md`: batch responsibilities, components, queue, failure model.
- `docs/architecture/04-home.md`: Ready to confirm card, banner, tab dot.
- `docs/architecture/03-data-platform.md` and `05-transactions.md`: `transactions.capture_id`.
- `docs/architecture/architecture-index.md`: add this spec to the 06 row.
- `docs/specs/specs-index.md`: add this spec to the 06 row.
- `design/brand.md`: no change; use existing tokens.

## 15. Open Questions

None. All decisions are settled in section 2.
