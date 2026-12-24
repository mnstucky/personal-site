'use client';

import { NpcTarget } from '../../types/cypher';
import { useSyncedEntityList } from './useSyncedEntityList';

interface UseNpcsOptions {
  onError: (message: string | null) => void;
}

export function useNpcs({ onError }: UseNpcsOptions) {
  const {
    items: npcs,
    createItem: createNpc,
    updateItem: updateNpc,
    deleteItem: deleteNpc,
  } = useSyncedEntityList<NpcTarget>({
    endpoint: '/api/npcs',
    singularLabel: 'NPC',
    pluralLabel: 'NPCs',
    onError,
  });

  return {
    npcs,
    createNpc,
    updateNpc,
    deleteNpc,
  };
}
