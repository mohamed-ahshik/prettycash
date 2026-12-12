import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useAuth } from './AuthContext';
import { useCategories } from './CategoriesContext';
import { useMonth } from './MonthContext';
import { useSubscription } from './SubscriptionContext';
import { useTransactions } from './TransactionsContext';
import { notify } from '../lib/confirm';
import { getProfile } from '../data/repositories/profileRepo';
import { deleteReceipt, uploadReceipt } from '../data/repositories/storageRepo';
import { posthog } from '../lib/posthog';
import { analyzeReceipt, resumeReceiptAnalysis } from '../services/receiptAnalysis';
import { buildCategoryPayload } from '../utils/categorySelection';
import { monthYearFromDate } from '../utils/aggregate';
import { createId } from '../utils/ids';
import {
  computeWarnings,
  draftToTransactionInput,
  isItemValid,
  scanDateTimeFromEpoch,
} from '../services/receiptBatch/draft';
import {
  deleteFile,
  moveToFinal,
  readImageBase64,
  reconcile,
} from '../services/receiptBatch/images';
import {
  discardSessionCaptures,
  pickCameraImageFor,
} from '../services/receiptBatch/picker';
import {
  activateReceiptBatchUser,
  isReceiptBatchUserPurging,
  purgeReceiptBatchUser,
} from '../services/receiptBatch/purge';
import {
  normalizeInterrupted,
  prepareRetry,
  runBatchQueue,
  type QueueAnalysisConfig,
} from '../services/receiptBatch/queue';
import { OwnerMismatchError, receiptBatchStore } from '../services/receiptBatch/store';
import type { BatchItem, SessionCapture } from '../services/receiptBatch/types';
import { webPhotoStore } from '../services/receiptBatch/webPhotoStore';
import type { ReceiptDraft, Transaction } from '../types';

export interface ReceiptBatchValue {
  available: boolean;
  items: BatchItem[];
  activeCount: number;
  readyCount: number;
  reviewVisible: boolean;
  reviewTarget: string | null;
  openReview: (captureId?: string) => void;
  closeReview: () => void;
  submitCaptures: (captures: SessionCapture[]) => Promise<void>;
  retry: (captureId: string) => Promise<void>;
  retake: (captureId: string) => Promise<void>;
  updateDraft: (
    captureId: string,
    input: Omit<Transaction, 'id'>,
    useReceiptTime?: boolean,
  ) => Promise<void>;
  remove: (captureId: string) => Promise<void>;
  confirm: (captureId: string) => Promise<void>;
  confirmAll: () => Promise<void>;
  discardAll: () => Promise<void>;
}

const ReceiptBatchContext = createContext<ReceiptBatchValue | undefined>(undefined);

// Survives provider remounts in one JS runtime. A true app restart resets it,
// which is what makes the unsent-session purge a cold-start behavior.
const initializedUsers = new Set<string>();

const noop = async () => {};

const EMPTY_BATCH_VALUE: ReceiptBatchValue = {
  available: false,
  items: [],
  activeCount: 0,
  readyCount: 0,
  reviewVisible: false,
  reviewTarget: null,
  openReview: () => {},
  closeReview: () => {},
  submitCaptures: noop,
  retry: noop,
  retake: noop,
  updateDraft: noop,
  remove: noop,
  confirm: noop,
  confirmAll: noop,
  discardAll: noop,
};

function isProcessable(item: BatchItem): boolean {
  return (
    item.status === 'queued' ||
    item.status === 'sending' ||
    (item.status === 'reading' && Boolean(item.jobId))
  );
}

export function ReceiptBatchProvider({ children }: { children: React.ReactNode }) {
  const [available, setAvailable] = useState(Platform.OS !== 'web');

  useEffect(() => {
    if (Platform.OS !== 'web') {
      setAvailable(true);
      return;
    }
    let cancelled = false;
    void webPhotoStore
      .isAvailable()
      .then((value) => {
        if (!cancelled) setAvailable(value);
      })
      .catch(() => {
        if (!cancelled) setAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!available) {
    return (
      <ReceiptBatchContext.Provider value={EMPTY_BATCH_VALUE}>
        {children}
      </ReceiptBatchContext.Provider>
    );
  }
  return <ReceiptBatchProviderNative>{children}</ReceiptBatchProviderNative>;
}

function ReceiptBatchProviderNative({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user?.id ?? null;
  const { isPro, openPaywall } = useSubscription();
  const { expenseCategories } = useCategories();
  const { confirmReceipt } = useTransactions();
  const { setMonth } = useMonth();

  const [items, setItems] = useState<BatchItem[]>([]);
  const [reviewVisible, setReviewVisible] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<string | null>(null);

  const itemsRef = useRef<BatchItem[]>([]);
  const ownerRef = useRef<string | null>(null);
  const generationRef = useRef(0);
  const runningRef = useRef(false);
  const runIdRef = useRef(0);
  const pausedRef = useRef(false);
  const mountedRef = useRef(true);
  const paywallShownRef = useRef(false);
  const confirmingRef = useRef<Set<string>>(new Set());
  const submittingRef = useRef(false);
  const categoriesRef = useRef(expenseCategories);
  const confirmReceiptRef = useRef(confirmReceipt);
  const openPaywallRef = useRef(openPaywall);
  const setMonthRef = useRef(setMonth);

  categoriesRef.current = expenseCategories;
  confirmReceiptRef.current = confirmReceipt;
  openPaywallRef.current = openPaywall;
  setMonthRef.current = setMonth;

  const setItemsAndRef = useCallback((next: BatchItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const updateItem = useCallback((item: BatchItem) => {
    const current = itemsRef.current;
    const exists = current.some((entry) => entry.captureId === item.captureId);
    setItemsAndRef(
      exists
        ? current.map((entry) => (entry.captureId === item.captureId ? item : entry))
        : [...current, item],
    );
  }, [setItemsAndRef]);

  const removeItem = useCallback((captureId: string) => {
    setItemsAndRef(itemsRef.current.filter((entry) => entry.captureId !== captureId));
  }, [setItemsAndRef]);

  const isOwner = useCallback((ownerId: string, generation: number) => {
    return (
      !isReceiptBatchUserPurging(ownerId) &&
      ownerRef.current === ownerId &&
      generationRef.current === generation
    );
  }, []);

  const saveForOwner = useCallback(
    async (item: BatchItem, generation: number) => {
      if (!isOwner(item.ownerId, generation)) {
        throw new OwnerMismatchError(item.ownerId, ownerRef.current ?? 'signed-out');
      }
      if (!itemsRef.current.some((entry) => entry.captureId === item.captureId)) return;
      await receiptBatchStore.saveItem(item.ownerId, item);
      if (!isOwner(item.ownerId, generation)) return;
      updateItem(item);
    },
    [isOwner, updateItem],
  );

  const buildAnalysisConfig = useCallback(async (): Promise<QueueAnalysisConfig> => {
    let autoCategorize = true;
    try {
      const profile = await getProfile();
      autoCategorize = profile?.autoCategorize ?? true;
    } catch {
      autoCategorize = true;
    }
    const categories = buildCategoryPayload(categoriesRef.current);
    return {
      autoCategorize: autoCategorize && categories.length > 0,
      categories: autoCategorize ? categories : [],
    };
  }, []);

  const kickQueue = useCallback(async () => {
    const ownerId = ownerRef.current;
    if (!ownerId || runningRef.current || pausedRef.current) return;
    const generation = generationRef.current;
    const queued = itemsRef.current.filter(isProcessable);
    if (queued.length === 0) return;

    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    runningRef.current = true;
    try {
      const config = await buildAnalysisConfig();
      if (!isOwner(ownerId, generation)) return;

      await runBatchQueue(
        queued,
        {
          analyze: analyzeReceipt,
          resume: resumeReceiptAnalysis,
          readImage: readImageBase64,
          save: (item) => saveForOwner(item, generation),
          isOwner: (itemOwner) => isOwner(itemOwner, generation),
          onSubscriptionRequired: () => {
            if (paywallShownRef.current) return;
            paywallShownRef.current = true;
            posthog?.capture('batch_paywall', { stopped: true });
            openPaywallRef.current();
          },
          onUnauthorized: () => {
            notify('Session expired', 'Please sign in again to finish your receipts.');
          },
          shouldStop: () => !isOwner(ownerId, generation) || pausedRef.current,
        },
        config,
      );
    } catch {
      // A failed save means the owner changed or storage failed; the next
      // foreground or auth pass retries from the persisted queue.
    } finally {
      if (runIdRef.current === runId) runningRef.current = false;
    }

    if (
      runIdRef.current === runId &&
      isOwner(ownerId, generation) &&
      !pausedRef.current
    ) {
      if (itemsRef.current.some(isProcessable)) void kickQueue();
    }
  }, [buildAnalysisConfig, isOwner, saveForOwner]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      runIdRef.current += 1;
      runningRef.current = false;
    };
  }, []);

  useEffect(() => {
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const previous = ownerRef.current;
    ownerRef.current = userId;
    runIdRef.current += 1;
    runningRef.current = false;
    pausedRef.current = false;
    paywallShownRef.current = false;
    setReviewVisible(false);
    setReviewTarget(null);
    setItemsAndRef([]);

    if (!userId) {
      if (previous) void purgeReceiptBatchUser(previous);
      return;
    }

    const coldStart = !initializedUsers.has(userId);
    activateReceiptBatchUser(userId);
    let cancelled = false;
    void (async () => {
      if (previous && previous !== userId) {
        await purgeReceiptBatchUser(previous);
      }
      const loaded = await receiptBatchStore.load(userId);
      if (cancelled || generationRef.current !== generation) return;

      const normalized = loaded.map(normalizeInterrupted);
      const reconciled = await reconcile(userId, normalized);
      if (cancelled || generationRef.current !== generation) return;

      if (coldStart) {
        // A true app restart discards captures that were never submitted.
        await discardSessionCaptures(userId).catch(() => {});
        initializedUsers.add(userId);
      }

      for (const item of reconciled) {
        await receiptBatchStore.saveItem(userId, item);
      }
      if (cancelled || generationRef.current !== generation) return;
      setItemsAndRef(reconciled);
      if (reconciled.some(isProcessable)) void kickQueue();
    })().catch((error) => {
      if (error instanceof OwnerMismatchError) return;
      console.warn('[ReceiptBatch] failed to load drafts', error);
    });

    return () => {
      cancelled = true;
    };
  }, [userId, kickQueue, setItemsAndRef]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      pausedRef.current = state !== 'active';
      if (state === 'active') void kickQueue();
    });
    return () => subscription.remove();
  }, [kickQueue]);

  useEffect(() => {
    if (!isPro) return;
    paywallShownRef.current = false;
    const generation = generationRef.current;
    const ownerId = ownerRef.current;
    const stopped = itemsRef.current.filter((item) => item.resumeOnPro);
    if (!ownerId || stopped.length === 0) return;

    void (async () => {
      for (const item of stopped) {
        try {
          await saveForOwner(prepareRetry(item), generation);
        } catch {
          return;
        }
      }
      void kickQueue();
    })();
  }, [isPro, kickQueue, saveForOwner]);

  const submitCaptures = useCallback(
    async (captures: SessionCapture[]) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      try {
        const ownerId = ownerRef.current;
        if (!ownerId) throw new Error('not authenticated');
        const generation = generationRef.current;
        const now = Date.now();
        const created: BatchItem[] = [];
        const known = new Set(itemsRef.current.map((item) => item.captureId));
        const fresh = captures
          .filter((capture) => !known.has(capture.captureId))
          .slice(0, 10);

        for (const capture of fresh) {
          if (!isOwner(ownerId, generation)) return;
          const capturedAt = Number.isFinite(capture.createdAt) ? capture.createdAt : now;
          const scan = scanDateTimeFromEpoch(capturedAt);
          try {
            const prepared = await moveToFinal(ownerId, capture.captureId);
            if (!isOwner(ownerId, generation)) return;
            created.push({
              captureId: capture.captureId,
              ownerId,
              localFileName: prepared.fileName,
              mimeType: 'image/jpeg',
              createdAt: capturedAt,
              updatedAt: now,
              scanDate: scan.date,
              scanTime: scan.time,
              status: 'queued',
              requestId: createId(),
            });
          } catch {
            created.push({
              captureId: capture.captureId,
              ownerId,
              localFileName: capture.fileName,
              mimeType: 'image/jpeg',
              createdAt: capturedAt,
              updatedAt: now,
              scanDate: scan.date,
              scanTime: scan.time,
              status: 'failed',
              requestId: createId(),
              error: {
                code: 'PREPARE_FAILED',
                message: 'This photo could not be prepared. Retake or remove it.',
                retryable: false,
              },
            });
          }
        }

        if (!isOwner(ownerId, generation)) return;
        for (const item of created) {
          await receiptBatchStore.saveItem(ownerId, item);
        }
        await discardSessionCaptures(ownerId).catch(() => {});
        if (!isOwner(ownerId, generation)) return;

        setItemsAndRef([...itemsRef.current, ...created]);
        posthog?.capture('batch_started', { source: 'capture', count: created.length });
        void kickQueue();
      } finally {
        submittingRef.current = false;
      }
    },
    [isOwner, kickQueue, setItemsAndRef],
  );

  const retry = useCallback(
    async (captureId: string) => {
      const ownerId = ownerRef.current;
      const generation = generationRef.current;
      if (!ownerId) return;
      const item = itemsRef.current.find((entry) => entry.captureId === captureId);
      if (!item) return;
      if (!isOwner(ownerId, generation)) return;
      if (item.error?.code === 'SUBSCRIPTION_REQUIRED') {
        paywallShownRef.current = false;
        openPaywallRef.current();
        return;
      }
      const next = prepareRetry(item);
      await receiptBatchStore.saveItem(ownerId, next);
      if (!isOwner(ownerId, generation)) return;
      updateItem(next);
      posthog?.capture('batch_retried', { count: 1, code: item.error?.code ?? 'UNKNOWN' });
      void kickQueue();
    },
    [isOwner, kickQueue, updateItem],
  );

  const retake = useCallback(
    async (captureId: string) => {
      const ownerId = ownerRef.current;
      const generation = generationRef.current;
      if (!ownerId) return;
      const item = itemsRef.current.find((entry) => entry.captureId === captureId);
      if (!item) return;
      const capture = await pickCameraImageFor(ownerId, captureId);
      if (!capture) return;
      if (!isOwner(ownerId, generation)) return;
      const prepared = await moveToFinal(ownerId, captureId);
      if (!isOwner(ownerId, generation)) return;
      if (item.receiptPath) await deleteReceipt(item.receiptPath).catch(() => {});
      const capturedAt = Number.isFinite(capture.createdAt) ? capture.createdAt : Date.now();
      const scan = scanDateTimeFromEpoch(capturedAt);
      const next: BatchItem = {
        ...item,
        localFileName: prepared.fileName,
        mimeType: 'image/jpeg',
        createdAt: capturedAt,
        scanDate: scan.date,
        scanTime: scan.time,
        useReceiptTime: undefined,
        transactionDate: undefined,
        transactionTime: undefined,
        status: 'queued',
        requestId: createId(),
        jobId: undefined,
        phase: 'enqueue',
        draft: undefined,
        receiptData: undefined,
        receiptPath: undefined,
        warnings: undefined,
        error: undefined,
        resumeOnPro: false,
        updatedAt: Date.now(),
      };
      await receiptBatchStore.saveItem(ownerId, next);
      if (!isOwner(ownerId, generation)) return;
      updateItem(next);
      void kickQueue();
    },
    [isOwner, kickQueue, updateItem],
  );

  const updateDraft = useCallback(
    async (
      captureId: string,
      input: Omit<Transaction, 'id'>,
      useReceiptTime = false,
    ) => {
      const ownerId = ownerRef.current;
      const generation = generationRef.current;
      if (!ownerId) return;
      const item = itemsRef.current.find((entry) => entry.captureId === captureId);
      if (!item) return;
      if (!isOwner(ownerId, generation)) return;
      const draft: ReceiptDraft = {
        ...(item.draft ?? {}),
        merchant: input.name,
        amount: input.amount,
        note: input.note ?? '',
        items: (input.items ?? []).map((line) => ({
          name: line.name,
          quantity: line.quantity,
          price: line.price,
        })),
        categoryId: input.categoryId || undefined,
      };
      const missingPhoto =
        item.error?.code === 'PHOTO_MISSING' || item.error?.code === 'PREPARE_FAILED';
      const next: BatchItem = {
        ...item,
        status: missingPhoto ? 'failed' : 'ready',
        draft,
        useReceiptTime,
        transactionDate: input.date,
        transactionTime: input.time,
        warnings: computeWarnings(draft),
        error: missingPhoto ? item.error : undefined,
        jobId: undefined,
        phase: undefined,
        resumeOnPro: false,
        updatedAt: Date.now(),
      };
      await receiptBatchStore.saveItem(ownerId, next);
      if (!isOwner(ownerId, generation)) return;
      updateItem(next);
    },
    [isOwner, updateItem],
  );

  const remove = useCallback(
    async (captureId: string) => {
      const ownerId = ownerRef.current;
      if (!ownerId) return;
      const item = itemsRef.current.find((entry) => entry.captureId === captureId);
      if (!item) return;
      if (confirmingRef.current.has(captureId)) {
        throw new Error('This receipt is still being confirmed.');
      }
      removeItem(captureId);
      await deleteFile(ownerId, item.localFileName);
      if (item.receiptPath) await deleteReceipt(item.receiptPath).catch(() => {});
      await receiptBatchStore.removeItem(ownerId, captureId);
    },
    [removeItem],
  );

  const confirmOne = useCallback(
    async (captureId: string): Promise<{ captureId: string; date: string }> => {
      const ownerId = ownerRef.current;
      const generation = generationRef.current;
      if (!ownerId) throw new Error('not authenticated');
      const existing = itemsRef.current.find((entry) => entry.captureId === captureId);
      if (!existing || !isItemValid(existing)) throw new Error('This receipt needs details first.');
      if (confirmingRef.current.has(captureId)) {
        throw new Error('This receipt is already confirming.');
      }

      confirmingRef.current.add(captureId);
      try {
        let current = existing;
        if (!current.receiptPath) {
          const image = await readImageBase64(ownerId, current.localFileName);
          if (!isOwner(ownerId, generation)) throw new OwnerMismatchError(ownerId, 'changed');
          const path = await uploadReceipt(
            image.base64,
            current.mimeType,
            current.captureId,
            ownerId,
          );
          if (!isOwner(ownerId, generation)) throw new OwnerMismatchError(ownerId, 'changed');
          current = { ...current, receiptPath: path, updatedAt: Date.now() };
          await saveForOwner(current, generation);
        }

        const input = draftToTransactionInput(
          current,
          categoriesRef.current,
          current.receiptPath,
        );
        if (!input) throw new Error('This receipt needs details first.');
        if (!isOwner(ownerId, generation)) throw new OwnerMismatchError(ownerId, 'changed');
        if (!itemsRef.current.some((entry) => entry.captureId === captureId)) {
          throw new Error('This receipt was removed.');
        }

        await confirmReceiptRef.current(input);
        if (isOwner(ownerId, generation)) {
          await deleteFile(ownerId, current.localFileName);
          await receiptBatchStore.removeItem(ownerId, current.captureId);
          removeItem(current.captureId);
        }
        posthog?.capture('batch_confirmed', { count: 1, mode: 'single' });
        return { captureId: current.captureId, date: input.date };
      } finally {
        confirmingRef.current.delete(captureId);
      }
    },
    [isOwner, removeItem, saveForOwner],
  );

  const confirm = useCallback(
    async (captureId: string) => {
      const ownerId = ownerRef.current;
      const generation = generationRef.current;
      const existing = itemsRef.current.find((entry) => entry.captureId === captureId);
      if (!existing || !ownerId) return;
      const result = await confirmOne(captureId);
      if (result.date && isOwner(ownerId, generation)) {
        const { year, month } = monthYearFromDate(result.date);
        setMonthRef.current(month, year);
      }
    },
    [confirmOne, isOwner],
  );

  const confirmAll = useCallback(async () => {
    const ownerId = ownerRef.current;
    const generation = generationRef.current;
    if (!ownerId) return;
    const candidates = itemsRef.current.filter(isItemValid);
    let successes = 0;
    let latestDate = '';

    for (const item of candidates) {
      try {
        const result = await confirmOne(item.captureId);
        successes += 1;
        if (result.date && (!latestDate || result.date > latestDate)) {
          latestDate = result.date;
        }
      } catch {
        // One failed confirm never stops the rest.
      }
    }

    if (successes > 0 && latestDate && isOwner(ownerId, generation)) {
      const { year, month } = monthYearFromDate(latestDate);
      setMonthRef.current(month, year);
    }
    if (successes > 0) {
      posthog?.capture('batch_confirmed', { count: successes, mode: 'all' });
    }
  }, [confirmOne, isOwner]);

  const discardAll = useCallback(async () => {
    const ownerId = ownerRef.current;
    if (!ownerId) return;
    if (confirmingRef.current.size > 0) {
      notify('Still confirming', 'Wait for the current receipt to finish, then discard.');
      return;
    }
    const count = itemsRef.current.length;
    generationRef.current += 1;
    runIdRef.current += 1;
    runningRef.current = false;
    await purgeReceiptBatchUser(ownerId);
    setItemsAndRef([]);
    setReviewVisible(false);
    setReviewTarget(null);
    paywallShownRef.current = false;
    posthog?.capture('batch_discarded', { count });
  }, [setItemsAndRef]);

  const activeCount = items.length;
  const readyCount = useMemo(() => items.filter(isItemValid).length, [items]);

  const value = useMemo<ReceiptBatchValue>(
    () => ({
      available: true,
      items,
      activeCount,
      readyCount,
      reviewVisible,
      reviewTarget,
      openReview: (captureId?: string) => {
        setReviewTarget(captureId ?? null);
        setReviewVisible(true);
      },
      closeReview: () => {
        setReviewVisible(false);
        setReviewTarget(null);
      },
      submitCaptures,
      retry,
      retake,
      updateDraft,
      remove,
      confirm,
      confirmAll,
      discardAll,
    }),
    [
      activeCount,
      confirm,
      confirmAll,
      discardAll,
      items,
      readyCount,
      remove,
      retake,
      retry,
      reviewVisible,
      reviewTarget,
      submitCaptures,
      updateDraft,
    ],
  );

  return (
    <ReceiptBatchContext.Provider value={value}>
      {children}
    </ReceiptBatchContext.Provider>
  );
}

export function useReceiptBatch() {
  const context = useContext(ReceiptBatchContext);
  if (!context) {
    throw new Error('useReceiptBatch must be used within ReceiptBatchProvider');
  }
  return context;
}
