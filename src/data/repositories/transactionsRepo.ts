import { supabase } from '../../lib/supabase';
import { ConfirmReceiptInput, Transaction } from '../../types';
import { mapTransactionRow } from './mappers';

export class ReceiptConfirmError extends Error {
  code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ReceiptConfirmError';
    this.code = code;
  }
}

export async function listTransactions(): Promise<Transaction[]> {
  const { data, error } = await supabase.from('transactions')
    .select('*, transaction_items(*)')
    .order('date', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapTransactionRow);
}

export async function insertTransaction(input: Omit<Transaction, 'id'>): Promise<Transaction> {
  const { data, error } = await supabase.from('transactions').insert({
    name: input.name, date: input.date, time: input.time, category_id: input.categoryId || null,
    type: input.type, amount: input.amount, icon: input.icon, note: input.note ?? null,
    receipt_path: input.receiptPath ?? null,
    receipt_data: input.receiptData ?? null,
  }).select().single();
  if (error) throw error;
  if (input.items && input.items.length) {
    const { error: itemsError } = await supabase.from('transaction_items').insert(
      input.items.map((it, i) => ({ transaction_id: data.id, name: it.name, quantity: it.quantity ?? null, price: it.price, position: i }))
    );
    if (itemsError) throw itemsError;
  }
  return mapTransactionRow({ ...data, transaction_items: input.items ?? [] });
}

export async function updateTransaction(
  id: string,
  input: Omit<Transaction, 'id'>,
): Promise<Transaction> {
  const { data, error } = await supabase.from('transactions').update({
    name: input.name, date: input.date, time: input.time, category_id: input.categoryId || null,
    type: input.type, amount: input.amount, icon: input.icon, note: input.note ?? null,
  }).eq('id', id).select().single();
  if (error) throw error;

  const { error: deleteError } = await supabase.from('transaction_items').delete().eq('transaction_id', id);
  if (deleteError) throw deleteError;

  if (input.items && input.items.length) {
    const { error: itemsError } = await supabase.from('transaction_items').insert(
      input.items.map((it, i) => ({ transaction_id: id, name: it.name, quantity: it.quantity ?? null, price: it.price, position: i })),
    );
    if (itemsError) throw itemsError;
  }

  return mapTransactionRow({ ...data, transaction_items: input.items ?? [] });
}

export async function deleteTransaction(id: string): Promise<void> {
  const { error } = await supabase.from('transactions').delete().eq('id', id);
  if (error) throw error;
}

export async function confirmReceiptTransaction(input: ConfirmReceiptInput): Promise<string> {
  const { data, error } = await supabase.rpc('confirm_receipt_transaction', {
    p_capture_id: input.captureId,
    p_name: input.name,
    p_date: input.date,
    p_time: input.time,
    p_category_id: input.categoryId,
    p_type: input.type,
    p_amount: input.amount,
    p_icon: input.icon,
    p_note: input.note ?? null,
    p_receipt_path: input.receiptPath ?? null,
    p_receipt_data: input.receiptData ?? null,
    p_items: input.items.map((item, index) => ({
      name: item.name,
      quantity: item.quantity ?? null,
      price: item.price,
      position: index,
    })),
  });
  if (error) {
    throw new ReceiptConfirmError(
      typeof error.message === 'string' ? error.message : 'Could not confirm this receipt.',
      typeof error.code === 'string' ? error.code : undefined,
    );
  }
  return String(data);
}
