'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { EntitySyncQueue } from '../../lib/entitySyncQueue';
import {
  getRealtimeFirestore,
  markRealtimeSnapshotFallback,
  markRealtimeSnapshotLive,
} from '../../lib/firebaseClient';
import { mergeEntitySnapshot, upsertById } from '../../lib/realtimeMerge';
import { broadcastTabSync, subscribeTabSync } from '../../lib/tabSync';
import { CHARACTERS_POLL_INTERVAL_MS, useBackupPolling } from './useBackupPolling';

interface UseSyncedEntityListOptions<T extends { id: string }> {
  endpoint: string;
  collectionName: string;
  singularLabel: string;
  pluralLabel: string;
  onError: (message: string | null) => void;
  pollIntervalMs?: number;
  clearErrorOnLoad?: boolean;
  confirmDeleteMessage?: string;
  mapDocument?: (id: string, data: Record<string, unknown>) => T;
  sortFn?: (a: T, b: T) => number;
  onLoaded?: (items: T[]) => void;
  onSynced?: (items: T[]) => void;
  onCreated?: (item: T) => void;
  onDeleted?: (id: string) => void;
}

function defaultMapDocument<T extends { id: string }>(
  id: string,
  data: Record<string, unknown>
): T {
  return { ...(data as Omit<T, 'id'>), id } as T;
}

export function useSyncedEntityList<T extends { id: string }>({
  endpoint,
  collectionName,
  singularLabel,
  pluralLabel,
  onError,
  pollIntervalMs = CHARACTERS_POLL_INTERVAL_MS,
  clearErrorOnLoad = false,
  confirmDeleteMessage,
  mapDocument,
  sortFn,
  onLoaded,
  onSynced,
  onCreated,
  onDeleted,
}: UseSyncedEntityListOptions<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [listenerErrored, setListenerErrored] = useState(false);

  const isMountedRef = useRef(true);
  const itemsRef = useRef<T[]>([]);
  const hasReceivedSnapshotRef = useRef(false);
  const isRealtimeLiveRef = useRef(false);
  const deletingIdsRef = useRef<Set<string>>(new Set());
  const onErrorRef = useRef(onError);
  const sortFnRef = useRef(sortFn);
  const syncQueueRef = useRef<EntitySyncQueue<T> | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    sortFnRef.current = sortFn;
  }, [sortFn]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const getSyncQueue = () => {
    if (!syncQueueRef.current) {
      syncQueueRef.current = new EntitySyncQueue<T>({
        persist: async (item, signal) => {
          const res = await fetch(`${endpoint}/${item.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item),
            signal,
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(
              typeof data?.error === 'string'
                ? data.error
                : `Failed to update ${singularLabel}.`
            );
          }
          return data as T;
        },
        onConfirmed: (saved) => {
          if (!isMountedRef.current) return;
          onErrorRef.current(null);
          setItems((prev) => upsertById(prev, saved, sortFnRef.current));
          broadcastTabSync({
            type: 'entity:upsert',
            collection: collectionName,
            item: saved,
          });
        },
        onError: (id, err, lastConfirmed) => {
          console.error(`Failed to update ${singularLabel}:`, err);
          if (!isMountedRef.current) return;
          onErrorRef.current(err.message || `Failed to update ${singularLabel}.`);
          if (lastConfirmed) {
            setItems((prev) =>
              prev.map((item) => (item.id === id ? lastConfirmed : item))
            );
          }
        },
      });
    }
    return syncQueueRef.current;
  };

  const mapDoc = useEffectEvent((id: string, data: Record<string, unknown>): T => {
    return mapDocument ? mapDocument(id, data) : defaultMapDocument<T>(id, data);
  });

  const applySort = (list: T[]): T[] => {
    if (!sortFn) return list;
    return [...list].sort(sortFn);
  };

  const reconcileRemoteData = (
    data: T[],
    source: 'initial' | 'snapshot' | 'poll'
  ) => {
    const isFirstSnapshot = source === 'snapshot' && !hasReceivedSnapshotRef.current;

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

    if (clearErrorOnLoad && (source === 'initial' || isFirstSnapshot)) {
      onError(null);
    }

    const queue = getSyncQueue();
    const snapshotIds = new Set<string>();
    for (const item of data) {
      snapshotIds.add(item.id);
      if (!queue.hasPending(item.id) && !deletingIdsRef.current.has(item.id)) {
        queue.seed(item);
      }
    }

    setItems((prev) => {
      if (source === 'snapshot' || source === 'poll') {
        for (const existing of prev) {
          if (!snapshotIds.has(existing.id) && !queue.hasPending(existing.id)) {
            queue.cancel(existing.id);
          }
        }
      }
      return mergeEntitySnapshot(prev, data, {
        isPending: (id) => queue.hasPending(id),
        isDeleting: (id) => deletingIdsRef.current.has(id),
        sort: sortFn,
      });
    });

    setIsLoading(false);

    if (source === 'snapshot' || source === 'poll') {
      if (onSynced) {
        onSynced(applySort(data));
      } else if (isFirstSnapshot) {
        onLoaded?.(applySort(data));
      }
    } else {
      onLoaded?.(applySort(data));
    }
  };

  const handleEffectRemoteData = useEffectEvent(reconcileRemoteData);

  const handleTabSyncEntity = useEffectEvent(
    (message: { type: 'entity:upsert'; item: { id: string } } | { type: 'entity:delete'; id: string }) => {
      const queue = getSyncQueue();
      if (message.type === 'entity:upsert') {
        const incoming = message.item as T;
        if (queue.hasPending(incoming.id) || deletingIdsRef.current.has(incoming.id)) {
          return;
        }
        queue.seed(incoming);
        const next = upsertById(itemsRef.current, incoming, sortFnRef.current);
        itemsRef.current = next;
        setItems(next);
        onSynced?.(next);
      } else {
        queue.cancel(message.id);
        const next = itemsRef.current.filter((item) => item.id !== message.id);
        itemsRef.current = next;
        setItems(next);
        onDeleted?.(message.id);
      }
    }
  );

  const onFetchError = useEffectEvent((message: string) => {
    if (hasReceivedSnapshotRef.current) return;
    onError(message);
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
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          onFetchError(
            typeof data?.error === 'string'
              ? data.error
              : `Failed to load ${pluralLabel}.`
          );
          return;
        }
        handleEffectRemoteData(data as T[], 'initial');
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.error(`Failed to fetch ${pluralLabel}:`, err);
        onFetchError(`Failed to load ${pluralLabel}.`);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    void getRealtimeFirestore().then((db) => {
      if (cancelled || !db) return;
      unsubscribeSnapshot = onSnapshot(
        collection(db, collectionName),
        (snapshot) => {
          if (cancelled) return;
          const items = snapshot.docs.map((doc) =>
            mapDoc(doc.id, doc.data() as Record<string, unknown>)
          );
          handleEffectRemoteData(items, 'snapshot');
        },
        (err) => {
          if (cancelled) return;
          console.warn(`Realtime ${pluralLabel} listener error:`, err);
          isRealtimeLiveRef.current = false;
          setListenerErrored(true);
          markRealtimeSnapshotFallback();
        }
      );
    });

    const unsubscribeTabSync = subscribeTabSync((message) => {
      if (cancelled) return;
      if (
        (message.type === 'entity:upsert' || message.type === 'entity:delete') &&
        message.collection === collectionName
      ) {
        handleTabSyncEntity(message);
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
      unsubscribeSnapshot?.();
      unsubscribeTabSync();
    };
  }, [endpoint, collectionName, pluralLabel]);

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
      reconcileRemoteData(data as T[], 'poll');
      return true;
    },
  });

  const createItem = async (item: T): Promise<T | null> => {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        onError(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to create ${singularLabel}.`
        );
        return null;
      }
      onError(null);
      const created = data as T;
      getSyncQueue().seed(created);
      setItems((prev) => upsertById(prev, created, sortFnRef.current));
      onCreated?.(created);
      broadcastTabSync({
        type: 'entity:upsert',
        collection: collectionName,
        item: created,
      });
      return created;
    } catch (err) {
      console.error(`Failed to create ${singularLabel}:`, err);
      onError(`Failed to create ${singularLabel}.`);
      return null;
    }
  };

  const updateItem = (updated: T) => {
    // Optimistically update local state so rapid edits feel instantaneous.
    // Persistence is serialized & coalesced per entity ID so stale DB responses
    // never overwrite newer local edits or race out-of-order in Firestore.
    setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    return getSyncQueue().enqueue(updated);
  };

  const deleteItem = async (id: string): Promise<boolean> => {
    if (confirmDeleteMessage && !confirm(confirmDeleteMessage)) return false;
    deletingIdsRef.current.add(id);
    getSyncQueue().cancel(id);
    try {
      const res = await fetch(`${endpoint}/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        onError(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to delete ${singularLabel}.`
        );
        return false;
      }
      onError(null);
      setItems((prev) => prev.filter((item) => item.id !== id));
      onDeleted?.(id);
      broadcastTabSync({
        type: 'entity:delete',
        collection: collectionName,
        id,
      });
      return true;
    } catch (err) {
      console.error(`Failed to delete ${singularLabel}:`, err);
      onError(`Failed to delete ${singularLabel}.`);
      return false;
    } finally {
      deletingIdsRef.current.delete(id);
    }
  };

  return {
    items,
    isLoading,
    createItem,
    updateItem,
    deleteItem,
  };
}
