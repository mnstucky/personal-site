'use client';

import { useRef, useState } from 'react';
import { toCypherCharacter } from '../../lib/characters';
import { CHARACTERS_COLLECTION } from '../../lib/cypherCollections';
import { CypherCharacter } from '../../types/cypher';
import { CHARACTERS_POLL_INTERVAL_MS } from './useBackupPolling';
import { useSyncedEntityList } from './useSyncedEntityList';

interface UseCharactersOptions {
  onError: (message: string | null) => void;
}

export function useCharacters({ onError }: UseCharactersOptions) {
  const [activeIds, setActiveIds] = useState<Set<string>>(() => new Set());
  const seenIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedActiveRef = useRef(false);

  const syncActiveCharacters = (data: CypherCharacter[]) => {
    const incomingIds = new Set(data.map((c) => c.id));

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
    items: characters,
    isLoading: isLoadingCharacters,
    createItem: createCharacter,
    updateItem: persistCharacter,
    deleteItem: deleteCharacter,
  } = useSyncedEntityList<CypherCharacter>({
    endpoint: '/api/characters',
    collectionName: CHARACTERS_COLLECTION,
    singularLabel: 'character',
    pluralLabel: 'characters',
    pollIntervalMs: CHARACTERS_POLL_INTERVAL_MS,
    onError,
    clearErrorOnLoad: true,
    confirmDeleteMessage: 'Are you sure you want to delete this character?',
    mapDocument: toCypherCharacter,
    onLoaded: syncActiveCharacters,
    onSynced: syncActiveCharacters,
    onCreated: (newChar) => {
      seenIdsRef.current.add(newChar.id);
      setActiveIds((prev) => {
        const next = new Set(prev);
        next.add(newChar.id);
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

  const activateCharacters = (ids: string[]) => {
    if (ids.length === 0) return;
    setActiveIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
  };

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
