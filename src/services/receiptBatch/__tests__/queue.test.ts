import { ReceiptAnalysisError } from '../../receiptAnalysis';
import {
  normalizeInterrupted,
  prepareRetry,
  processBatchItem,
  runBatchQueue,
  type QueueDependencies,
} from '../queue';
import type { BatchItem } from '../types';

const item = (overrides: Partial<BatchItem> = {}): BatchItem => ({
  captureId: 'c1',
  ownerId: 'user-1',
  localFileName: 'c1.jpg',
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'queued',
  requestId: 'request-1',
  ...overrides,
});

const draft = {
  merchant: 'FairPrice',
  amount: 10,
  note: '',
  items: [{ name: 'Milk', price: 10 }],
};

function deps(overrides: Partial<QueueDependencies> = {}): QueueDependencies {
  return {
    analyze: jest.fn().mockResolvedValue({ draft, raw: { merchant: 'FairPrice' } }),
    resume: jest.fn().mockResolvedValue({ draft, raw: { merchant: 'FairPrice' } }),
    readImage: jest.fn().mockResolvedValue({ base64: 'AQID', mimeType: 'image/jpeg' }),
    save: jest.fn().mockResolvedValue(undefined),
    isOwner: () => true,
    onSubscriptionRequired: jest.fn(),
    ...overrides,
  };
}

it('persists sending, reading, and ready transitions', async () => {
  const save = jest.fn().mockResolvedValue(undefined);
  const analyze = jest.fn().mockImplementation(async (_base64, _mime, options) => {
    options.onJobId?.('job-1');
    return { draft, raw: {} };
  });

  const result = await processBatchItem(
    item(),
    deps({ analyze, save }),
    { autoCategorize: true, categories: [] },
  );

  expect(result.status).toBe('ready');
  expect(result.jobId).toBe('job-1');
  expect(save.mock.calls.map(([entry]) => entry.status)).toEqual([
    'sending',
    'reading',
    'ready',
  ]);
});

it('resumes a reading item by job id', async () => {
  const resume = jest.fn().mockResolvedValue({ draft, raw: {} });
  const analyze = jest.fn();

  const result = await processBatchItem(
    item({ status: 'reading', jobId: 'job-1', phase: 'poll' }),
    deps({ resume, analyze }),
    { autoCategorize: false, categories: [] },
  );

  expect(analyze).not.toHaveBeenCalled();
  expect(resume).toHaveBeenCalledWith('job-1', expect.any(Object));
  expect(result.status).toBe('ready');
});

it('keeps a retryable poll error on the same job', async () => {
  const failure = new ReceiptAnalysisError('NETWORK', 'offline', {
    jobId: 'job-1',
    phase: 'poll',
    retryable: true,
  });
  const resume = jest.fn().mockRejectedValue(failure);

  const result = await processBatchItem(
    item({ status: 'reading', jobId: 'job-1', phase: 'poll' }),
    deps({ resume }),
    { autoCategorize: false, categories: [] },
  );

  expect(result.status).toBe('failed');
  expect(result.error).toMatchObject({ code: 'NETWORK', retryable: true });
  expect(prepareRetry(result)).toMatchObject({
    status: 'reading',
    jobId: 'job-1',
    requestId: 'request-1',
    error: undefined,
  });
});

it('reuses the request id after an enqueue network error', async () => {
  const failure = new ReceiptAnalysisError('NETWORK', 'offline', {
    phase: 'enqueue',
    retryable: true,
  });
  const analyze = jest.fn().mockRejectedValue(failure);

  const result = await processBatchItem(item(), deps({ analyze }), {
    autoCategorize: false,
    categories: [],
  });

  expect(result.error).toMatchObject({ code: 'NETWORK', retryable: true });
  expect(prepareRetry(result).requestId).toBe('request-1');
});

it('starts a new request after a terminal backend failure', async () => {
  const failure = new ReceiptAnalysisError('FAILED', 'failed', {
    jobId: 'job-1',
    phase: 'poll',
    retryable: false,
  });
  const analyze = jest.fn().mockRejectedValue(failure);

  const result = await processBatchItem(item(), deps({ analyze }), {
    autoCategorize: false,
    categories: [],
  });

  expect(result.error).toMatchObject({ code: 'FAILED', retryable: true });
  const retry = prepareRetry(result);
  expect(retry.requestId).not.toBe('request-1');
  expect(retry.jobId).toBeUndefined();
  expect(retry.status).toBe('queued');
});

it('does not retry a rejected receipt', async () => {
  const failure = new ReceiptAnalysisError('NOT_A_RECEIPT', 'not a receipt', {
    phase: 'poll',
    retryable: false,
  });

  const result = await processBatchItem(
    item(),
    deps({ analyze: jest.fn().mockRejectedValue(failure) }),
    { autoCategorize: false, categories: [] },
  );

  expect(result.error).toMatchObject({ code: 'NOT_A_RECEIPT', retryable: false });
  expect(() => prepareRetry(result)).toThrow('not retryable');
});

it('stops on subscription required and sets resumeOnPro', async () => {
  const failure = new ReceiptAnalysisError(
    'SUBSCRIPTION_REQUIRED',
    'subscription required',
    { phase: 'enqueue', retryable: false },
  );
  const onSubscriptionRequired = jest.fn();

  const result = await processBatchItem(
    item(),
    deps({ analyze: jest.fn().mockRejectedValue(failure), onSubscriptionRequired }),
    { autoCategorize: false, categories: [] },
  );

  expect(onSubscriptionRequired).toHaveBeenCalled();
  expect(result).toMatchObject({ status: 'failed', resumeOnPro: true });
  expect(result.error).toMatchObject({ code: 'SUBSCRIPTION_REQUIRED', retryable: true });
});

it('runs at most two receipts at once', async () => {
  let active = 0;
  let maxActive = 0;
  const analyze = jest.fn().mockImplementation(async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    return { draft, raw: {} };
  });

  await runBatchQueue(
    [item({ captureId: 'c1' }), item({ captureId: 'c2' }), item({ captureId: 'c3' })],
    deps({ analyze }),
    { autoCategorize: false, categories: [] },
  );

  expect(analyze).toHaveBeenCalledTimes(3);
  expect(maxActive).toBe(2);
});

it('drops a late result after the owner changes', async () => {
  let owner = true;
  const save = jest.fn().mockResolvedValue(undefined);
  const analyze = jest.fn().mockImplementation(async () => {
    owner = false;
    return { draft, raw: {} };
  });

  const result = await processBatchItem(
    item(),
    deps({ analyze, save, isOwner: () => owner }),
    { autoCategorize: false, categories: [] },
  );

  expect(result.status).toBe('queued');
  expect(save.mock.calls.map(([entry]) => entry.status)).toEqual(['sending']);
});

it('re-queues an interrupted reading item with no job id', () => {
  expect(normalizeInterrupted(item({ status: 'reading' }))).toMatchObject({
    status: 'queued',
    phase: 'enqueue',
    jobId: undefined,
  });
});

it('allows a signed-out receipt to retry after sign-in', () => {
  const signedOut = item({
    status: 'failed',
    phase: 'poll',
    jobId: 'job-1',
    error: { code: 'UNAUTHORIZED', message: 'sign in', retryable: false },
  });

  expect(prepareRetry(signedOut)).toMatchObject({
    status: 'reading',
    phase: 'poll',
    jobId: 'job-1',
    error: undefined,
  });
});
