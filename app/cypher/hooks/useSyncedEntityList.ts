'use client';

import { useEffect, useRef, useState } from 'react';
import { collection } from 'firebase/firestore';
import { EntitySyncQueue } from '../../lib/entitySyncQueue';
import { mergeEntitySnapshot, upsertById } from '../../lib/realtimeMerge';
import { broadcastTabSync, type TabSyncPayload } from '../../lib/tabSync';
import { CHARACTERS_POLL_INTERVAL_MS } from './useBackupPolling';
import {
  useRealtimeCollection,
  type RealtimeDataSource,
} from './useRealtimeCollection';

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

  const isMountedRef = useRef(true);
  const itemsRef = useRef<T[]>([]);
  const hasSeenSnapshotRef = useRef(false);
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

  const applySort = (list: T[]): T[] => {
    if (!sortFn) return list;
    return [...list].sort(sortFn);
  };

  const handleRemoteData = (data: T[], source: RealtimeDataSource) => {
    const isFirstSnapshot = source === 'snapshot' && !hasSeenSnapshotRef.current;
    if (source === 'snapshot') {
      hasSeenSnapshotRef.current = true;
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

    if (source === 'snapshot' || source === 'poll') {
      for (const existing of itemsRef.current) {
        if (!snapshotIds.has(existing.id) && !queue.hasPending(existing.id)) {
          queue.cancel(existing.id);
        }
      }
    }

    setItems((prev) =>
      mergeEntitySnapshot(prev, data, {
        isPending: (id) => queue.hasPending(id),
        isDeleting: (id) => deletingIdsRef.current.has(id),
        sort: sortFn,
      })
    );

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

  const handleTabSync = (message: TabSyncPayload) => {
    if (
      (message.type !== 'entity:upsert' && message.type !== 'entity:delete') ||
      message.collection !== collectionName
    ) {
      return;
    }

    const queue = getSyncQueue();
    if (message.type === 'entity:upsert') {
      const incoming = message.item as T;
      if (queue.hasPending(incoming.id) || deletingIdsRef.current.has(incoming.id)) {
        return;
      }
      queue.seed(incoming);
      setItems((prev) => upsertById(prev, incoming, sortFnRef.current));
      onSynced?.(upsertById(itemsRef.current, incoming, sortFnRef.current));
    } else {
      queue.cancel(message.id);
      setItems((prev) => prev.filter((item) => item.id !== message.id));
      onDeleted?.(message.id);
    }
  };

  useRealtimeCollection<T>({
    endpoint,
    label: pluralLabel,
    pollIntervalMs,
    buildQuery: (db) => collection(db, collectionName),
    mapSnapshotDoc: (doc) =>
      mapDocument
        ? mapDocument(doc.id, doc.data())
        : defaultMapDocument<T>(doc.id, doc.data()),
    onRemoteData: handleRemoteData,
    onTabSync: handleTabSync,
    onInitialError: (message) => onError(message),
    onInitialSettled: () => setIsLoading(false),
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
