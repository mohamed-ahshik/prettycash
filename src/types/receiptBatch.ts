import type { LineItem, ReceiptDraft } from './index';

export type BatchItemStatus = 'queued' | 'sending' | 'reading' | 'ready' | 'failed';
export type BatchWarning = 'items_mismatch' | 'missing_name' | 'missing_amount';

export interface BatchError {
  code: string;
  message: string;
  retryable: boolean;
}

export interface BatchItem {
  captureId: string;
  ownerId: string;
  localFileName: string;
  mimeType: 'image/jpeg';
  createdAt: number;
  updatedAt: number;
  scanDate?: string;
  scanTime?: string;
  useReceiptTime?: boolean;
  transactionDate?: string;
  transactionTime?: string;
  status: BatchItemStatus;
  requestId: string;
  jobId?: string;
  phase?: 'enqueue' | 'poll';
  draft?: ReceiptDraft;
  receiptData?: unknown;
  receiptPath?: string;
  warnings?: BatchWarning[];
  error?: BatchError;
  resumeOnPro?: boolean;
}

export interface SessionCapture {
  captureId: string;
  fileName: string;
  mimeType: 'image/jpeg';
  createdAt: number;
}

export interface PreparedImage {
  fileName: string;
  mimeType: 'image/jpeg';
}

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
