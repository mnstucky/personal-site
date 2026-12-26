'use client';

import { useRef, useState } from 'react';
import { NPCS_COLLECTION } from '../../lib/cypherCollections';
import { NpcTarget } from '../../types/cypher';
import { NPCS_POLL_INTERVAL_MS } from './useBackupPolling';
import { useSyncedEntityList } from './useSyncedEntityList';

interface UseNpcsOptions {
  onError: (message: string | null) => void;
}

function sortNpcsByCreatedAt(a: NpcTarget, b: NpcTarget): number {
  return (a.createdAt || '').localeCompare(b.createdAt || '');
}

export function useNpcs({ onError }: UseNpcsOptions) {
  const [activeIds, setActiveIds] = useState<Set<string>>(() => new Set());
  const seenIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedActiveRef = useRef(false);

  const syncActiveNpcs = (data: NpcTarget[]) => {
    const incomingIds = new Set(data.map((n) => n.id));

    if (!hasInitializedActiveRef.current) {
      hasInitializedActiveRef.current = true;
      seenIdsRef.current = new Set(incomingIds);
      setActiveIds(new Set(incomingIds));
      return;
    }

    const newlyAdded: string[] = [];
    for (const id of incomingIds) {
      if (!seenIdsRef.current.has(id)) {
        seenIdsRef.current.add(id);
        newlyAdded.push(id);
      }
    }

    const removed: string[] = [];
    for (const id of seenIdsRef.current) {
      if (!incomingIds.has(id)) {
        seenIdsRef.current.delete(id);
        removed.push(id);
      }
    }

    if (newlyAdded.length === 0 && removed.length === 0) return;

    setActiveIds((prev) => {
      const next = new Set(prev);
      for (const id of newlyAdded) next.add(id);
      for (const id of removed) next.delete(id);
      return next;
    });
  };

  const {
    items: npcs,
    createItem: createNpc,
    updateItem: updateNpc,
    deleteItem: deleteNpc,
  } = useSyncedEntityList<NpcTarget>({
    endpoint: '/api/npcs',
    collectionName: NPCS_COLLECTION,
    singularLabel: 'NPC',
    pluralLabel: 'NPCs',
    pollIntervalMs: NPCS_POLL_INTERVAL_MS,
    onError,
    sortFn: sortNpcsByCreatedAt,
    onLoaded: syncActiveNpcs,
    onSynced: syncActiveNpcs,
    onCreated: (newNpc) => {
      seenIdsRef.current.add(newNpc.id);
      setActiveIds((prev) => {
        const next = new Set(prev);
        next.add(newNpc.id);
        return next;
      });
    },
    onDeleted: (id) => {
      seenIdsRef.current.delete(id);
      setActiveIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    },
  });

  const toggleActive = (id: string) => {
    setActiveIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return {
    npcs,
    activeIds,
    createNpc,
    updateNpc,
    deleteNpc,
    toggleActive,
  };
}
