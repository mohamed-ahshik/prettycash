import { CategoryItem, ReceiptDraft } from '../../../types';
import {
  computeWarnings,
  draftToTransactionInput,
  isDraftValid,
} from '../draft';
import type { BatchItem } from '../types';

const categories: CategoryItem[] = [
  { id: 'groceries', name: 'Groceries', type: 'expense', icon: 'cart', colorBg: '#fff', colorFg: '#000' },
  {
    id: 'uncategorized',
    name: 'Uncategorized',
    type: 'expense',
    icon: 'shape-outline',
    colorBg: '#fff',
    colorFg: '#000',
    isUncategorized: true,
  },
];

const item = (
  draft: ReceiptDraft,
  overrides: Partial<BatchItem> = {},
): BatchItem => ({
  captureId: 'capture-1',
  ownerId: 'user-1',
  localFileName: 'capture-1.jpg',
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'ready',
  requestId: 'request-1',
  scanDate: '2026-12-12',
  scanTime: '2:45 PM',
  draft,
  receiptData: { raw: true },
  ...overrides,
});

const draft = (overrides: Partial<ReceiptDraft> = {}): ReceiptDraft => ({
  merchant: 'FairPrice',
  amount: 10,
  date: '2026-12-11',
  time: '10:00 AM',
  note: '',
  items: [{ name: 'Milk', price: 10 }],
  categoryId: 'groceries',
  ...overrides,
});

it('maps a complete draft to a confirm input', () => {
  const input = draftToTransactionInput(item(draft()), categories, 'user-1/capture-1.jpg');

  expect(input).toMatchObject({
    captureId: 'capture-1',
    name: 'FairPrice',
    amount: 10,
    categoryId: 'groceries',
    type: 'expense',
    icon: 'cart',
    receiptPath: 'user-1/capture-1.jpg',
  });
  expect(input?.date).toBe('2026-12-12');
  expect(input?.time).toBe('2:45 PM');
  expect(input?.items).toEqual([
    { id: 'capture-1-0', name: 'Milk', quantity: undefined, price: 10 },
  ]);
});

it('rejects an empty merchant and a zero amount', () => {
  expect(isDraftValid(draft({ merchant: '   ' }))).toBe(false);
  expect(isDraftValid(draft({ amount: 0 }))).toBe(false);
  expect(computeWarnings(draft({ merchant: '', amount: 0 }))).toEqual([
    'missing_name',
    'missing_amount',
  ]);
});

it('falls back to Uncategorized when the drafted category was deleted', () => {
  const input = draftToTransactionInput(item(draft({ categoryId: 'deleted' })), categories);

  expect(input?.categoryId).toBe('uncategorized');
});

it('keeps scan time when the draft has no receipt date or time', () => {
  const input = draftToTransactionInput(
    item(draft({ date: undefined, time: undefined })),
    categories,
  );

  expect(input?.date).toBe('2026-12-12');
  expect(input?.time).toBe('2:45 PM');
});

it('uses the receipt date and time only when the user chooses them', () => {
  const input = draftToTransactionInput(
    item(draft(), { useReceiptTime: true }),
    categories,
  );

  expect(input?.date).toBe('2026-12-11');
  expect(input?.time).toBe('10:00 AM');
});

it('uses manual date and time overrides', () => {
  const input = draftToTransactionInput(
    item(draft(), {
      transactionDate: '2026-12-10',
      transactionTime: '8:05 AM',
    }),
    categories,
  );

  expect(input?.date).toBe('2026-12-10');
  expect(input?.time).toBe('8:05 AM');
});

it('falls back to the item createdAt when legacy scan fields are missing', () => {
  const captured = new Date(2026, 11, 12, 16, 30).getTime();
  const input = draftToTransactionInput(
    item(draft(), { createdAt: captured, scanDate: undefined, scanTime: undefined }),
    categories,
  );

  expect(input?.date).toBe('2026-12-12');
  expect(input?.time).toMatch(/4:30 PM|16:30/);
});

it('warns but does not reject an items mismatch', () => {
  const mismatch = draft({ amount: 12, items: [{ name: 'Milk', price: 10 }] });

  expect(computeWarnings(mismatch)).toEqual(['items_mismatch']);
  expect(isDraftValid(mismatch)).toBe(true);
  expect(draftToTransactionInput(item(mismatch), categories)).not.toBeNull();
});
