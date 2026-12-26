'use client';

import { NPCS_COLLECTION } from '../../lib/cypherCollections';
import { NpcTarget } from '../../types/cypher';
import { useSyncedEntityList } from './useSyncedEntityList';

interface UseNpcsOptions {
  onError: (message: string | null) => void;
}

function sortNpcsByCreatedAt(a: NpcTarget, b: NpcTarget): number {
  return (a.createdAt || '').localeCompare(b.createdAt || '');
}

export function useNpcs({ onError }: UseNpcsOptions) {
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
    onError,
    sortFn: sortNpcsByCreatedAt,
  });

  return {
    npcs,
    createNpc,
    updateNpc,
    deleteNpc,
  };
}
