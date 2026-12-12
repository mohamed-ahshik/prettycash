# 04 — Home Dashboard

Implementation status: Implemented in code; the batch device matrix is pending.

## Purpose

Own the default post-login screen: monthly balance, income/expense totals, month selection, the receipt-batch review entry points, and the grouped daily transaction list.

## Responsibilities

- Show the PrettyCash header and current date.
- Select a month/year and preserve it in `MonthContext`.
- Compute monthly balance, income, and expense totals.
- Group transactions by day for display.
- Hide/show monetary values consistently.
- Show the **Ready to confirm** receipt card, Home-only banner, and Home-tab indicator.
- Open transaction editing from the daily list.
- Link to the add-transaction sheet from the global tab bar.

## Main files

- `src/screens/HomeScreen.tsx` — dashboard composition.
- `src/components/BalanceCard.tsx` — balance and income/expense card.
- `src/components/MonthPicker.tsx` — month selector trigger.
- `src/components/MonthYearPickerModal.tsx` — month/year picker.
- `src/components/TransactionGroup.tsx` and `TransactionRow.tsx` — daily groups.
- `src/components/EditTransactionSheet.tsx` — edit flow entry.
- `src/components/ReceiptBatchCard.tsx` / `ReceiptBatchRow.tsx` — Ready to confirm card and rows.
- `src/components/ReceiptBatchBanner.tsx` — Home-only compact status banner.
- `src/context/ReceiptBatchContext.tsx` — batch state consumed by the card/banner.
- `src/context/MonthContext.tsx` — selected month/year.
- `src/utils/aggregate.ts` — totals, month filtering, combined shares.
- `src/utils/groupTransactions.ts` — grouping by day.
- `src/lib/balanceVisibility.ts` — local hide/show state.

## Data flow

```text
TransactionsContext
  → filterByMonth(transactions, YYYY-MM)
  → monthBalance / monthTotals
  → BalanceCard

filtered transactions
  → groupTransactionsByDay
  → TransactionGroup
  → TransactionRow
  → EditTransactionSheet
```

```text
ReceiptBatchContext.items
  → ReceiptBatchCard (3 rows, Ready > Failed > Reading)
  → ReceiptBatchScreen (full review/edit)
  → confirm/retry/remove
```

## Interaction model

- Tapping the month opens the month/year modal.
- Tapping a transaction opens the edit sheet.
- The add button is owned by the custom tab bar and opens the add flow.
- The Ready to confirm card is a collapsed summary by default; tapping the header expands up to 3 individual rows. It hides when only reading/failed items remain, leaving the banner in control.
- The Ready to confirm card counts only valid Ready items; Confirm all confirms those items, including `items_mismatch` warnings.
- The Home-only banner precedence is Ready > Reading > Failed. The Home tab badge is an indicator only; review opens from the card or banner.
- The Home card, banner, and tab indicator appear on mobile and on web.
- Nothing auto-opens when a batch finishes.
- Visually hidden balances still preserve layout through masked values.

## Boundaries

- Transaction persistence is owned by module 05.
- The home screen consumes derived values; it does not write SQL directly.
- Receipt capture is entered through the shared add button. Finished batch drafts enter review from the Home card or banner, not from a separate add action.
- Batch drafts are local-only; the Home card never counts them as transactions.

## Related documentation

- [[2026-09-17-home-month-picker-design]]
- [[2026-09-18-hide-show-balance-design]]
- [[2026-09-17-home-month-picker]]
- [[2026-09-18-hide-show-balance]]
- [[2026-12-12-batch-receipt-scanning-design]] (implemented in code; device matrix pending)
- [[2026-12-12-batch-receipt-scanning|Batch scanning implementation plan]]
- [[2026-12-12-batch-receipt-scanning-web-design]] (implemented in code; browser matrix pending)
- [[2026-12-12-batch-receipt-scanning-web|Web batch implementation plan]]
- [[architecture-index|Back to architecture index]]
