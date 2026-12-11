import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  cancelDeletion as cancelDeletionRequest,
  deleteAccountNow as deleteAccountNowRequest,
  getDeletionRequest,
  requestDeletion as requestDeletionRequest,
} from '../data/repositories/deletionRepo';
import { posthog } from '../lib/posthog';
import { purgeReceiptBatchUser } from '../services/receiptBatch/purge';
import { supabase } from '../lib/supabase';
import { DeletionRequest } from '../types/deletion';
import { useAuth } from './AuthContext';

interface DeletionContextValue {
  loading: boolean;
  request: DeletionRequest | null;
  requestDeletion: () => Promise<{ purgeAfter: string }>;
  cancelDeletion: () => Promise<void>;
  deleteAccountNow: () => Promise<void>;
}

const DeletionContext = createContext<DeletionContextValue | undefined>(undefined);

function isAuthError(status: unknown): boolean {
  return typeof status === 'number' && (status === 401 || status === 403 || status === 404);
}

export function DeletionProvider({ children }: { children: React.ReactNode }) {
  const { session, signOut } = useAuth();
  const [request, setRequest] = useState<DeletionRequest | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(session));
  const loadIdRef = useRef(0);
  const loadedForUserRef = useRef<string | null>(null);

  const signOutRef = useRef(signOut);
  useEffect(() => {
    signOutRef.current = signOut;
  });

  const load = useCallback(async () => {
    const loadId = ++loadIdRef.current;
    const userId = session?.user?.id ?? null;

    if (!session) {
      loadedForUserRef.current = null;
      setRequest(null);
      setLoading(false);
      return;
    }

    // Foreground refreshes must not unmount the app behind a splash screen.
    if (loadedForUserRef.current !== userId) setLoading(true);

    try {
      const { data, error } = await supabase.auth.getUser();
      if (error) {
        if (isAuthError(error.status)) {
          if (loadId === loadIdRef.current) {
            setRequest(null);
            setLoading(false);
          }
          await signOutRef.current();
          return;
        }
        throw error;
      }

      if (!data.user) {
        throw new Error('no authenticated user');
      }

      const next = await getDeletionRequest();
      if (loadId !== loadIdRef.current) return;
      loadedForUserRef.current = userId;
      setRequest(next?.status === 'pending' ? next : null);
      setLoading(false);
    } catch (e) {
      if (loadId !== loadIdRef.current) return;
      console.warn('Failed to load deletion request', e);
      loadedForUserRef.current = userId;
      setRequest(null);
      setLoading(false);
    }
  }, [session]);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void loadRef.current();
    });
    return () => subscription.remove();
  }, []);

  const requestDeletion = useCallback(async () => {
    const userId = session?.user?.id;
    if (!userId) throw new Error('not authenticated');
    const { purgeAfter } = await requestDeletionRequest();
    setRequest({
      userId,
      requestedAt: new Date().toISOString(),
      purgeAfter,
      requestedVia: 'app',
      status: 'pending',
    });
    posthog?.capture('account_deletion_requested');
    return { purgeAfter };
  }, [session]);

  const cancelDeletion = useCallback(async () => {
    await cancelDeletionRequest();
    posthog?.capture('account_deletion_cancelled');
    setRequest(null);
  }, []);

  const deleteAccountNow = useCallback(async () => {
    const userId = session?.user?.id;
    await deleteAccountNowRequest();
    if (userId) await purgeReceiptBatchUser(userId).catch(() => {});
    posthog?.capture('account_deleted');
    await signOutRef.current();
  }, [session?.user?.id]);

  const value = useMemo<DeletionContextValue>(
    () => ({ loading, request, requestDeletion, cancelDeletion, deleteAccountNow }),
    [loading, request, requestDeletion, cancelDeletion, deleteAccountNow],
  );

  return <DeletionContext.Provider value={value}>{children}</DeletionContext.Provider>;
}

export function useDeletion(): DeletionContextValue {
  const ctx = useContext(DeletionContext);
  if (!ctx) throw new Error('useDeletion must be used within DeletionProvider');
  return ctx;
}
