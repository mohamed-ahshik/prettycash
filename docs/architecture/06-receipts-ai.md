# 06 — Receipts and AI

Implementation status: Implemented in code; the manual device matrix is pending.

## Purpose

Own receipt capture, upload, AI extraction, asynchronous analysis, retry/recovery, receipt metadata, and receipt-driven category suggestions.

## Responsibilities

- Request camera/library permissions and pick receipt images.
- Support a mobile-only batch of 1–10 receipts with a two-slot local queue.
- Support the same batch on web with an IndexedDB photo store and browser picker.
- Keep finished analyses as local-only, per-user drafts until confirmation.
- Confirm drafts through the atomic `confirm_receipt_transaction` RPC and `transactions.capture_id`.
- Encode and send receipt images to the PrettyCash vision backend.
- Support asynchronous enqueue/poll analysis.
- Show staged progress: sending, reading, finishing.
- Handle failures, slow waits, reconnects, rejection, and retries.
- Extract merchant, amount, date, items, and category.
- Auto-categorize using the user’s categories.
- Save receipt data and receipt path on transactions.

## Main files

- `src/context/ReceiptBatchContext.tsx` — per-user drafts, two-slot runner, confirm, discard.
- `src/services/receiptBatch/store.ts` — serialized per-user queue and capture-session store.
- `src/services/receiptBatch/webPhotoStore.ts` — IndexedDB blobs for the web photo path.
- `src/services/receiptBatch/useBatchPhotoUri.ts` — native file URI or web object URL preview.
- `src/services/receiptBatch/queue.ts` — queue transitions, owner pin, retry matrix.
- `src/services/receiptBatch/images.ts` — copy/resize/promote/reconcile local JPEGs.
- `src/services/receiptBatch/picker.ts` — system camera loop and gallery multi-select.
- `src/services/receiptBatch/draft.ts` — warnings and `draftToTransactionInput`.
- `src/services/receiptBatch/purge.ts` — sign-out, owner-change, and discard cleanup.
- `src/hooks/useReceiptPicker.ts` — web single-image permissions and launch.
- `src/services/receiptPicker.ts` — web image normalization/base64.
- `src/services/receiptAnalysis.ts` — enqueue/poll/retry client.
- `src/components/CaptureBar.tsx` — capture thumbnails, Scan now, Add another.
- `src/components/ReceiptBatchCard.tsx` / `ReceiptBatchBanner.tsx` — Home entry points.
- `src/components/ReceiptBatchScreen.tsx` / `ReceiptBatchEdit.tsx` — review and edit.
- `src/components/AnalysisProgress.tsx` — staged progress UI.
- `src/components/AnalysisErrorCard.tsx` — single-receipt failure/recovery UI.
- `src/components/AddTransactionSheet.tsx` — web single-image draft to transaction transition.
- `src/config.ts` — vision backend URL derivation and API key.
- `src/utils/categorySelection.ts` — category choice/auto-categorization helpers.
- `supabase/migrations/20261212000000_add_transaction_capture_id.sql` — `capture_id` and the confirm RPC.
- Backend dependency: `EXPO_PUBLIC_VISION_BASE_URL`, `EXPO_PUBLIC_VISION_API_KEY`.

## Analysis flow

```text
Camera / gallery
  → PickedReceiptImage
  → POST receipt to vision backend
  → async job / request_id
  → poll or wait for result
  → ReceiptDraft
  → prefill TransactionForm
  → TransactionsContext.addTransaction
```

## Batch flow (mobile only)

```text
Camera loop or gallery multi-select (1–10)
  → session JPEGs in receipts/<userId>/session/
  → Scan now: promote to receipts/<userId>/<captureId>.jpg
  → local BatchItem (queued) in AsyncStorage
  → two pipeline slots: sending → reading → ready/failed
  → Home card/banner/review
  → Edit or confirm
  → uploadReceipt(captureId, ownerId)
  → confirm_receipt_transaction(captureId, ..., items)
  → delete local draft and file
```

- The queue persists `requestId` before enqueue and `jobId` in `onJobId`; relaunch resumes a `reading` job.
- Transaction date/time default to the item’s scan timestamp, not the receipt or confirm time. Edit offers a **Use receipt date/time** action when analysis found one.
- Unsent session captures are discarded on cold start. Queue items are reconciled from final files and marked `PHOTO_MISSING` when both copies are gone.
- The owner is pinned on every item. Sign-out, account deletion, owner change, and Discard all cancel the runner and purge the old user’s keys and files.
- Web keeps the same queue/UI but stores JPEG blobs in IndexedDB (`prettycash-receipt-batch`) and uses the browser file input through `expo-image-picker`. Object URLs are display-only.
- When IndexedDB is unavailable, web keeps the single-image `AddTransactionSheet` path.

## Failure model

- Upload failure → retry upload.
- Enqueue failure → retry analysis start.
- Poll failure → retry checking / reconnect state.
- Timeout → keep checking or start over.
- Rejected receipt → scan again, choose another photo, or enter manually.
- Retry uses the same image and idempotency semantics to avoid duplicate jobs.
- Batch retry matrix:
  - enqueue network: same `requestId`, send again;
  - poll network/timeout with `jobId`: `resumeReceiptAnalysis(jobId)`;
  - terminal `FAILED`/`INTERNAL`: new `requestId` and job;
  - `NOT_A_RECEIPT`: no Retry, only Edit/Retake;
  - `SUBSCRIPTION_REQUIRED`: stop the queue, open the paywall once, `resumeOnPro`;
  - `UNAUTHORIZED`: stop and ask the user to sign in;
  - `PHOTO_MISSING`/`PREPARE_FAILED`: Retake or Remove.
- Web also maps IndexedDB failures to `STORAGE_UNAVAILABLE`, quota failures to `STORAGE_FULL`, and
  unsupported browser images to `UNSUPPORTED_IMAGE`; these are non-retryable Retake/Remove cases.
- If IndexedDB cannot be opened at startup, the provider exposes no batch context and the legacy
  single-image web flow remains in place.

## Receipt data

Transactions can retain:

- `capture_id` for idempotent batch confirmation,
- `receipt_path` for the stored image,
- `receipt_data` for the structured extraction,
- line items,
- extracted date/time,
- category hints and confidence.

`confirm_receipt_transaction` inserts the transaction and its items atomically and returns the existing row on a duplicate `(user_id, capture_id)`, so a retry cannot duplicate a transaction.

## Boundaries

- Receipt analysis does not directly write transactions; it produces drafts and progress/error states.
- Batch drafts are local-only and per user. There are no server-side drafts and no cross-device drafts.
- The data platform owns storage and transaction rows.
- Categories module owns category CRUD and coloring.
- Every JS change requires a native build; `expo-updates` is not installed.

## Related documentation

- [[2026-09-13-add-transaction-ai-receipt-design]]
- [[2026-09-13-async-receipt-analysis-design]]
- [[2026-09-18-receipt-date-and-receipt-data-design]]
- [[2026-10-24-auto-categorization-design]]
- [[2026-10-24-receipt-analysis-retry-design]]
- [[2026-10-25-analyzing-stages-design]]
- [[2026-12-12-batch-receipt-scanning-design]] (implemented in code; device matrix pending)
- [[2026-12-12-batch-receipt-scanning|Batch scanning implementation plan]]
- [[2026-12-12-batch-receipt-scanning-web-design]] (implemented in code; browser matrix pending)
- [[2026-12-12-batch-receipt-scanning-web|Web batch implementation plan]]
- [[2026-09-13-add-transaction-ai-receipt]]
- [[2026-09-18-receipt-date-and-receipt-data]]
- [[2026-10-24-auto-categorization]]
- [[2026-10-24-receipt-analysis-retry]]
- [[2026-10-25-analyzing-stages]]
- [[architecture-index|Back to architecture index]]
