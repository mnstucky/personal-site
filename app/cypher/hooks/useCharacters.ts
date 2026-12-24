'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CypherCharacter } from '../../types/cypher';
import { EntitySyncQueue } from '../../lib/entitySyncQueue';

interface UseCharactersOptions {
  onError: (message: string | null) => void;
}

export function useCharacters({ onError }: UseCharactersOptions) {
  const [characters, setCharacters] = useState<CypherCharacter[]>([]);
  const [activeIds, setActiveIds] = useState<Set<string>>(() => new Set());
  const [isLoadingCharacters, setIsLoadingCharacters] = useState(true);

  const isMountedRef = useRef(true);
  const onErrorRef = useRef(onError);
  const syncQueueRef = useRef<EntitySyncQueue<CypherCharacter> | null>(null);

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
      syncQueueRef.current = new EntitySyncQueue<CypherCharacter>({
        persist: async (char, signal) => {
          const res = await fetch(`/api/characters/${char.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(char),
            signal,
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(
              typeof data?.error === 'string' ? data.error : 'Failed to update character.'
            );
          }
          return data as CypherCharacter;
        },
        onConfirmed: (updated) => {
          if (!isMountedRef.current) return;
          onErrorRef.current(null);
          setCharacters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        },
        onError: (id, err, lastConfirmed) => {
          console.error('Failed to update character:', err);
          if (!isMountedRef.current) return;
          onErrorRef.current(err.message || 'Failed to update character.');
          if (lastConfirmed) {
            setCharacters((prev) => prev.map((c) => (c.id === id ? lastConfirmed : c)));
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
        const res = await fetch('/api/characters', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          onErrorRef.current(
            typeof data?.error === 'string' ? data.error : 'Failed to load characters.'
          );
          return;
        }
        onErrorRef.current(null);
        getSyncQueue().seedMany(data);
        setCharacters((prev) => {
          if (prev.length === 0) return data;
          const fetchedIds = new Set(data.map((c: CypherCharacter) => c.id));
          return [...data, ...prev.filter((c) => !fetchedIds.has(c.id))];
        });
        setActiveIds((prev) =>
          prev.size === 0 && data.length > 0
            ? new Set(data.map((c: CypherCharacter) => c.id))
            : prev
        );
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.error('Failed to fetch characters:', err);
        onErrorRef.current('Failed to load characters.');
      } finally {
        if (!cancelled) setIsLoadingCharacters(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [getSyncQueue]);

  const createCharacter = useCallback(
    async (char: CypherCharacter): Promise<CypherCharacter | null> => {
      try {
        const res = await fetch('/api/characters', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(char),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          onErrorRef.current(
            typeof data?.error === 'string' ? data.error : 'Failed to create character.'
          );
          return null;
        }
        onErrorRef.current(null);
        const newChar: CypherCharacter = data;
        getSyncQueue().seed(newChar);
        setCharacters((prev) => [...prev, newChar]);
        setActiveIds((prev) => {
          const next = new Set(prev);
          next.add(newChar.id);
          return next;
        });
        return newChar;
      } catch (err) {
        console.error('Failed to create character:', err);
        onErrorRef.current('Failed to create character.');
        return null;
      }
    },
    [getSyncQueue]
  );

  const persistCharacter = useCallback(
    (char: CypherCharacter) => {
      // Optimistically update local state so rapid pool/wound/roll actions feel instantaneous.
      // Persistence is serialized & coalesced per character ID so stale DB responses never
      // overwrite newer local edits or race out-of-order in Firestore.
      setCharacters((prev) => prev.map((c) => (c.id === char.id ? char : c)));
      return getSyncQueue().enqueue(char);
    },
    [getSyncQueue]
  );

  const deleteCharacter = useCallback(
    async (id: string): Promise<boolean> => {
      if (!confirm('Are you sure you want to delete this character?')) return false;
      getSyncQueue().cancel(id);
      try {
        const res = await fetch(`/api/characters/${id}`, { method: 'DELETE' });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          onErrorRef.current(
            typeof data?.error === 'string' ? data.error : 'Failed to delete character.'
          );
          return false;
        }
        onErrorRef.current(null);
        setCharacters((prev) => prev.filter((c) => c.id !== id));
        setActiveIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        return true;
      } catch (err) {
        console.error('Failed to delete character:', err);
        onErrorRef.current('Failed to delete character.');
        return false;
      }
    },
    [getSyncQueue]
  );

  const toggleActive = useCallback((id: string) => {
    setActiveIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const activateCharacters = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setActiveIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
  }, []);

  return {
    characters,
    activeIds,
    isLoadingCharacters,
    createCharacter,
    persistCharacter,
    deleteCharacter,
    toggleActive,
    activateCharacters,
  };
}
