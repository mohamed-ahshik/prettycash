---
title: "Batch Receipt Scanning on Web"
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
  - web
---

# PrettyCash — Batch Receipt Scanning on Web (Design)

**Date:** 2026-12-12
**Status:** Proposed
**Implementation status:** Not implemented. Spec only. This PR changes documentation only.

---

## Related

- Base behavior: [[2026-12-12-batch-receipt-scanning-design]]
- Architecture: [[06-receipts-ai]], [[04-home]], [[03-data-platform]], [[05-transactions]]
- Local-only draft decision: `docs/adr/0001-local-only-batch-drafts.md`
- Split add entry: [[2026-10-24-split-add-button-design]]
- Async analysis: [[2026-09-13-async-receipt-analysis-design]]
- Retry and idempotency: [[2026-10-24-receipt-analysis-retry-design]]

## 1. Objective

Let a user capture, queue, review, and confirm 1–10 receipts in the **web app** using the same
two-slot queue, local drafts, Home card, banner, review screen, and `confirm_receipt_transaction`
RPC as mobile.

The web is the first place the batch flow will be exercised while a new Android binary is prepared.
Submitting a batch on web must work end-to-end: camera/file picker, gallery multi-select, local
drafts, reload recovery, confirm, and sign-out cleanup.

### Goals

- The existing mobile queue, review, retry, and confirm code runs unchanged on web.
- A submitted batch survives a page reload and can be confirmed later.
- Sign-out and Discard all leave no batch images or metadata behind.
- Web falls back cleanly to the current single-image flow when browser storage is unavailable.

### Anti-goals

- Shipping a web-only queue or a second review UI.
- Storing images in `localStorage` or sending them to a new backend draft store.
- Blocking the mobile batch rollout on web support.

### Approaches considered

1. **IndexedDB-backed web adapter — chosen.** Browser picker + `expo-image-manipulator` + IndexedDB
   blobs, with the existing AsyncStorage metadata and queue. This is the only option that survives
   reload, supports retry/resume, and keeps the same confirm path.
2. **In-memory preview.** Object URLs only; no persistence. Faster to build, but reload loses
   drafts, resume cannot be tested, and it cannot ship.
3. **Server-side web drafts.** A new table/API for drafts. Rejected because the batch ADR makes
   drafts local-only and it adds backend work for a platform check.

## 2. Why now

The mobile batch spec is intentionally mobile-only. Web currently keeps the old single-image
`AddTransactionSheet` flow. That makes the new queue, review UI, retry matrix, and confirm RPC
impossible to check without an Android build.

This spec adds a web storage and picker path without forking the queue or screens. The base spec
remains authoritative for behavior; this document only replaces the platform-specific pieces.

## 3. Decisions

| Area | Decision |
|---|---|
| Platform | Web becomes a supported batch platform alongside mobile. |
| Scope | Same 1–10 camera captures, gallery multi-select, two pipeline slots, local drafts, and confirm RPC. |
| File storage | Browser IndexedDB, not `localStorage` and not the OS filesystem. |
| Metadata | Existing AsyncStorage keys remain; on web they map to `localStorage`. |
| Storage availability | Feature-detect IndexedDB. If unavailable, fall back to the existing single-image web flow. |
| Image pipeline | Reuse `expo-image-manipulator` web support; store the resulting JPEG blob in IndexedDB. |
| Picker | Reuse `expo-image-picker` web support. `launchCameraAsync` uses a file input with `capture`; gallery uses a multi-select file input. |
| Previews | Create object URLs from IndexedDB blobs and revoke them when the preview unmounts. |
| Reload behavior | Submitted queue items survive reload. Unsent session captures are discarded on reload, matching mobile cold-start behavior. |
| Confirm | Read the blob back as base64, upload to Supabase Storage, then call the same RPC. |
| Backend | No new endpoint, table, or migration. The existing `capture_id` migration and RPC are reused. |
| UI | Reuse `CaptureBar`, `ReceiptBatchCard`, `ReceiptBatchBanner`, `ReceiptBatchScreen`, and `ReceiptBatchEdit`. No new visual language. |
| Web sizing | Keep the existing `WebFrame` 430 px phone frame. The review overlay is centered and constrained on web. |
| Auth cleanup | Sign-out, owner change, account deletion, and Discard all clear AsyncStorage, IndexedDB, and remote objects uploaded by failed confirms. |

## 4. Current and target behavior

| Area | Current web | Target web |
|---|---|---|
| Camera | One file, then blocking analysis sheet | Camera capture loop plus capture bar |
| Gallery | One file | Multi-select up to the remaining batch slots |
| Analysis | One blocking sheet | Local queue, two slots, non-blocking |
| Result | Immediate transaction form | Local draft, confirm later |
| Reload | No batch state | Submitted queue resumes; drafts remain |
| Home | Daily list only | Ready-to-confirm card, banner, tab indicator |
| Confirm | `insertTransaction` path | Same atomic confirm RPC as mobile |
| Fallback | Always single-image | Single-image only when IndexedDB is unavailable |

The old web single-image flow remains as the fallback, not the default when IndexedDB works.

## 5. Storage model

### 5.1 IndexedDB database

Database:

```text
name: prettycash-receipt-batch
version: 1
object store: files
key path: key
```

Record:

```ts
interface WebPhotoRecord {
  key: string;          // <userId>/<fileName>
  blob: Blob;           // image/jpeg
  mimeType: 'image/jpeg';
  updatedAt: number;
}
```

Keys:

```text
<userId>/session/<captureId>.jpg
<userId>/<captureId>.jpg
```

`<fileName>` is the same relative name used by `BatchItem.localFileName` on mobile. The only
difference is that the bytes live in IndexedDB instead of the document directory.

Operations:

- `putPhoto(userId, fileName, blob)` — one readwrite transaction.
- `getPhoto(userId, fileName)` — one readonly transaction.
- `deletePhoto(userId, fileName)` — one readwrite transaction.
- `listPhotoKeys(userId)` — `getAllKeys()` filtered by the user prefix.
- `clearUserPhotos(userId)` — cursor over
  `IDBKeyRange.bound(`${userId}/`, `${userId}/\uffff`)`.
- `deleteUserPhotosExcept(userId, keepKeys)` — used by reconciliation.

The database handle is cached. `onblocked` and `onversionchange` close the handle so a future
version can open. No index is required at this scale.

### 5.2 Metadata

`ReceiptBatchStore` keeps using its existing AsyncStorage keys:

```text
@prettycash/receiptBatch/v1/<userId>/index
@prettycash/receiptBatch/v1/<userId>/item/<captureId>
@prettycash/receiptCaptureSession/v1/<userId>
```

On web, AsyncStorage is backed by `localStorage`. Images are never written to `localStorage`.
Queue metadata is small (draft fields and analysis summary), so the 5 MB typical limit is enough
for ten items; a quota failure marks the item `STORAGE_FULL`.

### 5.3 Size and quota

- Each prepared image is a 1600 px long-edge JPEG at quality 0.7.
- The target is under roughly 400 KB per receipt, so ten drafts fit comfortably in normal browser
  quota.
- `QuotaExceededError` is caught and surfaced as a failed item with `error.code = 'STORAGE_FULL'`,
  `retryable = false`.
- A storage failure never deletes an item that is already in the queue.

## 6. Image pipeline

The web adapter reuses `expo-image-manipulator`:

```text
picked asset (File or blob URL)
  → ImageManipulator.manipulate(uri, { maxWidth: 1600, maxHeight: 1600 })
  → renderAsync()
  → saveAsync({ compress: 0.7, format: SaveFormat.JPEG })
  → fetch(saved.uri).blob()
  → IndexedDB put at <userId>/session/<captureId>.jpg
  → revoke the temporary object URL
```

Properties:

- Output is always `image/jpeg`; the picker MIME type is ignored after conversion.
- Images are processed serially, as on mobile.
- A decode or encode failure marks that item failed with `PREPARE_FAILED` or
  `UNSUPPORTED_IMAGE`; other captures continue.
- HEIC depends on browser decode support. An unsupported browser image is a failed item, not a
  crash.
- The temporary manipulator blob URL is revoked after the blob is stored.

`readImageBase64` reads the IndexedDB blob and converts it with `FileReader` for the existing
`analyzeReceipt` and `uploadReceipt` clients.

## 7. Web file adapter

New module:

```ts
// src/services/receiptBatch/webPhotoStore.ts
export interface WebPhotoStore {
  isAvailable(): Promise<boolean>;
  put(userId: string, fileName: string, blob: Blob): Promise<void>;
  get(userId: string, fileName: string): Promise<Blob | null>;
  remove(userId: string, fileName: string): Promise<void>;
  list(userId: string): Promise<string[]>;
  clear(userId: string): Promise<void>;
  previewUri(userId: string, fileName: string): Promise<string | null>;
}
```

`images.ts` keeps its current public functions and chooses the web implementation when
`Platform.OS === 'web'`:

- `prepareImage` — web manipulation + IndexedDB put.
- `moveToFinal` — read session blob, put final blob, delete session blob.
- `deleteFile` — delete the blob.
- `readImageBase64` — get blob, convert to base64.
- `reconcile` — use `list(userId)` plus existing item statuses; promote session blobs, mark missing
  pairs `PHOTO_MISSING`, and delete unreferenced blobs.
- `clearUserFiles` — `clear(userId)`.
- `resolveFile` — stays native-only.

Components do not call `resolveFile` directly on web. Add:

```ts
// src/services/receiptBatch/useBatchPhotoUri.ts
export function useBatchPhotoUri(userId: string, fileName: string): string | null;
```

- Native: return `resolveFile(userId, fileName).uri`.
- Web: load the blob, create `URL.createObjectURL(blob)`, return it, and revoke it on unmount or
  when `fileName` changes.
- Missing blob: return `null` and let the row render its category avatar fallback.

Update `CaptureBar` and `ReceiptBatchRow` to use the hook instead of `resolveFile(...).uri`.

## 8. Picker and flows

### 8.1 Entry and fallback

Before opening the camera or gallery:

- `isReady` must be true; otherwise show “Checking subscription…”.
- `canScan` must be true; otherwise open the paywall.
- `batch.available` must be true; otherwise use the existing single-image web flow.

`ReceiptBatchValue` gains:

```ts
available: boolean;
```

On native, `available` is always true. On web, `available` is true only when IndexedDB opens
successfully. While support is being checked, web keeps the single-image path rather than showing a
broken batch entry.

### 8.2 Camera

`expo-image-picker` on web implements `launchCameraAsync` with a hidden file input carrying the
`capture` attribute. The desktop browser opens a file chooser; a mobile browser may open the camera.

```text
center add → camera input → photo
  → prepare JPEG → IndexedDB session blob
  → capture bar with thumbnails and “Scan now (N)”
  → + Add another repeats
  → Scan now promotes blobs and starts the queue
```

No `preferredAssetRepresentationMode` option is passed on web.

### 8.3 Gallery

```ts
launchImageLibraryAsync({
  mediaTypes: ['images'],
  allowsMultipleSelection: true,
  selectionLimit: remaining,
  quality: 1,
});
```

The web implementation uses a multi-select file input. Picking 1–N images queues them immediately
without a Scan now step, matching mobile.

### 8.4 Capture bar and queue

The capture bar and queue behavior are unchanged from the base spec:

- session blobs are written immediately;
- at most 10 captures;
- `Scan now` promotes all session blobs, writes queue metadata, clears the session record, and
  starts two slots;
- a reload that finds a session record without queue items discards the unreferenced session
  blobs;
- submitted `queued`, `sending`, `reading`, `ready`, and `failed` items are restored from
  AsyncStorage and reconciled against IndexedDB blobs.

Object URLs are only for display and are never persisted.

### 8.5 Reload and reconciliation

On first provider mount in a browser document:

1. Load queue metadata for the current user.
2. Normalize `sending` and `reading`-without-`jobId` items to `queued`.
3. List IndexedDB keys for the user.
4. Keep final blobs; promote a session blob when the final blob is missing; mark an item failed with
   `PHOTO_MISSING` when neither exists.
5. Delete unreferenced session blobs.
6. Delete unreferenced final blobs.
7. Discard the unsent session record.
8. Resume processing `queued` and `reading` items.

A browser reload is a cold start for unsent captures, same as a native app restart.

## 9. Confirm

Web confirm is identical to mobile:

```text
Ready item
  → read IndexedDB blob as base64
  → uploadReceipt(base64, 'image/jpeg', captureId, ownerId)
  → confirm_receipt_transaction(...)
  → delete IndexedDB blob and AsyncStorage item
```

- On RPC success or a duplicate `(user_id, capture_id)` conflict, delete the local blob and item.
- On upload or RPC failure, keep the blob, metadata, and `receiptPath`; a retry does not upload a
  second object.
- Remove and Discard all delete the IndexedDB blobs. If an upload succeeded but the RPC failed, the
  remote object is deleted too.
- The same owner and generation checks apply before upload, RPC, and every metadata/blob write.

## 10. Auth, sign-out, and cleanup

`purgeReceiptBatchUser(userId)` becomes platform-aware:

1. Mark the user as purging so the in-flight queue stops writing.
2. Load queue metadata.
3. Clear AsyncStorage metadata and the session record.
4. Delete all IndexedDB blobs for the user.
5. Delete remote objects for items with `receiptPath`.
6. Leave confirmed transaction rows and their remote receipt objects untouched.

Explicit sign-out, owner change, account deletion, and Discard all use this path. The web fallback
single-image flow has no batch metadata or blobs.

## 11. Failure model

The base retry matrix remains. Web adds:

| Case | Action |
|---|---|
| IndexedDB unavailable at startup | Set `available = false`; use the existing single-image web flow. |
| IndexedDB open/write fails later | Mark the item failed with `STORAGE_UNAVAILABLE`, `retryable = false`; other items continue. |
| `QuotaExceededError` | Mark `STORAGE_FULL`, `retryable = false`; remove or retake. |
| Browser cannot decode/encode the image | Mark `PREPARE_FAILED` or `UNSUPPORTED_IMAGE`; remove or retake. |
| Blob missing at confirm | Mark `PHOTO_MISSING`; Retake or Remove. |
| Object URL creation fails | Render the category avatar fallback; do not fail the item. |

No transport error, quota error, or browser storage error may leave a queue item referencing an
image that no longer exists without marking it failed.

## 12. UI and brand

- Reuse all existing components and theme tokens.
- `CaptureBar` remains a bottom sheet with thumbnails, “N of 10”, “Scan now (N)”, “+ Add another”,
  and close/discard.
- `ReceiptBatchCard`, `ReceiptBatchBanner`, and the Home tab indicator are shown on web exactly as
  on mobile.
- `ReceiptBatchScreen` uses a centered, 430 px-wide surface on web, with the same safe content
  padding. It must not stretch cards across a desktop viewport.
- Object URLs are display-only; no URL is written to AsyncStorage or the database.
- Accessibility, hidden balances, currency formatting, and dark mode are unchanged.

## 13. Analytics

Reuse the mobile events:

- `batch_started` with `{ source, count }`
- `batch_item_finished` with `{ status }`
- `batch_confirmed` with `{ count, mode }`
- `batch_confirm_failed` with `{ count, reason }`
- `batch_retried` with `{ count, code }`
- `batch_paywall` with `{ stopped }`
- `batch_discarded` with `{ count }`

Add `platform: 'web'` to `batch_started` so web trials are distinguishable from mobile.

## 14. Testing

Unit:

- IndexedDB adapter: put/get/remove/list/clear for one user; another user is untouched.
- `QuotaExceededError` maps to `STORAGE_FULL`.
- Image preparation returns a JPEG blob; manipulator failure maps to `PREPARE_FAILED`.
- Reconciliation promotes a session blob, marks a missing pair, and deletes unreferenced blobs.
- Object URL hook revokes on unmount and when the file changes.
- Provider reports `available = false` when the database open fails and leaves the old web path in
  place.
- Picker caps gallery selection at the remaining batch slots.
- Confirm reads the blob, uploads once, calls the RPC once, and deletes the blob on success.
- Sign-out and Discard all clear both IndexedDB and AsyncStorage.

Component:

- Capture bar renders thumbnails from object URLs.
- Home card/banner/review render on web.
- Review is constrained to the 430 px web surface.
- Hidden balances still mask amounts.

Manual browser matrix:

- Chrome and Safari desktop.
- Camera 1, 3, and 10; gallery 1, 5, and 10; an 11th capture is blocked.
- Reload during Reading; reload after Ready; reload during Submit.
- Confirm, duplicate confirm, and a failed RPC retry.
- Sign out with drafts; sign back in as the same user and a different user.
- Clear site data and confirm a clean start.
- IndexedDB-disabled/private mode fallback to the single-image web flow.
- Dark mode, hidden balances, and a 430 px viewport.

Run:

```text
npm run test:brand
npm test -- --runInBand
npx tsc --noEmit
```

## 15. Rollout

1. Add the web adapter and remove the unconditional web bypass.
2. Deploy the web build and verify the manual matrix on `localhost` and a staging origin.
3. No new Supabase migration or backend deploy is required; the existing mobile batch migration and
   RPC must already be applied.
4. Mobile still needs its native rebuild because the provider/TabBar no longer bypasses batch on
   web and the theme/components are shared. The web change alone does not replace the Android
   rollout.
5. Keep the single-image web fallback until the web batch matrix passes.

Rollback:

- Disable web batch with the existing storage feature detection (for example by forcing
  `available = false`) and redeploy the web build.
- No schema rollback is needed; the base migration is additive.

## 16. Non-goals

- Server-side or cross-device drafts.
- Offline analysis; the vision backend still needs network access.
- Background synchronization after the tab closes.
- Continuous webcam capture via `getUserMedia`; the browser file input with `capture` is enough.
- HEIC conversion beyond what the browser can decode.
- A separate web-only review UI or a new visual design.
- Changing the mobile queue, retry matrix, confirm RPC, or `capture_id` schema.

## 17. Architecture updates required before implementation

- `docs/architecture/06-receipts-ai.md`: add the web storage adapter, IndexedDB schema, browser
  picker, and fallback.
- `docs/architecture/04-home.md`: note that the Home card/banner also appear on web.
- `docs/architecture/architecture-index.md`: add this spec to the 06 row.
- `docs/specs/specs-index.md`: add this spec.
- Base mobile spec: link this document as the web extension; do not rewrite its mobile decisions.

## 18. Open questions

None. The web scope, storage location, fallback, reload behavior, and confirm path are settled.
