jest.mock('../../../lib/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

import { supabase } from '../../../lib/supabase';
import {
  confirmReceiptTransaction,
  deleteTransaction,
  ReceiptConfirmError,
  updateTransaction,
} from '../transactionsRepo';

const from = supabase.from as unknown as jest.Mock;
const rpc = supabase.rpc as unknown as jest.Mock;

beforeEach(() => {
  from.mockReset();
  rpc.mockReset();
});

it('updates a transaction and replaces its items', async () => {
  const single = jest.fn().mockResolvedValue({
    data: {
      id: 't1', name: 'New', date: '2026-09-18', time: '1:00 PM', category_id: 'c1',
      type: 'expense', amount: 5, icon: 'x', note: null, receipt_path: null, receipt_data: null,
    },
    error: null,
  });
  const update = jest.fn((_payload: Record<string, unknown>) => ({ eq: jest.fn(() => ({ select: jest.fn(() => ({ single })) })) }));
  const itemsEq = jest.fn().mockResolvedValue({ error: null });
  const itemsDelete = jest.fn(() => ({ eq: itemsEq }));
  const itemsInsert = jest.fn().mockResolvedValue({ error: null });
  from.mockImplementation((table: string) =>
    table === 'transactions' ? { update } : { delete: itemsDelete, insert: itemsInsert },
  );

  const out = await updateTransaction('t1', {
    name: 'New', date: '2026-09-18', time: '1:00 PM', categoryId: 'c1', type: 'expense',
    amount: 5, icon: 'x', items: [{ id: 'i1', name: 'Milk', price: 2 }],
  });

  expect(update).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'New', amount: 5, category_id: 'c1' }),
  );
  expect(update.mock.calls[0][0]).not.toHaveProperty('receipt_data');
  expect(update.mock.calls[0][0]).not.toHaveProperty('receipt_path');
  expect(itemsDelete).toHaveBeenCalled();
  expect(itemsInsert).toHaveBeenCalledWith([
    expect.objectContaining({ transaction_id: 't1', name: 'Milk', price: 2, position: 0 }),
  ]);
  expect(out.name).toBe('New');
  expect(out.items).toEqual([{ id: 'i1', name: 'Milk', quantity: undefined, price: 2 }]);
});

it('deletes a transaction by id', async () => {
  const eq = jest.fn().mockResolvedValue({ error: null });
  const del = jest.fn(() => ({ eq }));
  from.mockImplementation(() => ({ delete: del }));

  await deleteTransaction('t1');

  expect(del).toHaveBeenCalled();
  expect(eq).toHaveBeenCalledWith('id', 't1');
});

it('confirms a receipt through the idempotent RPC', async () => {
  rpc.mockResolvedValue({ data: 'tx-1', error: null });

  const id = await confirmReceiptTransaction({
    captureId: 'capture-1',
    name: 'FairPrice',
    date: '2026-12-12',
    time: '10:00 AM',
    categoryId: 'cat-1',
    type: 'expense',
    amount: 34.8,
    icon: 'cart',
    note: null,
    receiptPath: 'user-1/capture-1.jpg',
    receiptData: { merchant: 'FairPrice' },
    items: [{ id: 'i1', name: 'Milk', quantity: 1, price: 3.2 }],
  });

  expect(id).toBe('tx-1');
  expect(rpc).toHaveBeenCalledWith('confirm_receipt_transaction', {
    p_capture_id: 'capture-1',
    p_name: 'FairPrice',
    p_date: '2026-12-12',
    p_time: '10:00 AM',
    p_category_id: 'cat-1',
    p_type: 'expense',
    p_amount: 34.8,
    p_icon: 'cart',
    p_note: null,
    p_receipt_path: 'user-1/capture-1.jpg',
    p_receipt_data: { merchant: 'FairPrice' },
    p_items: [{ name: 'Milk', quantity: 1, price: 3.2, position: 0 }],
  });
});

it('preserves the RPC error code', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'denied' } });

  await expect(
    confirmReceiptTransaction({
      captureId: 'capture-1',
      name: 'FairPrice',
      date: '2026-12-12',
      time: '10:00 AM',
      categoryId: null,
      type: 'expense',
      amount: 1,
      icon: 'cart',
      items: [],
    }),
  ).rejects.toMatchObject({ name: 'ReceiptConfirmError', code: '42501' });
});
