import { createId } from '../../utils/ids';
import type { AnalyzedReceipt, AnalyzeOptions, ReceiptAnalysisError } from '../receiptAnalysis';
import { ReceiptAnalysisError as AnalysisError } from '../receiptAnalysis';
import { computeWarnings } from './draft';
import type { BatchError, BatchItem, BatchItemStatus } from './types';

export interface QueueAnalysisConfig {
  autoCategorize: boolean;
  categories: NonNullable<AnalyzeOptions['categories']>;
}

export interface QueueDependencies {
  analyze: (
    base64: string,
    mimeType: string,
    options?: AnalyzeOptions,
  ) => Promise<AnalyzedReceipt>;
  resume: (
    jobId: string,
    options?: Pick<AnalyzeOptions, 'onPollRetry'>,
  ) => Promise<AnalyzedReceipt>;
  readImage: (
    userId: string,
    localFileName: string,
  ) => Promise<{ base64: string; mimeType: string }>;
  save: (item: BatchItem) => Promise<void>;
  isOwner: (ownerId: string) => boolean;
  onSubscriptionRequired: () => void;
  onUnauthorized?: () => void;
  shouldStop?: () => boolean;
}

function touch(item: BatchItem, patch: Partial<BatchItem>): BatchItem {
  return { ...item, ...patch, updatedAt: Date.now() };
}

function errorFrom(error: unknown): ReceiptAnalysisError | null {
  return error instanceof AnalysisError ? error : null;
}

function failedStatus(
  item: BatchItem,
  error: BatchError,
  patch: Partial<BatchItem> = {},
): BatchItem {
  return touch(item, {
    status: 'failed',
    error,
    ...patch,
  });
}

function mapFailure(
  item: BatchItem,
  error: unknown,
  deps: QueueDependencies,
): BatchItem {
  const analysis = errorFrom(error);
  const code = analysis?.code ?? 'INTERNAL';
  const message = analysis?.message ?? 'Receipt analysis failed.';
  const phase = analysis?.phase ?? item.phase;
  const jobId = analysis?.jobId ?? item.jobId;

  if (code === 'SUBSCRIPTION_REQUIRED') {
    deps.onSubscriptionRequired();
    return failedStatus(
      item,
      { code, message, retryable: true },
      { phase, jobId, resumeOnPro: true },
    );
  }

  if (code === 'NOT_AUTHENTICATED' || code === 'UNAUTHORIZED' || code === '401') {
    deps.onUnauthorized?.();
    return failedStatus(
      item,
      { code: 'UNAUTHORIZED', message, retryable: false },
      { phase, jobId, resumeOnPro: false },
    );
  }

  if (code === 'NOT_A_RECEIPT') {
    return failedStatus(
      item,
      { code, message, retryable: false },
      { phase, jobId, resumeOnPro: false },
    );
  }

  if (code === 'PHOTO_MISSING' || code === 'PREPARE_FAILED') {
    return failedStatus(
      item,
      { code, message, retryable: false },
      { phase, jobId, resumeOnPro: false },
    );
  }

  return failedStatus(
    item,
    { code, message, retryable: true },
    { phase, jobId, resumeOnPro: false },
  );
}

export async function processBatchItem(
  original: BatchItem,
  deps: QueueDependencies,
  config: QueueAnalysisConfig,
): Promise<BatchItem> {
  if (!deps.isOwner(original.ownerId)) return original;

  const resuming = original.status === 'reading' && Boolean(original.jobId);
  let current = touch(original, {
    status: resuming ? 'reading' : 'sending',
    phase: resuming ? 'poll' : 'enqueue',
    error: undefined,
    resumeOnPro: false,
  });
  await deps.save(current);

  let image: { base64: string; mimeType: string } | null = null;
  if (!resuming) {
    try {
      image = await deps.readImage(current.ownerId, current.localFileName);
    } catch {
      const failed = failedStatus(
        current,
        {
          code: 'PHOTO_MISSING',
          message: 'The receipt photo is missing. Retake or remove it.',
          retryable: false,
        },
        { phase: undefined },
      );
      await deps.save(failed);
      return failed;
    }
  }

  let jobPersist: Promise<void> | null = null;
  const onJobId = (jobId: string) => {
    if (!deps.isOwner(current.ownerId)) return;
    current = touch(current, { jobId, status: 'reading', phase: 'poll' });
    jobPersist = deps.save(current);
    void jobPersist.catch(() => {});
  };

  try {
    const result = resuming && current.jobId
      ? await deps.resume(current.jobId, {
          onPollRetry: () => {},
        })
      : await deps.analyze(image?.base64 ?? '', image?.mimeType ?? 'image/jpeg', {
          requestId: current.requestId,
          autoCategorize: config.autoCategorize,
          categories: config.categories,
          onJobId,
        });

    if (jobPersist) await jobPersist;
    if (!deps.isOwner(current.ownerId)) return original;

    const ready = touch(current, {
      status: 'ready',
      phase: undefined,
      draft: result.draft,
      receiptData: result.raw,
      warnings: computeWarnings(result.draft),
      error: undefined,
      resumeOnPro: false,
    });
    await deps.save(ready);
    return ready;
  } catch (error) {
    if (jobPersist) {
      try {
        await jobPersist;
      } catch {}
    }
    if (!deps.isOwner(current.ownerId)) return original;
    const failed = mapFailure(current, error, deps);
    await deps.save(failed);
    return failed;
  }
}

export function prepareRetry(item: BatchItem): BatchItem {
  const code = item.error?.code;
  if (!code) return item;

  if (
    code === 'NOT_A_RECEIPT' ||
    code === 'PHOTO_MISSING' ||
    code === 'PREPARE_FAILED' ||
    code === 'UNAUTHORIZED'
  ) {
    throw new Error(`${code} is not retryable`);
  }

  const terminal = code === 'FAILED' || code === 'INTERNAL';
  const resumePoll =
    Boolean(item.jobId) &&
    (code === 'NETWORK' || code === 'TIMEOUT') &&
    item.phase === 'poll';

  return touch(item, {
    status: resumePoll ? 'reading' : 'queued',
    phase: resumePoll ? 'poll' : 'enqueue',
    requestId: terminal ? createId() : item.requestId,
    jobId: terminal || !resumePoll ? undefined : item.jobId,
    error: undefined,
    resumeOnPro: false,
    warnings: undefined,
  });
}

export async function runBatchQueue(
  items: BatchItem[],
  deps: QueueDependencies,
  config: QueueAnalysisConfig,
): Promise<void> {
  const pending = items.filter(
    (item) =>
      item.status === 'queued' ||
      item.status === 'sending' ||
      (item.status === 'reading' && Boolean(item.jobId)),
  );
  if (pending.length === 0) return;

  let stopped = false;
  const next = (): BatchItem | undefined => {
    if (stopped || deps.shouldStop?.()) return undefined;
    return pending.shift();
  };

  const worker = async () => {
    for (;;) {
      const item = next();
      if (!item) return;
      const result = await processBatchItem(item, deps, config);
      if (result.resumeOnPro || result.error?.code === 'UNAUTHORIZED') {
        stopped = true;
        return;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(2, pending.length) }, () => worker()),
  );
}

export function normalizeInterrupted(item: BatchItem): BatchItem {
  if (item.status !== 'sending' && !(item.status === 'reading' && !item.jobId)) {
    return item;
  }
  return touch(item, {
    status: 'queued' as BatchItemStatus,
    phase: 'enqueue',
    jobId: undefined,
    error: undefined,
  });
}
