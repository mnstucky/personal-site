'use client';

import { useEffect, useRef, useState } from 'react';
import { collection, orderBy, query } from 'firebase/firestore';
import { GAME_LOG_COLLECTION } from '../../lib/cypherCollections';
import { makeId, rollD20 } from '../../lib/cypherRules';
import { mergeLogEntries } from '../../lib/realtimeMerge';
import { broadcastTabSync } from '../../lib/tabSync';
import { DiceRollLogEntry } from '../../types/cypher';
import { GAME_LOG_POLL_INTERVAL_MS } from './useBackupPolling';
import { useRealtimeCollection } from './useRealtimeCollection';

interface UseGameLogOptions {
  onError: (message: string | null) => void;
}

export function useGameLog({ onError }: UseGameLogOptions) {
  const [rollLog, setRollLog] = useState<DiceRollLogEntry[]>([]);
  const [isLoadingLog, setIsLoadingLog] = useState(true);

  const isMountedRef = useRef(true);
  const lastServerEntriesRef = useRef<DiceRollLogEntry[]>([]);
  const pendingEntriesRef = useRef<Map<string, DiceRollLogEntry>>(new Map());
  const clearedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const commitEntries = () => {
    if (!isMountedRef.current) return;
    setRollLog(
      mergeLogEntries(
        lastServerEntriesRef.current,
        Array.from(pendingEntriesRef.current.values())
      ).filter((entry) => !clearedIdsRef.current.has(entry.id))
    );
  };

  const dropPendingEntries = (entries: DiceRollLogEntry[]) => {
    for (const entry of entries) {
      pendingEntriesRef.current.delete(entry.id);
    }
    commitEntries();
  };

  useRealtimeCollection<DiceRollLogEntry>({
    endpoint: '/api/game-log',
    label: 'game log',
    pollIntervalMs: GAME_LOG_POLL_INTERVAL_MS,
    buildQuery: (db) =>
      query(collection(db, GAME_LOG_COLLECTION), orderBy('timestamp', 'desc')),
    mapSnapshotDoc: (doc) => ({
      ...(doc.data() as Omit<DiceRollLogEntry, 'id'>),
      id: doc.id,
    }),
    onRemoteData: (entries, source) => {
      lastServerEntriesRef.current = entries;
      if (source === 'snapshot' || source === 'poll') {
        for (const entry of entries) {
          pendingEntriesRef.current.delete(entry.id);
        }
      }
      commitEntries();
      setIsLoadingLog(false);
    },
    onTabSync: (message) => {
      if (message.type !== 'game_log:upsert') return;
      for (const entry of message.entries) {
        pendingEntriesRef.current.delete(entry.id);
      }
      lastServerEntriesRef.current = mergeLogEntries(
        lastServerEntriesRef.current,
        message.entries
      );
      commitEntries();
      setIsLoadingLog(false);
    },
    onInitialError: (message) => onError(message),
    onInitialSettled: () => setIsLoadingLog(false),
  });

  const persistLogEntries = async (entries: DiceRollLogEntry[]) => {
    if (entries.length === 0) return;
    for (const entry of entries) {
      pendingEntriesRef.current.set(entry.id, entry);
    }
    commitEntries();

    try {
      const res = await fetch('/api/game-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entries.length === 1 ? entries[0] : { entries }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        dropPendingEntries(entries);
        if (isMountedRef.current) {
          onError(
            typeof data?.error === 'string' ? data.error : 'Failed to save game log entry.'
          );
        }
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
      commitEntries();
      broadcastTabSync({ type: 'game_log:upsert', entries: savedList });
      if (isMountedRef.current) onError(null);
    } catch (err) {
      console.error('Failed to save game log entry:', err);
      dropPendingEntries(entries);
      if (isMountedRef.current) onError('Failed to save game log entry.');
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
