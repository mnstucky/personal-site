'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  onSnapshot,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  getRealtimeFirestore,
  markRealtimeSnapshotLive,
} from '../../lib/firebaseClient';
import { subscribeTabSync, type TabSyncPayload } from '../../lib/tabSync';
import { useBackupPolling } from './useBackupPolling';

export type RealtimeDataSource = 'initial' | 'snapshot' | 'poll';

interface UseRealtimeCollectionOptions<T> {
  endpoint: string;
  label: string;
  pollIntervalMs: number;
  buildQuery: (db: Firestore) => Query;
  mapSnapshotDoc: (doc: QueryDocumentSnapshot) => T;
  onRemoteData: (items: T[], source: RealtimeDataSource) => void;
  onTabSync: (message: TabSyncPayload) => void;
  onInitialError?: (message: string) => void;
  onInitialSettled?: () => void;
}

/**
 * Shared 4-source collection sync primitive:
 * 1) initial HTTP GET, 2) Firestore onSnapshot, 3) BroadcastChannel tab sync,
 * and 4) BackupPoller HTTP fallback.
 *
 * Listener errors fall back to polling strictly for this hook rather than
 * flipping global realtime status and triggering wasted polls on healthy hooks.
 */
export function useRealtimeCollection<T>({
  endpoint,
  label,
  pollIntervalMs,
  buildQuery,
  mapSnapshotDoc,
  onRemoteData,
  onTabSync,
  onInitialError,
  onInitialSettled,
}: UseRealtimeCollectionOptions<T>): void {
  const [listenerErrored, setListenerErrored] = useState(false);

  const hasReceivedSnapshotRef = useRef(false);
  const isRealtimeLiveRef = useRef(false);

  const applyIfFresh = (items: T[], source: RealtimeDataSource) => {
    if (source === 'snapshot') {
      hasReceivedSnapshotRef.current = true;
      isRealtimeLiveRef.current = true;
      setListenerErrored(false);
      markRealtimeSnapshotLive();
    } else if (source === 'initial' && hasReceivedSnapshotRef.current) {
      return;
    } else if (source === 'poll' && isRealtimeLiveRef.current) {
      return;
    }
    onRemoteData(items, source);
  };

  const handleBuildQuery = useEffectEvent(buildQuery);
  const handleMapDoc = useEffectEvent(mapSnapshotDoc);
  const handleRemoteData = useEffectEvent(applyIfFresh);
  const handleTabSync = useEffectEvent(onTabSync);
  const handleInitialError = useEffectEvent((message: string) => {
    if (hasReceivedSnapshotRef.current) return;
    onInitialError?.(message);
  });
  const handleInitialSettled = useEffectEvent(() => {
    onInitialSettled?.();
  });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let unsubscribeSnapshot: (() => void) | null = null;
    hasReceivedSnapshotRef.current = false;
    isRealtimeLiveRef.current = false;

    (async () => {
      try {
        const res = await fetch(endpoint, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          handleInitialError(
            typeof data?.error === 'string'
              ? data.error
              : `Failed to load ${label}.`
          );
          return;
        }
        handleRemoteData(data as T[], 'initial');
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.error(`Failed to fetch ${label}:`, err);
        handleInitialError(`Failed to load ${label}.`);
      } finally {
        if (!cancelled) {
          handleInitialSettled();
        }
      }
    })();

    void getRealtimeFirestore().then((db) => {
      if (cancelled || !db) return;
      const collectionQuery = handleBuildQuery(db);
      unsubscribeSnapshot = onSnapshot(
        collectionQuery,
        (snapshot) => {
          if (cancelled) return;
          const items = snapshot.docs.map((doc) => handleMapDoc(doc));
          handleRemoteData(items, 'snapshot');
        },
        (err) => {
          if (cancelled) return;
          console.warn(`Realtime ${label} listener error:`, err);
          isRealtimeLiveRef.current = false;
          setListenerErrored(true);
        }
      );
    });

    const unsubscribeTabSync = subscribeTabSync((message) => {
      if (cancelled) return;
      handleTabSync(message);
    });

    return () => {
      cancelled = true;
      controller.abort();
      unsubscribeSnapshot?.();
      unsubscribeTabSync();
    };
  }, [endpoint, label]);

  useBackupPolling({
    intervalMs: pollIntervalMs,
    forceActive: listenerErrored,
    onPoll: async (signal) => {
      const res = await fetch(endpoint, {
        cache: 'no-store',
        signal,
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      if (!Array.isArray(data)) return false;
      applyIfFresh(data as T[], 'poll');
      return true;
    },
  });
}
