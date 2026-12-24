'use client';

import { useState } from 'react';
import { CypherCharacter } from '../../types/cypher';
import { useSyncedEntityList } from './useSyncedEntityList';

interface UseCharactersOptions {
  onError: (message: string | null) => void;
}

export function useCharacters({ onError }: UseCharactersOptions) {
  const [activeIds, setActiveIds] = useState<Set<string>>(() => new Set());

  const {
    items: characters,
    isLoading: isLoadingCharacters,
    createItem: createCharacter,
    updateItem: persistCharacter,
    deleteItem: deleteCharacter,
  } = useSyncedEntityList<CypherCharacter>({
    endpoint: '/api/characters',
    singularLabel: 'character',
    pluralLabel: 'characters',
    onError,
    clearErrorOnLoad: true,
    confirmDeleteMessage: 'Are you sure you want to delete this character?',
    onLoaded: (data) => {
      setActiveIds((prev) =>
        prev.size === 0 && data.length > 0 ? new Set(data.map((c) => c.id)) : prev
      );
    },
    onCreated: (newChar) => {
      setActiveIds((prev) => {
        const next = new Set(prev);
        next.add(newChar.id);
        return next;
      });
    },
    onDeleted: (id) => {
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
