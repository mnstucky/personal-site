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
import { broadcastTabSync, subscribeTabSync } from '../../lib/tabSync';
import { DiceRollLogEntry } from '../../types/cypher';
import { makeId, rollD20 } from '../../lib/cypherRules';
import { GAME_LOG_POLL_INTERVAL_MS, useBackupPolling } from './useBackupPolling';

interface UseGameLogOptions {
  onError: (message: string | null) => void;
}

export function useGameLog({ onError }: UseGameLogOptions) {
  const [rollLog, setRollLog] = useState<DiceRollLogEntry[]>([]);
  const [isLoadingLog, setIsLoadingLog] = useState(true);
  const [listenerErrored, setListenerErrored] = useState(false);

  const hasReceivedSnapshotRef = useRef(false);
  const isRealtimeLiveRef = useRef(false);
  const lastServerEntriesRef = useRef<DiceRollLogEntry[]>([]);
  const pendingEntriesRef = useRef<Map<string, DiceRollLogEntry>>(new Map());
  const clearedIdsRef = useRef<Set<string>>(new Set());

  const getVisibleEntries = (
    serverEntries: DiceRollLogEntry[],
    pendingEntries: Iterable<DiceRollLogEntry>
  ) =>
    mergeLogEntries(serverEntries, Array.from(pendingEntries)).filter(
      (entry) => !clearedIdsRef.current.has(entry.id)
    );

  const reportFetchError = useEffectEvent((message: string | null) => {
    if (hasReceivedSnapshotRef.current) return;
    onError(message);
  });

  const applyServerEntries = (
    entries: DiceRollLogEntry[],
    source: 'initial' | 'snapshot' | 'poll'
  ) => {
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

    lastServerEntriesRef.current = entries;
    if (source === 'snapshot' || source === 'poll') {
      for (const entry of entries) {
        pendingEntriesRef.current.delete(entry.id);
      }
    }
    setRollLog(getVisibleEntries(entries, pendingEntriesRef.current.values()));
    setIsLoadingLog(false);
  };

  const handleEffectServerEntries = useEffectEvent(applyServerEntries);

  const handleTabSyncEntries = useEffectEvent((entries: DiceRollLogEntry[]) => {
    for (const entry of entries) {
      pendingEntriesRef.current.delete(entry.id);
    }
    lastServerEntriesRef.current = mergeLogEntries(
      lastServerEntriesRef.current,
      entries
    );
    setRollLog(
      getVisibleEntries(
        lastServerEntriesRef.current,
        pendingEntriesRef.current.values()
      )
    );
    setIsLoadingLog(false);
  });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let unsubscribeSnapshot: (() => void) | null = null;
    hasReceivedSnapshotRef.current = false;
    isRealtimeLiveRef.current = false;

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
        handleEffectServerEntries(data as DiceRollLogEntry[], 'initial');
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
          handleEffectServerEntries(entries, 'snapshot');
        },
        (err) => {
          if (cancelled) return;
          console.warn('Realtime game log listener error:', err);
          isRealtimeLiveRef.current = false;
          setListenerErrored(true);
          markRealtimeSnapshotFallback();
        }
      );
    });

    const unsubscribeTabSync = subscribeTabSync((message) => {
      if (cancelled || message.type !== 'game_log:upsert') return;
      handleTabSyncEntries(message.entries);
    });

    return () => {
      cancelled = true;
      controller.abort();
      unsubscribeSnapshot?.();
      unsubscribeTabSync();
    };
  }, []);

  useBackupPolling({
    intervalMs: GAME_LOG_POLL_INTERVAL_MS,
    forceActive: listenerErrored,
    onPoll: async (signal) => {
      const res = await fetch('/api/game-log', {
        cache: 'no-store',
        signal,
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      if (!Array.isArray(data)) return false;
      applyServerEntries(data as DiceRollLogEntry[], 'poll');
      return true;
    },
  });

  const persistLogEntries = async (entries: DiceRollLogEntry[]) => {
    if (entries.length === 0) return;
    for (const entry of entries) {
      pendingEntriesRef.current.set(entry.id, entry);
    }
    setRollLog(
      getVisibleEntries(
        lastServerEntriesRef.current,
        pendingEntriesRef.current.values()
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
          getVisibleEntries(
            lastServerEntriesRef.current,
            pendingEntriesRef.current.values()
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
        getVisibleEntries(
          lastServerEntriesRef.current,
          pendingEntriesRef.current.values()
        )
      );
      broadcastTabSync({ type: 'game_log:upsert', entries: savedList });
      onError(null);
    } catch (err) {
      console.error('Failed to save game log entry:', err);
      for (const entry of entries) {
        pendingEntriesRef.current.delete(entry.id);
      }
      setRollLog(
        getVisibleEntries(
          lastServerEntriesRef.current,
          pendingEntriesRef.current.values()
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

  const quickRollD20 = async (
    comment?: string,
    character?: { id: string; name: string }
  ) => {
    const d20 = rollD20();
    const trimmedComment = comment?.trim();
    const entry: DiceRollLogEntry = {
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      entryType: 'roll',
      characterId: character?.id ?? '',
      characterName: character?.name ?? 'Straight Roll',
      kind: 'custom',
      label: 'Straight d20 Roll',
      d20,
      summary: trimmedComment || 'Straight d20 roll',
    };
    await persistLogEntries([entry]);
  };

  const clearLog = () => {
    if (
      !confirm(
        'Clear all game log entries from view? They will remain saved in Firebase.'
      )
    ) {
      return;
    }
    onError(null);
    for (const entry of lastServerEntriesRef.current) {
      clearedIdsRef.current.add(entry.id);
    }
    for (const id of pendingEntriesRef.current.keys()) {
      clearedIdsRef.current.add(id);
    }
    setRollLog([]);
  };

  return {
    rollLog,
    isLoadingLog,
    persistLogEntries,
    logRoll,
    addNote,
    quickRollD20,
    clearLog,
  };
}
