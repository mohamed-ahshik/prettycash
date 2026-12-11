import { CategoryItem, ReceiptDraft } from '../../types';
import { selectInitialCategoryId } from '../../utils/categorySelection';
import type { BatchItem, BatchWarning, ConfirmReceiptInput } from './types';

function todayString(): string {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

function currentTimeString(): string {
  const d = new Date();
  let hours = d.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${String(d.getMinutes()).padStart(2, '0')} ${ampm}`;
}

function isValidDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

export function computeWarnings(draft: ReceiptDraft): BatchWarning[] {
  const warnings: BatchWarning[] = [];
  if (!draft.merchant.trim()) warnings.push('missing_name');
  if (!(draft.amount > 0)) warnings.push('missing_amount');

  const itemTotal = draft.items.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
  if (draft.amount > 0 && Math.abs(itemTotal - draft.amount) > Math.max(0.01, 0.01 * draft.amount)) {
    warnings.push('items_mismatch');
  }
  return warnings;
}

export function isDraftValid(draft: ReceiptDraft): boolean {
  return !computeWarnings(draft).some(
    (warning) => warning === 'missing_name' || warning === 'missing_amount',
  );
}

export function isItemValid(item: BatchItem): boolean {
  return item.status === 'ready' && Boolean(item.draft) && isDraftValid(item.draft as ReceiptDraft);
}

export function draftToTransactionInput(
  item: BatchItem,
  expenseCategories: CategoryItem[],
  receiptPath?: string | null,
): ConfirmReceiptInput | null {
  const draft = item.draft;
  if (!draft || !isDraftValid(draft)) return null;

  const categoryId = selectInitialCategoryId(draft, expenseCategories) ?? null;
  const category = expenseCategories.find((entry) => entry.id === categoryId);
  const amount = Number(draft.amount);

  return {
    captureId: item.captureId,
    name: draft.merchant.trim(),
    date: isValidDate(draft.date) ? draft.date : todayString(),
    time: draft.time?.trim() || currentTimeString(),
    categoryId,
    type: 'expense',
    amount,
    icon: category?.icon ?? 'receipt',
    note: draft.note.trim() || null,
    receiptPath: receiptPath ?? item.receiptPath ?? null,
    receiptData: item.receiptData,
    items: draft.items.map((line, index) => ({
      id: `${item.captureId}-${index}`,
      name: line.name,
      quantity: line.quantity,
      price: Number(line.price) || 0,
    })),
  };
}
