# 05 — Transactions

Implementation status: Implemented in code; the batch device matrix is pending.

## Purpose

Own the transaction domain end-to-end: manual entry, editing, deletion, line items, batch receipt confirmation, grouping, and the split add button interaction.

## Responsibilities

- Provide add/edit transaction forms.
- Validate amount, name, category, date, and time.
- Persist transactions and optional receipt line items.
- Confirm batch receipt drafts through `confirm_receipt_transaction` instead of the non-idempotent insert path.
- Update the local transaction context after writes.
- Support editable transactions by tapping a row.
- Split the add action into a direct manual shortcut and a camera action: mobile tap scans, mobile hold opens gallery, web tap opens a menu.
- Maintain transaction history for home, insights, and recurring processing.

## Main files

- `src/components/TransactionForm.tsx` — shared create/edit form.
- `src/components/AddTransactionSheet.tsx` — create sheet with manual/AI modes.
- `src/components/EditTransactionSheet.tsx` — edit sheet.
- `src/components/TransactionRow.tsx` / `TransactionGroup.tsx` — list presentation.
- `src/components/SplitAddButton.tsx` — mobile tap/hold camera; web menu trigger; direct manual shortcut.
- `src/components/AddActionSheet.tsx` — web Take photo / Choose photos / Enter manually menu.
- `src/components/TabBar.tsx` — hosts the add action.
- `src/context/TransactionsContext.tsx` — state, CRUD, refresh, batch confirm.
- `src/data/repositories/transactionsRepo.ts` — Supabase CRUD and `confirm_receipt_transaction`.
- `src/utils/aggregate.ts` — totals and monthly shares.
- `src/utils/groupTransactions.ts` — day grouping.

## Create flow

```text
Tab bar add action
  → AddTransactionSheet
  → TransactionForm
  → TransactionsContext.addTransaction
  → transactionsRepo.insertTransaction
  → Supabase transactions (+ transaction_items)
  → local state update
```

## Edit/delete flow

```text
TransactionRow press
  → EditTransactionSheet
  → TransactionsContext.updateTransaction / deleteTransaction
  → transactionsRepo
  → Supabase
  → local state reconciliation
```

## Receipt integration

The add sheet can be entered with `initialImage` or receipt data. The receipts/AI module owns extraction; this module owns converting the draft into a transaction and persisting it.

## Batch confirm flow

```text
ReceiptBatchContext.confirm(captureId)
  → draftToTransactionInput (validates name/amount, maps category/items)
  → uploadReceipt(base64, 'image/jpeg', captureId, ownerId) when needed
  → TransactionsContext.confirmReceipt
  → transactionsRepo.confirmReceiptTransaction
  → RPC confirm_receipt_transaction(...)
  → transaction + transaction_items committed atomically
  → refreshTransactions
  → delete local draft/file
```

- `capture_id` is text and unique per `(user_id, capture_id)`.
- A duplicate RPC returns the existing transaction ID, so a retry after a lost response cannot duplicate the transaction.
- The remote receipt object stays because the confirmed transaction references it. A failed confirm keeps the local item and `receiptPath` so the upload is not repeated.

## Validation and state

- Name and amount are required.
- Category selection follows expense/income type.
- Optional item rows support receipt line items.
- Writes update context immediately after a successful Supabase response.
- Errors are surfaced through context and form-level errors.

## Boundaries

- Transactions do not own categories or receipt analysis; they consume them.
- Recurring transactions are created server-side through module 09 and appear here as normal transactions.
- Analytics capture is side-effect logging only.

## Related documentation

- [[2026-09-18-editable-transactions-design]]
- [[2026-10-24-split-add-button-design]]
- [[2026-09-18-editable-transactions]]
- [[2026-10-24-split-add-button]]
- Cross-module: [[2026-09-13-add-transaction-ai-receipt-design]]
- [[2026-12-12-batch-receipt-scanning-design]] (implemented in code; device matrix pending)
- [[2026-12-12-batch-receipt-scanning|Batch scanning implementation plan]]
- [[architecture-index|Back to architecture index]]
