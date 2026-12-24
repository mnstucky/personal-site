'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DiceRollLogEntry } from '../../types/cypher';
import { makeId } from '../../lib/cypherRules';

interface UseGameLogOptions {
  onError: (message: string | null) => void;
}

export function useGameLog({ onError }: UseGameLogOptions) {
  const [rollLog, setRollLog] = useState<DiceRollLogEntry[]>([]);
  const [isLoadingLog, setIsLoadingLog] = useState(true);

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch('/api/game-log', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          onErrorRef.current(
            typeof data?.error === 'string' ? data.error : 'Failed to load game log.'
          );
          return;
        }
        setRollLog((prev) => {
          if (prev.length === 0) return data;
          const fetchedIds = new Set(data.map((e: DiceRollLogEntry) => e.id));
          return [...prev.filter((e) => !fetchedIds.has(e.id)), ...data];
        });
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.error('Failed to fetch game log:', err);
        onErrorRef.current('Failed to load game log.');
      } finally {
        if (!cancelled) setIsLoadingLog(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const persistLogEntries = useCallback(async (entries: DiceRollLogEntry[]) => {
    if (entries.length === 0) return;
    setRollLog((prev) => [...entries, ...prev]);
    const entryIds = new Set(entries.map((e) => e.id));
    try {
      const res = await fetch('/api/game-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entries.length === 1 ? entries[0] : { entries }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setRollLog((prev) => prev.filter((e) => !entryIds.has(e.id)));
        onErrorRef.current(
          typeof data?.error === 'string' ? data.error : 'Failed to save game log entry.'
        );
        return;
      }
      onErrorRef.current(null);
    } catch (err) {
      console.error('Failed to save game log entry:', err);
      setRollLog((prev) => prev.filter((e) => !entryIds.has(e.id)));
      onErrorRef.current('Failed to save game log entry.');
    }
  }, []);

  const logRoll = useCallback(
    (entry: DiceRollLogEntry) => {
      void persistLogEntries([entry]);
    },
    [persistLogEntries]
  );

  const addNote = useCallback(
    async (text: string, isPrivate: boolean) => {
      const entry: DiceRollLogEntry = {
        id: makeId('note'),
        timestamp: new Date().toISOString(),
        entryType: 'note',
        isPrivate,
        characterId: '',
        characterName: isPrivate ? 'GM (Private)' : 'Note',
        kind: 'custom',
        label: isPrivate ? 'Private Note' : 'Note',
        summary: text,
      };
      await persistLogEntries([entry]);
    },
    [persistLogEntries]
  );

  const clearLog = useCallback(async () => {
    if (!confirm('Clear all game log entries? This will remove them from Firebase.')) return;
    try {
      const res = await fetch('/api/game-log', { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        onErrorRef.current(
          typeof data?.error === 'string' ? data.error : 'Failed to clear game log.'
        );
        return;
      }
      onErrorRef.current(null);
      setRollLog([]);
    } catch (err) {
      console.error('Failed to clear game log:', err);
      onErrorRef.current('Failed to clear game log.');
    }
  }, []);

  return {
    rollLog,
    isLoadingLog,
    persistLogEntries,
    logRoll,
    addNote,
    clearLog,
  };
}
