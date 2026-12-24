'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NpcTarget } from '../../types/cypher';
import { EntitySyncQueue } from '../../lib/entitySyncQueue';

interface UseNpcsOptions {
  onError: (message: string | null) => void;
}

export function useNpcs({ onError }: UseNpcsOptions) {
  const [npcs, setNpcs] = useState<NpcTarget[]>([]);

  const isMountedRef = useRef(true);
  const onErrorRef = useRef(onError);
  const syncQueueRef = useRef<EntitySyncQueue<NpcTarget> | null>(null);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const getSyncQueue = useCallback(() => {
    if (!syncQueueRef.current) {
      syncQueueRef.current = new EntitySyncQueue<NpcTarget>({
        persist: async (npc, signal) => {
          const res = await fetch(`/api/npcs/${npc.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(npc),
            signal,
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(
              typeof data?.error === 'string' ? data.error : 'Failed to update NPC.'
            );
          }
          return data as NpcTarget;
        },
        onConfirmed: (saved) => {
          if (!isMountedRef.current) return;
          onErrorRef.current(null);
          setNpcs((prev) => prev.map((n) => (n.id === saved.id ? saved : n)));
        },
        onError: (id, err, lastConfirmed) => {
          console.error('Failed to update NPC:', err);
          if (!isMountedRef.current) return;
          onErrorRef.current(err.message || 'Failed to update NPC.');
          if (lastConfirmed) {
            setNpcs((prev) => prev.map((n) => (n.id === id ? lastConfirmed : n)));
          }
        },
      });
    }
    return syncQueueRef.current;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch('/api/npcs', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          onErrorRef.current(
            typeof data?.error === 'string' ? data.error : 'Failed to load NPCs.'
          );
          return;
        }
        getSyncQueue().seedMany(data);
        setNpcs((prev) => {
          if (prev.length === 0) return data;
          const fetchedIds = new Set(data.map((n: NpcTarget) => n.id));
          return [...data, ...prev.filter((n) => !fetchedIds.has(n.id))];
        });
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.error('Failed to fetch NPCs:', err);
        onErrorRef.current('Failed to load NPCs.');
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [getSyncQueue]);

  const createNpc = useCallback(
    async (npc: NpcTarget): Promise<NpcTarget | null> => {
      try {
        const res = await fetch('/api/npcs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(npc),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          onErrorRef.current(
            typeof data?.error === 'string' ? data.error : 'Failed to create NPC.'
          );
          return null;
        }
        onErrorRef.current(null);
        const created = data as NpcTarget;
        getSyncQueue().seed(created);
        setNpcs((prev) => [...prev, created]);
        return created;
      } catch (err) {
        console.error('Failed to create NPC:', err);
        onErrorRef.current('Failed to create NPC.');
        return null;
      }
    },
    [getSyncQueue]
  );

  const updateNpc = useCallback(
    (updated: NpcTarget) => {
      setNpcs((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      return getSyncQueue().enqueue(updated);
    },
    [getSyncQueue]
  );

  const deleteNpc = useCallback(
    async (id: string): Promise<boolean> => {
      getSyncQueue().cancel(id);
      try {
        const res = await fetch(`/api/npcs/${id}`, { method: 'DELETE' });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          onErrorRef.current(
            typeof data?.error === 'string' ? data.error : 'Failed to delete NPC.'
          );
          return false;
        }
        onErrorRef.current(null);
        setNpcs((prev) => prev.filter((n) => n.id !== id));
        return true;
      } catch (err) {
        console.error('Failed to delete NPC:', err);
        onErrorRef.current('Failed to delete NPC.');
        return false;
      }
    },
    [getSyncQueue]
  );

  return {
    npcs,
    createNpc,
    updateNpc,
    deleteNpc,
  };
}
