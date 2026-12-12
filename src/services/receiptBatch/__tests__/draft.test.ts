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

const item = (draft: ReceiptDraft): BatchItem => ({
  captureId: 'capture-1',
  ownerId: 'user-1',
  localFileName: 'capture-1.jpg',
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'ready',
  requestId: 'request-1',
  draft,
  receiptData: { raw: true },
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
  expect(input?.date).toBe('2026-12-11');
  expect(input?.time).toBe('10:00 AM');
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

it('defaults a missing date to today and a missing time to the current time', () => {
  const input = draftToTransactionInput(item(draft({ date: undefined, time: undefined })), categories);

  expect(input?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(input?.time).toMatch(/^\d{1,2}:\d{2} (AM|PM)$/);
});

it('warns but does not reject an items mismatch', () => {
  const mismatch = draft({ amount: 12, items: [{ name: 'Milk', price: 10 }] });

  expect(computeWarnings(mismatch)).toEqual(['items_mismatch']);
  expect(isDraftValid(mismatch)).toBe(true);
  expect(draftToTransactionInput(item(mismatch), categories)).not.toBeNull();
});
