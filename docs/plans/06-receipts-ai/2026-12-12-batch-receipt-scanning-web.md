# Batch Receipt Scanning on Web — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the existing batch queue and review flow run on web by storing JPEG blobs in IndexedDB, using the browser picker, and keeping the old single-image flow as a fallback.

**Architecture:** Add a small IndexedDB photo store and branch the existing `images.ts` facade on `Platform.OS`. `ReceiptBatchProvider` checks IndexedDB availability on web; when unavailable it exposes an empty context so `TabBar` keeps the legacy web picker. The queue, store, review components, owner pin, purge, and confirm RPC are reused unchanged.

**Tech Stack:** Expo SDK 58, React Native Web, TypeScript, IndexedDB, `expo-image-picker` web, `expo-image-manipulator` web, AsyncStorage/localStorage, Jest.

**Spec:** `docs/specs/06-receipts-ai/2026-12-12-batch-receipt-scanning-web-design.md` (PR #26)

**Base:** `feat/batch-receipt-scanning` (mobile batch PR #25). This branch is stacked on it.

**Implementation status:** Implemented in code 2026-12-12. Browser matrix still required.

## Global Constraints

- Do not fork the queue, review UI, retry matrix, owner pin, or confirm RPC.
- Images go in IndexedDB only. Never `localStorage`.
- Queue metadata stays in the existing AsyncStorage keys.
- Web must fall back to the legacy single-image flow when IndexedDB is unavailable.
- Submitted drafts survive reload; unsent session captures are discarded on reload.
- No backend, schema, or migration change.
- No new production dependency. `fake-indexeddb` is test-only.
- Keep the web review surface constrained to the `WebFrame` width.
- Every new production behavior gets a test that was watched fail first.

## Review Focus

- IndexedDB keys are per user; one user never sees another user’s blobs.
- A browser without IndexedDB does not lose the old single-image flow.
- Object URLs are revoked and never persisted.
- Reload reconciliation promotes session blobs and marks missing pairs.
- Sign-out and Discard all clear both AsyncStorage and IndexedDB.
- The web picker respects the 10-item limit and submits serially.
- Confirm reads the blob once, uploads once, and deletes it only after the RPC succeeds.

---

### Task 1: IndexedDB photo store

**Files:**
- Create: `src/services/receiptBatch/webPhotoStore.ts`
- Test: `src/services/receiptBatch/__tests__/webPhotoStore.test.ts`
- Modify: `package.json` (dev dependency only)

**Interfaces:**

```ts
export interface WebPhotoStore {
  isAvailable(): Promise<boolean>;
  put(userId: string, fileName: string, blob: Blob): Promise<void>;
  get(userId: string, fileName: string): Promise<Blob | null>;
  remove(userId: string, fileName: string): Promise<void>;
  list(userId: string): Promise<string[]>;
  clear(userId: string): Promise<void>;
  previewUri(userId: string, fileName: string): Promise<string | null>;
}

export const webPhotoStore: WebPhotoStore;
```

- Database: `prettycash-receipt-batch`, version `1`, store `files`, key path `key`.
- Record: `{ key, blob, mimeType: 'image/jpeg', updatedAt }`.
- Key: `${userId}/${fileName}`; `list` returns relative file names.
- `previewUri` creates an object URL; the caller revokes it.
- Signature report is useful: `webPhotoStore.ts` reports static reason when indexedDB is missing or broken.

- [ ] **Step 1: Add the test-only dependency**

```bash
npm install --save-dev fake-indexeddb
```

- [ ] **Step 2: Write the failing store tests**

`webPhotoStore.test.ts`:

```ts
import 'fake-indexeddb/auto';
import { webPhotoStore } from '../webPhotoStore';

const blob = (text: string) => new Blob([text], { type: 'image/jpeg' });

beforeEach(async () => {
  await webPhotoStore.clear('user-1');
  await webPhotoStore.clear('user-2');
});

it('round-trips a blob through the per-user store', async () => {
  await webPhotoStore.put('user-1', 'session/c1.jpg', blob('one'));

  expect(await webPhotoStore.get('user-1', 'session/c1.jpg')).toBeInstanceOf(Blob);
  expect(await webPhotoStore.list('user-1')).toEqual(['session/c1.jpg']);
});

it('isolates users', async () => {
  await webPhotoStore.put('user-1', 'c1.jpg', blob('one'));
  await webPhotoStore.put('user-2', 'c2.jpg', blob('two'));

  expect(await webPhotoStore.list('user-1')).toEqual(['c1.jpg']);
  expect(await webPhotoStore.list('user-2')).toEqual(['c2.jpg']);
});

it('removes one file and clears one user', async () => {
  await webPhotoStore.put('user-1', 'a.jpg', blob('a'));
  await webPhotoStore.put('user-1', 'b.jpg', blob('b'));

  await webPhotoStore.remove('user-1', 'a.jpg');
  expect(await webPhotoStore.list('user-1')).toEqual(['b.jpg']);

  await webPhotoStore.clear('user-1');
  expect(await webPhotoStore.list('user-1')).toEqual([]);
});

it('returns null for a missing blob', async () => {
  expect(await webPhotoStore.get('user-1', 'missing.jpg')).toBeNull();
});
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
npx jest src/services/receiptBatch/__tests__/webPhotoStore.test.ts --runInBand
```

Expected: FAIL — module does not exist.

- [ ] **Step 4: Implement the store**

- Lazy-open the database; cache the open promise.
- Close on `versionchange`; reject/return false on `blocked` or `error`.
- Use one readwrite transaction for `put`/`remove`/`clear`.
- `list` uses `getAllKeys()` and strips `${userId}/`.
- `clear` uses `IDBKeyRange.bound(`${userId}/`, `${userId}/\uffff`)`.
- `previewUri` returns `URL.createObjectURL(blob)` or `null`.
- Export a singleton plus a factory for tests if needed.
- Do not reference `indexedDB` at module load.

- [ ] **Step 5: Run the store tests**

```bash
npx jest src/services/receiptBatch/__tests__/webPhotoStore.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/services/receiptBatch/webPhotoStore.ts src/services/receiptBatch/__tests__/webPhotoStore.test.ts
git commit -m "feat: add web batch photo store"
```

---

### Task 2: Platform-aware image pipeline and previews

**Files:**
- Modify: `src/services/receiptBatch/images.ts`
- Create: `src/services/receiptBatch/useBatchPhotoUri.ts`
- Test: `src/services/receiptBatch/__tests__/imagesWeb.test.ts`
- Test: `src/services/receiptBatch/__tests__/useBatchPhotoUri.test.tsx`

**Interfaces:**

- Keep the existing `prepareImage`, `moveToFinal`, `deleteFile`, `readImageBase64`, `reconcile`, and `clearUserFiles` exports.
- Change `clearUserFiles` to return `Promise<void>`.
- Add `useBatchPhotoUri(userId: string, fileName: string): string | null`.

- [ ] **Step 1: Write the failing web image tests**

Mock `react-native` `Platform.OS = 'web'`, `webPhotoStore`, and `expo-image-manipulator`. Test:

- `prepareImage` stores a JPEG blob under `session/<captureId>.jpg` and revokes the manipulator URL.
- `moveToFinal` moves the session blob to `<captureId>.jpg`.
- `readImageBase64` returns the stored bytes as base64.
- `reconcile` promotes a session-only item, keeps a final item, marks a missing pair `PHOTO_MISSING`, and deletes unreferenced blobs.
- `clearUserFiles` clears the user store.

- [ ] **Step 2: Run the tests to verify they fail**

```bash
npx jest src/services/receiptBatch/__tests__/imagesWeb.test.ts --runInBand
```

Expected: FAIL — web branches do not exist.

- [ ] **Step 3: Implement the web branches**

- Import `Platform`.
- `prepareImage`: manipulate the source URI, save JPEG at quality 0.7, `fetch(saved.uri).blob()`, `webPhotoStore.put`, revoke the URL. Reuse the existing 1600 px constants.
- `moveToFinal`: get the session blob, throw `PHOTO_MISSING` when absent, put the final blob, remove the session blob.
- `deleteFile`: `webPhotoStore.remove`.
- `readImageBase64`: get the blob and use `FileReader`.
- `reconcile`: build a `ReconciliationFiles` implementation from `webPhotoStore.list` and delegate to the existing pure `reconcileItems`.
- `clearUserFiles`: `await webPhotoStore.clear`.
- Keep all native branches unchanged.

- [ ] **Step 4: Implement the preview hook**

```ts
export function useBatchPhotoUri(userId: string, fileName: string): string | null;
```

- Native: resolve `resolveFile(...).uri` in an effect.
- Web: call `webPhotoStore.previewUri`, keep the URL in state, revoke it on unmount or file change.
- Return `null` while loading or when the blob is missing.

- [ ] **Step 5: Write the failing hook test**

- Web: the hook returns an object URL after the store resolves; unmount revokes it.
- Native: the hook returns the native file URI.
- Missing file: returns null.

- [ ] **Step 6: Run the image and hook tests**

```bash
npx jest src/services/receiptBatch/__tests__/imagesWeb.test.ts src/services/receiptBatch/__tests__/useBatchPhotoUri.test.tsx --runInBand
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/services/receiptBatch/images.ts src/services/receiptBatch/useBatchPhotoUri.ts src/services/receiptBatch/__tests__/imagesWeb.test.ts src/services/receiptBatch/__tests__/useBatchPhotoUri.test.tsx
git commit -m "feat: add web batch image pipeline"
```

---

### Task 3: Web availability, picker, and routing

**Files:**
- Modify: `src/context/ReceiptBatchContext.tsx`
- Modify: `src/components/TabBar.tsx`
- Modify: `src/services/receiptBatch/picker.ts`
- Test: `src/context/__tests__/ReceiptBatchWeb.test.tsx`
- Test: `src/services/receiptBatch/__tests__/pickerWeb.test.ts`

**Interfaces:**

- `ReceiptBatchValue` adds `available: boolean`.
- `EMPTY_BATCH_VALUE.available = false`.
- Native provider value: `available: true`.

- [ ] **Step 1: Write the failing availability tests**

- Web with a working `webPhotoStore`: the provider mounts the native batch provider and reports `available: true`.
- Web with `webPhotoStore.isAvailable()` false: the provider exposes the empty value with `available: false`.
- `TabBar` uses the legacy `useReceiptPicker` path only when `Platform.OS === 'web' && !batch.available`.
- Web with batch available: `scan` and `gallery` call `pickCameraCapture` / `pickGalleryCaptures`, not the legacy picker.

- [ ] **Step 2: Run the tests to verify they fail**

```bash
npx jest src/context/__tests__/ReceiptBatchWeb.test.tsx src/services/receiptBatch/__tests__/pickerWeb.test.ts --runInBand
```

Expected: FAIL — web still bypasses the provider and picker.

- [ ] **Step 3: Implement the provider gate**

- Replace the unconditional `Platform.OS === 'web'` return in `ReceiptBatchProvider` with an availability check.
- On native, render the native provider immediately.
- On web, call `webPhotoStore.isAvailable()`; while false render the empty context; when true render the native provider.
- Add `available` to the context value and empty value.

- [ ] **Step 4: Route TabBar**

- Replace `const web = Platform.OS === 'web'` with `const legacyWeb = Platform.OS === 'web' && !batch.available`.
- `scan`/`gallery` use the legacy picker only when `legacyWeb`.
- All other paths use the batch picker.
- Keep manual entry unchanged.

- [ ] **Step 5: Make picker options web-safe**

- Do not pass `preferredAssetRepresentationMode` on web.
- Keep `allowsMultipleSelection: true`, `selectionLimit: remaining`, `quality: 1`.
- Camera uses the same `launchCameraAsync`; web file input supplies `capture`.
- Keep the 10-item cap and serial preparation.

- [ ] **Step 6: Run the availability and picker tests**

```bash
npx jest src/context/__tests__/ReceiptBatchWeb.test.tsx src/services/receiptBatch/__tests__/pickerWeb.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/context/ReceiptBatchContext.tsx src/components/TabBar.tsx src/services/receiptBatch/picker.ts src/context/__tests__/ReceiptBatchWeb.test.tsx src/services/receiptBatch/__tests__/pickerWeb.test.ts
git commit -m "feat: enable batch on supported web browsers"
```

---

### Task 4: Cleanup, purge, and reload reconciliation

**Files:**
- Modify: `src/services/receiptBatch/purge.ts`
- Modify: `src/services/receiptBatch/images.ts`
- Modify: `src/context/ReceiptBatchContext.tsx`
- Test: `src/services/receiptBatch/__tests__/purgeWeb.test.ts`

- [ ] **Step 1: Write the failing purge test**

- A web item with a local blob and a remote `receiptPath` is purged: IndexedDB clears, AsyncStorage clears, and `deleteReceipt` is called.
- A confirmed transaction is not touched.
- A second user’s blob remains.

- [ ] **Step 2: Implement the async clear**

- Await `clearUserFiles(userId)` in `purgeReceiptBatchUser`.
- Ensure `receiptBatchStore.clear` and `webPhotoStore.clear` both run.
- Keep the purge flag set before clearing so the runner stops.

- [ ] **Step 3: Web reload reconciliation**

- Ensure the provider’s existing load path uses the web `reconcile` implementation.
- Keep the cold-start guard so unsent session blobs are discarded once per browser document.
- On a supported web browser, submitted items resume; missing pairs become `PHOTO_MISSING`.

- [ ] **Step 4: Run the purge test**

```bash
npx jest src/services/receiptBatch/__tests__/purgeWeb.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/receiptBatch/purge.ts src/services/receiptBatch/images.ts src/context/ReceiptBatchContext.tsx src/services/receiptBatch/__tests__/purgeWeb.test.ts
git commit -m "feat: purge web batch storage"
```

---

### Task 5: Use web-safe previews in the UI

**Files:**
- Modify: `src/components/CaptureBar.tsx`
- Modify: `src/components/ReceiptBatchRow.tsx`
- Modify: `src/components/ReceiptBatchEdit.tsx`
- Modify: `src/components/ReceiptBatchScreen.tsx`
- Test: `src/components/__tests__/CaptureBarWeb.test.tsx`
- Test: `src/components/__tests__/ReceiptBatchRowWeb.test.tsx`

- [ ] **Step 1: Write the failing component tests**

- Capture bar renders a thumbnail from `useBatchPhotoUri`.
- Receipt row renders the thumbnail URI and falls back when null.
- Edit preview uses the hook, not `resolveFile`.
- Web review content is constrained to `maxWidth: 430`.

- [ ] **Step 2: Implement the hook usage**

- `CaptureBar`: extract a `CaptureThumbnail` child that calls `useBatchPhotoUri`.
- `ReceiptBatchRow`: call `useBatchPhotoUri(item.ownerId, item.localFileName)`.
- `ReceiptBatchEdit`: call the hook for the local preview.
- Remove direct `resolveFile` calls from components.

- [ ] **Step 3: Web review layout**

- Add `width: '100%'`, `maxWidth: 430`, and `alignSelf: 'center'` to `ReceiptBatchScreen` content.
- Keep the existing padding and safe areas.

- [ ] **Step 4: Run the component tests**

```bash
npx jest src/components/__tests__/CaptureBarWeb.test.tsx src/components/__tests__/ReceiptBatchRowWeb.test.tsx --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/CaptureBar.tsx src/components/ReceiptBatchRow.tsx src/components/ReceiptBatchEdit.tsx src/components/ReceiptBatchScreen.tsx src/components/__tests__/CaptureBarWeb.test.tsx src/components/__tests__/ReceiptBatchRowWeb.test.tsx
git commit -m "feat: render web batch previews"
```

---

### Task 6: Docs, brand, and verification

**Files:**
- Modify: `docs/architecture/06-receipts-ai.md`
- Modify: `docs/architecture/04-home.md`
- Modify: `docs/architecture/architecture-index.md`
- Modify: `docs/specs/06-receipts-ai/2026-12-12-batch-receipt-scanning-web-design.md`
- Create: `docs/plans/06-receipts-ai/2026-12-12-batch-receipt-scanning-web.md`

- [ ] **Step 1: Update architecture**

- Add the IndexedDB adapter, browser picker, web fallback, and 430 px review surface.
- Add this plan/spec to the module 06 index.
- Mark the spec and plan `Implementation status` as implemented in code after checks pass.

- [ ] **Step 2: Run the full checks**

```bash
npx tsc --noEmit
npm test -- --runInBand
npm run test:brand -- --runInBand
```

Expected: all pass.

- [ ] **Step 3: Browser checks**

- Chrome and Safari desktop: camera 1/3/10, gallery 1/5/10, 11th blocked.
- Reload after Ready and during Reading.
- Confirm and duplicate confirm.
- Sign out with drafts; second user sees nothing.
- IndexedDB-disabled fallback shows the old single-image flow.
- Hidden balances, dark mode, 430 px viewport.

- [ ] **Step 4: Commit**

```bash
git add docs/architecture/06-receipts-ai.md docs/architecture/04-home.md docs/architecture/architecture-index.md docs/specs/06-receipts-ai/2026-12-12-batch-receipt-scanning-web-design.md docs/plans/06-receipts-ai/2026-12-12-batch-receipt-scanning-web.md
git commit -m "docs: record web batch scanning"
```
