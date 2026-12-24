'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { EntitySyncQueue } from '../../lib/entitySyncQueue';

interface UseSyncedEntityListOptions<T extends { id: string }> {
  endpoint: string;
  singularLabel: string;
  pluralLabel: string;
  onError: (message: string | null) => void;
  clearErrorOnLoad?: boolean;
  confirmDeleteMessage?: string;
  onLoaded?: (items: T[]) => void;
  onCreated?: (item: T) => void;
  onDeleted?: (id: string) => void;
}

export function useSyncedEntityList<T extends { id: string }>({
  endpoint,
  singularLabel,
  pluralLabel,
  onError,
  clearErrorOnLoad = false,
  confirmDeleteMessage,
  onLoaded,
  onCreated,
  onDeleted,
}: UseSyncedEntityListOptions<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const isMountedRef = useRef(true);
  const onErrorRef = useRef(onError);
  const syncQueueRef = useRef<EntitySyncQueue<T> | null>(null);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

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
          setItems((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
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

  const onFetchLoaded = useEffectEvent((data: T[]) => {
    if (clearErrorOnLoad) {
      onError(null);
    }
    getSyncQueue().seedMany(data);
    setItems((prev) => {
      if (prev.length === 0) return data;
      const fetchedIds = new Set(data.map((item) => item.id));
      return [...data, ...prev.filter((item) => !fetchedIds.has(item.id))];
    });
    onLoaded?.(data);
  });

  const onFetchError = useEffectEvent((message: string) => {
    onError(message);
  });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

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
        onFetchLoaded(data);
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.error(`Failed to fetch ${pluralLabel}:`, err);
        onFetchError(`Failed to load ${pluralLabel}.`);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [endpoint, pluralLabel]);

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
      setItems((prev) => [...prev, created]);
      onCreated?.(created);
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
      return true;
    } catch (err) {
      console.error(`Failed to delete ${singularLabel}:`, err);
      onError(`Failed to delete ${singularLabel}.`);
      return false;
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
