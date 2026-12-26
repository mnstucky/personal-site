'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { GAME_LOG_COLLECTION } from '../../lib/cypherCollections';
import {
  getRealtimeFirestore,
  markRealtimeSnapshotFallback,
  markRealtimeSnapshotLive,
} from '../../lib/firebaseClient';
import { mergeLogEntries } from '../../lib/realtimeMerge';
import { DiceRollLogEntry } from '../../types/cypher';
import { makeId } from '../../lib/cypherRules';

interface UseGameLogOptions {
  onError: (message: string | null) => void;
}

export function useGameLog({ onError }: UseGameLogOptions) {
  const [rollLog, setRollLog] = useState<DiceRollLogEntry[]>([]);
  const [isLoadingLog, setIsLoadingLog] = useState(true);

  const hasReceivedSnapshotRef = useRef(false);
  const lastServerEntriesRef = useRef<DiceRollLogEntry[]>([]);
  const pendingEntriesRef = useRef<Map<string, DiceRollLogEntry>>(new Map());

  const reportFetchError = useEffectEvent((message: string | null) => {
    if (hasReceivedSnapshotRef.current) return;
    onError(message);
  });

  const applyServerEntries = useEffectEvent(
    (entries: DiceRollLogEntry[], fromSnapshot: boolean) => {
      if (fromSnapshot) {
        hasReceivedSnapshotRef.current = true;
        markRealtimeSnapshotLive();
      } else if (hasReceivedSnapshotRef.current) {
        return;
      }

      lastServerEntriesRef.current = entries;
      if (fromSnapshot) {
        for (const entry of entries) {
          pendingEntriesRef.current.delete(entry.id);
        }
      }
      setRollLog(
        mergeLogEntries(entries, Array.from(pendingEntriesRef.current.values()))
      );
      setIsLoadingLog(false);
    }
  );

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let unsubscribeSnapshot: (() => void) | null = null;
    hasReceivedSnapshotRef.current = false;

    (async () => {
      try {
        const res = await fetch('/api/game-log', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          reportFetchError(
            typeof data?.error === 'string' ? data.error : 'Failed to load game log.'
          );
          return;
        }
        applyServerEntries(data as DiceRollLogEntry[], false);
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.error('Failed to fetch game log:', err);
        reportFetchError('Failed to load game log.');
      } finally {
        if (!cancelled) setIsLoadingLog(false);
      }
    })();

    void getRealtimeFirestore().then((db) => {
      if (cancelled || !db) return;
      const logQuery = query(
        collection(db, GAME_LOG_COLLECTION),
        orderBy('timestamp', 'desc')
      );
      unsubscribeSnapshot = onSnapshot(
        logQuery,
        (snapshot) => {
          if (cancelled) return;
          const entries: DiceRollLogEntry[] = snapshot.docs.map((doc) => ({
            ...(doc.data() as Omit<DiceRollLogEntry, 'id'>),
            id: doc.id,
          }));
          applyServerEntries(entries, true);
        },
        (err) => {
          if (cancelled) return;
          console.warn('Realtime game log listener error:', err);
          markRealtimeSnapshotFallback();
        }
      );
    });

    return () => {
      cancelled = true;
      controller.abort();
      unsubscribeSnapshot?.();
    };
  }, []);

  const persistLogEntries = async (entries: DiceRollLogEntry[]) => {
    if (entries.length === 0) return;
    for (const entry of entries) {
      pendingEntriesRef.current.set(entry.id, entry);
    }
    setRollLog(
      mergeLogEntries(
        lastServerEntriesRef.current,
        Array.from(pendingEntriesRef.current.values())
      )
    );
    try {
      const res = await fetch('/api/game-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entries.length === 1 ? entries[0] : { entries }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        for (const entry of entries) {
          pendingEntriesRef.current.delete(entry.id);
        }
        setRollLog(
          mergeLogEntries(
            lastServerEntriesRef.current,
            Array.from(pendingEntriesRef.current.values())
          )
        );
        onError(
          typeof data?.error === 'string' ? data.error : 'Failed to save game log entry.'
        );
        return;
      }
      const savedList = Array.isArray(data)
        ? (data as DiceRollLogEntry[])
        : data
          ? [data as DiceRollLogEntry]
          : entries;
      for (const saved of savedList) {
        pendingEntriesRef.current.delete(saved.id);
      }
      lastServerEntriesRef.current = mergeLogEntries(lastServerEntriesRef.current, savedList);
      setRollLog(
        mergeLogEntries(
          lastServerEntriesRef.current,
          Array.from(pendingEntriesRef.current.values())
        )
      );
      onError(null);
    } catch (err) {
      console.error('Failed to save game log entry:', err);
      for (const entry of entries) {
        pendingEntriesRef.current.delete(entry.id);
      }
      setRollLog(
        mergeLogEntries(
          lastServerEntriesRef.current,
          Array.from(pendingEntriesRef.current.values())
        )
      );
      onError('Failed to save game log entry.');
    }
  };

  const logRoll = (entry: DiceRollLogEntry) => {
    void persistLogEntries([entry]);
  };

  const addNote = async (text: string, isPrivate: boolean) => {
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
  };

  const clearLog = async () => {
    if (!confirm('Clear all game log entries? This will remove them from Firebase.')) return;
    try {
      const res = await fetch('/api/game-log', { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        onError(
          typeof data?.error === 'string' ? data.error : 'Failed to clear game log.'
        );
        return;
      }
      onError(null);
      pendingEntriesRef.current.clear();
      lastServerEntriesRef.current = [];
      setRollLog([]);
    } catch (err) {
      console.error('Failed to clear game log:', err);
      onError('Failed to clear game log.');
    }
  };

  return {
    rollLog,
    isLoadingLog,
    persistLogEntries,
    logRoll,
    addNote,
    clearLog,
  };
}
