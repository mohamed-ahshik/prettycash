# Batch Receipt Scanning — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 1–10 receipt batch capture, a two-slot local queue, durable local drafts, a Home review card, and an idempotent confirm.

**Architecture:** A `ReceiptBatchProvider` owns a per-user AsyncStorage store and a two-slot FIFO runner. Images are copied to the app document directory, resized with `expo-image-manipulator`, and sent with the existing `analyzeReceipt` client. Finished results become local drafts. Confirm uploads the image, then calls an atomic `confirm_receipt_transaction` RPC keyed by `capture_id`. Web keeps the current single-image flow.

**Tech Stack:** Expo SDK 58, React Native 0.88, TypeScript, Supabase, AsyncStorage, `expo-file-system`, `expo-image-manipulator`, Jest + react-test-renderer.

**Spec:** `docs/specs/06-receipts-ai/2026-12-12-batch-receipt-scanning-design.md`

**Implementation status:** Implemented in code 2026-12-12. Migration, native rebuild, and the manual device matrix remain rollout steps.

## Global Constraints

- Mobile only. Batch modules must not run on web.
- 10 receipts maximum. 2 total pipeline slots.
- `expo-file-system` new API: `File`, `Directory`, `Paths`.
- `expo-image-manipulator` new API: `manipulate(uri, { maxWidth, maxHeight })` → `renderAsync()` → `saveAsync({ compress: 0.7, format: SaveFormat.JPEG })`.
- Normalize every image to `image/jpeg`.
- Store relative file names, never absolute URIs.
- Every item has an immutable `ownerId`.
- No Supabase storage upload before confirm.
- Confirm is atomic through the RPC; never use `insertTransaction` for batch confirm.
- No hardcoded colors or fonts; use `src/theme`.
- No auto-open. Home card, Home banner, Home tab indicator.
- No `expo-updates`; every JS change needs a native build.

## Review Focus

- A user switch mid-upload or mid-confirm must not write into the next account.
- A cold start must not delete a queued image during session cleanup.
- A retry after a partial confirm must not duplicate the transaction or drop line items.
- Two concurrent status writes must not lose an item.
- A non-retryable rejection must not offer a Retry that will fail again.
- Hidden balances must stay hidden in the batch card.

---

### Task 1: Dependencies, migration, confirm RPC, and repository

**Files:**
- Modify: `package.json`
- Create: `supabase/migrations/20261212000000_add_transaction_capture_id.sql`
- Create: `src/types/receiptBatch.ts`
- Modify: `src/types/index.ts`
- Modify: `src/data/repositories/transactionsRepo.ts`
- Modify: `src/context/TransactionsContext.tsx`
- Test: `src/data/repositories/__tests__/transactionsRepo.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ConfirmReceiptInput {
    captureId: string;
    name: string;
    date: string;
    time: string;
    categoryId: string | null;
    type: 'expense';
    amount: number;
    icon: string;
    note?: string | null;
    receiptPath?: string | null;
    receiptData?: unknown;
    items: LineItem[];
  }
  export async function confirmReceiptTransaction(input: ConfirmReceiptInput): Promise<string>
  ```
- `TransactionsContext` adds `confirmReceipt(input): Promise<string>`.
- `confirmReceiptTransaction` calls:
  ```ts
  supabase.rpc('confirm_receipt_transaction', {
    p_capture_id, p_name, p_date, p_time, p_category_id, p_type,
    p_amount, p_icon, p_note, p_receipt_path, p_receipt_data, p_items,
  })
  ```
- It returns the RPC UUID and never calls `insertTransaction`.

- [ ] **Step 1: Install Expo packages**

```bash
npx expo install expo-file-system expo-image-manipulator
```

Expected versions from SDK 58: `expo-file-system ~58.0.17`, `expo-image-manipulator ~58.0.16`.

- [ ] **Step 2: Write the migration and RPC**

Use the exact SQL from spec §6.5: `capture_id text`, partial unique index, and
`confirm_receipt_transaction(...) returns uuid` with `security invoker`.

- [ ] **Step 3: Write the failing repository test**

Mock `../../lib/supabase` with `rpc: jest.fn()`. Assert `confirmReceiptTransaction` calls the RPC
with `p_capture_id` and `p_items`, returns the UUID, and propagates an error.

- [ ] **Step 4: Run the test to verify it fails**

```bash
npx jest src/data/repositories/__tests__/transactionsRepo.test.ts --runInBand
```

Expected: FAIL — `confirmReceiptTransaction` is not exported.

- [ ] **Step 5: Implement the type and repository**

Add `ConfirmReceiptInput` in `src/types/receiptBatch.ts` and export it from `src/types/index.ts`.
Implement `confirmReceiptTransaction` in `transactionsRepo.ts`. Wrap the RPC error in a typed
`ReceiptConfirmError` with `code` preserved.

Add `confirmReceipt` to `TransactionsContext`; call the repo and `refreshTransactions()`.

- [ ] **Step 6: Run the test**

```bash
npx jest src/data/repositories/__tests__/transactionsRepo.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json supabase/migrations/20261212000000_add_transaction_capture_id.sql src/types/receiptBatch.ts src/types/index.ts src/data/repositories/transactionsRepo.ts src/context/TransactionsContext.tsx src/data/repositories/__tests__/transactionsRepo.test.ts
git commit -m "feat: add idempotent receipt confirm"
```

---

### Task 2: Batch types, per-user store, owner pin

**Files:**
- Create: `src/services/receiptBatch/types.ts`
- Create: `src/services/receiptBatch/store.ts`
- Test: `src/services/receiptBatch/__tests__/store.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type BatchItemStatus = 'queued' | 'sending' | 'reading' | 'ready' | 'failed';
  export type BatchWarning = 'items_mismatch' | 'missing_name' | 'missing_amount';

  export interface BatchItem {
    captureId: string;
    ownerId: string;
    localFileName: string;
    mimeType: 'image/jpeg';
    createdAt: number;
    updatedAt: number;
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

  export interface ReceiptBatchStore {
    load(userId: string): Promise<BatchItem[]>;
    saveItem(userId: string, item: BatchItem): Promise<void>;
    removeItem(userId: string, captureId: string): Promise<void>;
    clear(userId: string): Promise<void>;
    loadSession(userId: string): Promise<SessionCapture[]>;
    saveSession(userId: string, captures: SessionCapture[]): Promise<void>;
    clearSession(userId: string): Promise<void>;
  }
  ```
- Keys:
  ```text
  @prettycash/receiptBatch/v1/<userId>/index
  @prettycash/receiptBatch/v1/<userId>/item/<captureId>
  @prettycash/receiptCaptureSession/v1/<userId>
  ```
- The store serializes every mutation with an internal promise queue. It writes the item before the
  index.
- `assertOwner(item, userId)` throws `OwnerMismatchError` when they differ.

- [ ] **Step 1: Write failing tests**

- `saveItem` then `load` returns the item.
- Two concurrent `saveItem` calls for different items both survive.
- `clear` removes the index and all item keys for that user and does not touch another user.
- `saveSession`/`loadSession` round-trips; `clearSession` removes it.
- `assertOwner` throws on a mismatch.

Mock AsyncStorage with an in-memory map.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/services/receiptBatch/__tests__/store.test.ts --runInBand
```

Expected: FAIL — modules do not exist.

- [ ] **Step 3: Implement types and store**

Use one `AsyncStorage` key per item; the index is `{ captureIds: string[] }`. A private
`enqueueWrite(fn)` chains promises. Do not store `raw`.

- [ ] **Step 4: Run tests**

```bash
npx jest src/services/receiptBatch/__tests__/store.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/receiptBatch/types.ts src/services/receiptBatch/store.ts src/services/receiptBatch/__tests__/store.test.ts
git commit -m "feat: add per-user batch store"
```

---

### Task 3: Image pipeline, promotion, reconciliation

**Files:**
- Create: `src/services/receiptBatch/images.ts`
- Test: `src/services/receiptBatch/__tests__/images.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface PreparedImage { fileName: string; mimeType: 'image/jpeg' }
  export async function prepareImage(userId: string, captureId: string, uri: string): Promise<PreparedImage>
  export async function moveToFinal(userId: string, captureId: string): Promise<PreparedImage>
  export function resolveFile(userId: string, fileName: string): File
  export async function deleteFile(userId: string, fileName: string): Promise<void>
  export async function reconcile(userId: string, items: BatchItem[]): Promise<BatchItem[]>
  ```
- `prepareImage` copies the picker URI into `receipts/<userId>/session/<captureId>.jpg`, resizes and
  saves JPEG with the new ImageManipulator API, then deletes the temporary manipulator output.
- `moveToFinal` moves session → `receipts/<userId>/<captureId>.jpg`.
- `reconcile` follows spec §6.3: final exists → keep; final missing + session exists → move; both
  missing → mark `PHOTO_MISSING`; delete unreferenced session/final files.

- [ ] **Step 1: Write failing tests**

Mock `expo-file-system` classes and `expo-image-manipulator`.
- `prepareImage` returns `image/jpeg` and the final session name.
- `reconcile` marks a missing pair as `failed` with `PHOTO_MISSING`.
- `reconcile` promotes a session file when the final file is missing.
- `reconcile` deletes an unreferenced session file.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/services/receiptBatch/__tests__/images.test.ts --runInBand
```

Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement**

Use `Paths.document`, `Directory`, `File`. Use
`ImageManipulator.manipulate(uri, { maxWidth: 1600, maxHeight: 1600 })`, `renderAsync()`,
`saveAsync({ compress: 0.7, format: SaveFormat.JPEG })`.

- [ ] **Step 4: Run tests**

```bash
npx jest src/services/receiptBatch/__tests__/images.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/receiptBatch/images.ts src/services/receiptBatch/__tests__/images.test.ts
git commit -m "feat: add batch image pipeline"
```

---

### Task 4: Queue runner and provider

**Files:**
- Create: `src/services/receiptBatch/queue.ts`
- Create: `src/context/ReceiptBatchContext.tsx`
- Test: `src/services/receiptBatch/__tests__/queue.test.ts`
- Test: `src/context/__tests__/ReceiptBatchContext.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface ReceiptBatchValue {
    items: BatchItem[];
    activeCount: number;
    readyCount: number;
    reviewVisible: boolean;
    openReview(): void;
    closeReview(): void;
    submitCaptures(captures: SessionCapture[]): Promise<void>;
    retry(captureId: string): Promise<void>;
    remove(captureId: string): Promise<void>;
    confirm(captureId: string): Promise<void>;
    confirmAll(): Promise<void>;
    discardAll(): Promise<void>;
  }
  ```
- `ReceiptBatchProvider` consumes `useAuth`, `useSubscription` (`isReady`, `canScan`, `openPaywall`),
  `useCategories`, `useTransactions.confirmReceipt`, `useCurrency`, and `useBalanceVisibility`.
- Two FIFO slots. Each slot runs `analyzeReceipt` with `onJobId`; persists `jobId` and `reading`;
  resolves to `ready` or `failed`.
- Retry matrix from spec §9. `SUBSCRIPTION_REQUIRED` stops the queue, sets `resumeOnPro`, and opens
  the paywall once.
- `AppState` pauses and resumes the runner.
- Owner pin: capture `ownerId`; assert before every network/write; on auth change cancel, ignore late
  results, and clear the old user.

- [ ] **Step 1: Write failing queue tests**

- Two items run at most two at a time.
- `onJobId` persists `jobId` before the promise resolves.
- Poll network error resumes with the same `jobId`.
- Enqueue network error reuses `requestId`.
- Terminal failure gets a new `requestId` on retry.
- `NOT_A_RECEIPT` has `retryable=false`.
- `SUBSCRIPTION_REQUIRED` stops the queue and sets `resumeOnPro`.
- Owner change discards late results.

Use fake `analyzeReceipt` / `resumeReceiptAnalysis` and a fake store.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/services/receiptBatch/__tests__/queue.test.ts --runInBand
```

Expected: FAIL — modules do not exist.

- [ ] **Step 3: Implement the runner and provider**

Queue worker loop with two slots. Persist after every transition. Provider exposes the value and
mounts the runner. No UI in this task.

- [ ] **Step 4: Run tests**

```bash
npx jest src/services/receiptBatch/__tests__/queue.test.ts src/context/__tests__/ReceiptBatchContext.test.tsx --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/receiptBatch/queue.ts src/context/ReceiptBatchContext.tsx src/services/receiptBatch/__tests__/queue.test.ts src/context/__tests__/ReceiptBatchContext.test.tsx
git commit -m "feat: add batch queue and provider"
```

---

### Task 5: Capture flow, capture bar, and entry gate

**Files:**
- Modify: `src/hooks/useReceiptPicker.ts`
- Create: `src/services/receiptBatch/picker.ts`
- Create: `src/components/CaptureBar.tsx`
- Modify: `src/components/SplitAddButton.tsx` or the scan entry that calls the camera
- Test: `src/components/__tests__/CaptureBar.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface SessionCapture { captureId: string; fileName: string; mimeType: 'image/jpeg' }
  export async function pickCameraCapture(): Promise<SessionCapture | null>
  export async function pickGalleryCaptures(): Promise<SessionCapture[]>
  ```
- `pickCameraCapture` requests permission, launches the system camera with
  `preferredAssetRepresentationMode: 'compatible'`, prepares the image, and saves the session.
- `pickGalleryCaptures` uses `allowsMultipleSelection: true`, `selectionLimit: 10`, and prepares each
  asset.
- `CaptureBar` shows count, thumbnails, Scan now, Add another, close/discard.
- Entry gate: `isReady` and `canScan`; paywall when not Pro; no launch before ready.

- [ ] **Step 1: Write failing component tests**

- Capture bar disables Add another at 10.
- Close with 3 captures shows a discard alert.
- Scan now calls `submitCaptures` with 3 items.
- Gallery selection above 10 is capped.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/components/__tests__/CaptureBar.test.tsx --runInBand
```

Expected: FAIL.

- [ ] **Step 3: Implement picker and capture bar**

Use the image pipeline and store session. Use `colors.overlay` for the scrim. No new colors.

- [ ] **Step 4: Run tests**

```bash
npx jest src/components/__tests__/CaptureBar.test.tsx --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useReceiptPicker.ts src/services/receiptBatch/picker.ts src/components/CaptureBar.tsx src/components/SplitAddButton.tsx src/components/__tests__/CaptureBar.test.tsx
git commit -m "feat: add batch capture flow"
```

---

### Task 6: Home card, banner, and tab indicator

**Files:**
- Create: `src/components/ReceiptBatchCard.tsx`
- Create: `src/components/ReceiptBatchRow.tsx`
- Create: `src/components/ReceiptBatchBanner.tsx`
- Modify: `src/screens/HomeScreen.tsx`
- Modify: `src/components/TabBar.tsx`
- Test: `src/components/__tests__/ReceiptBatchCard.test.tsx`
- Test: `src/components/__tests__/ReceiptBatchBanner.test.tsx`

**Interfaces:**
- Card props: `items`, `onConfirm`, `onConfirmAll`, `onEdit`, `onRetry`, `onRemove`, `onViewAll`.
- Banner props: `items`, `onPress`.
- Home card appears above Daily transactions; 3 rows max, sort Ready > Failed > Reading/queued.
- Banner precedence Ready > Reading > Failed; counts per spec §5.8.
- Tab indicator is a separate badge, not the focused-tab dot.

- [ ] **Step 1: Write failing tests**

- Card hides at zero active items.
- 3 Ready + 2 Failed shows 3 rows and `View all (5)`.
- Header count and Confirm all count only valid Ready.
- `missing_name` row shows Needs details and is skipped by Confirm all.
- Banner picks Ready over Reading and shows the right counts.
- Hidden balance masks amounts.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/components/__tests__/ReceiptBatchCard.test.tsx src/components/__tests__/ReceiptBatchBanner.test.tsx --runInBand
```

Expected: FAIL.

- [ ] **Step 3: Implement**

Use `CategoryAvatar`, `text.overline`, `text.money`, `useCurrency`, `useBalanceVisibility`,
`colors.expenseText`, `colors.accent`, `colors.dangerSurface`, `shadows.e1`.

- [ ] **Step 4: Run tests**

```bash
npx jest src/components/__tests__/ReceiptBatchCard.test.tsx src/components/__tests__/ReceiptBatchBanner.test.tsx --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/ReceiptBatchCard.tsx src/components/ReceiptBatchRow.tsx src/components/ReceiptBatchBanner.tsx src/screens/HomeScreen.tsx src/components/TabBar.tsx src/components/__tests__/ReceiptBatchCard.test.tsx src/components/__tests__/ReceiptBatchBanner.test.tsx
git commit -m "feat: add home batch card and banner"
```

---

### Task 7: Review, edit, confirm, remove

**Files:**
- Create: `src/components/ReceiptBatchScreen.tsx`
- Create: `src/components/ReceiptBatchEdit.tsx`
- Test: `src/components/__tests__/ReceiptBatchScreen.test.tsx`
- Test: `src/components/__tests__/ReceiptBatchEdit.test.tsx`

**Interfaces:**
- `ReceiptBatchScreen` uses `useReceiptBatch()`; full-screen modal; rows; Confirm all; Discard all;
  per-item Remove; receipt thumbnail.
- `ReceiptBatchEdit` receives `item`, `onSave`, `onRetake`, `onRemove`; renders `TransactionForm`
  with `initialDate`, `initialCategoryId`, and a local/signed image preview. It never calls
  `AddTransactionSheet`'s analyze path.
- Confirm uses `draftToTransactionInput` (Task 1/8 helper).

- [ ] **Step 1: Write failing tests**

- Confirm all confirms only valid Ready items.
- Empty name forces Edit and is skipped by Confirm all.
- Failed row shows Retry/Edit; `NOT_A_RECEIPT` hides Retry.
- Remove deletes the item.
- Edit passes the same `captureId` and initial date/category.
- Thumbnail uses the local URI; signed URL after `receiptPath`.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/components/__tests__/ReceiptBatchScreen.test.tsx src/components/__tests__/ReceiptBatchEdit.test.tsx --runInBand
```

Expected: FAIL.

- [ ] **Step 3: Implement**

One full-screen modal with internal list/edit views; no nested `BottomSheet` modals. Use existing
`TransactionForm`. Confirm uploads with `uploadReceipt(..., captureId)` after asserting owner, then
calls `confirmReceipt`; on success/conflict delete the local file and item.

- [ ] **Step 4: Run tests**

```bash
npx jest src/components/__tests__/ReceiptBatchScreen.test.tsx src/components/__tests__/ReceiptBatchEdit.test.tsx --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/ReceiptBatchScreen.tsx src/components/ReceiptBatchEdit.tsx src/components/__tests__/ReceiptBatchScreen.test.tsx src/components/__tests__/ReceiptBatchEdit.test.tsx
git commit -m "feat: add batch review and edit"
```

---

### Task 8: Auth purge, App wiring, web gate, and draft mapping helper

**Files:**
- Modify: `App.tsx`
- Modify: `src/context/DeletionContext.tsx`
- Create: `src/services/receiptBatch/draft.ts`
- Test: `src/services/receiptBatch/__tests__/draft.test.ts`
- Test: `src/context/__tests__/ReceiptBatchAuth.test.tsx`

**Interfaces:**
- `draftToTransactionInput(draft, categories, receiptPath): ConfirmReceiptInput | null`; `null` for
  missing name or amount ≤ 0.
- `ReceiptBatchProvider` mounts inside Auth/Subscription/Categories/Transactions in `App.tsx`.
- On web (`Platform.OS === 'web'`), the provider returns children unchanged and the capture entry is
  hidden.
- Auth effect: capture previous user ID; on change/sign-out cancel, clear keys/files, delete remote
  objects for items with `receiptPath`; call from `deleteAccountNow` too.

- [ ] **Step 1: Write failing tests**

- `draftToTransactionInput` maps merchant/amount/date/category/items.
- Empty merchant and zero amount return `null`.
- Deleted category falls back to Uncategorized.
- Sign-out clears the old user and not the new user.
- Web provider does not load the store or images.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/services/receiptBatch/__tests__/draft.test.ts src/context/__tests__/ReceiptBatchAuth.test.tsx --runInBand
```

Expected: FAIL.

- [ ] **Step 3: Implement**

Mount the provider. Add the purge effect and the web gate. Use `selectInitialCategoryId`.

- [ ] **Step 4: Run tests**

```bash
npx jest src/services/receiptBatch/__tests__/draft.test.ts src/context/__tests__/ReceiptBatchAuth.test.tsx --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add App.tsx src/context/DeletionContext.tsx src/services/receiptBatch/draft.ts src/services/receiptBatch/__tests__/draft.test.ts src/context/__tests__/ReceiptBatchAuth.test.tsx
git commit -m "feat: wire batch provider and auth purge"
```

---

### Task 9: Architecture docs, brand, accessibility, verification

**Files:**
- Modify: `docs/architecture/06-receipts-ai.md`
- Modify: `docs/architecture/04-home.md`
- Modify: `docs/architecture/03-data-platform.md`
- Modify: `docs/architecture/05-transactions.md`
- Modify: `docs/architecture/architecture-index.md`
- Modify: `docs/specs/06-receipts-ai/2026-12-12-batch-receipt-scanning-design.md` (status)
- Modify: `docs/plans/06-receipts-ai/2026-12-12-batch-receipt-scanning.md` (status)

- [ ] **Step 1: Update docs**

Batch modules, flow, `capture_id`, RPC, Home card/banner, tab indicator, and the native build
requirement. Set both statuses to implemented after the checks pass.

- [ ] **Step 2: Run brand and accessibility checks**

- `npm run test:brand`
- `npm test -- --runInBand`
- `npx tsc --noEmit`

- [ ] **Step 3: Manual device checks**

Run the matrix in spec §12: camera/gallery counts, kill/resume, sign-out, duplicate confirm,
HEIC/48 MP, hidden balances, dark mode, web hidden.

- [ ] **Step 4: Commit**

```bash
git add docs/architecture/06-receipts-ai.md docs/architecture/04-home.md docs/architecture/03-data-platform.md docs/architecture/05-transactions.md docs/architecture/architecture-index.md docs/specs/06-receipts-ai/2026-12-12-batch-receipt-scanning-design.md docs/plans/06-receipts-ai/2026-12-12-batch-receipt-scanning.md
git commit -m "docs: record batch receipt scanning"
```
