'use client';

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
  });

  const activeIds = new Set(npcs.filter((n) => !n.hidden).map((n) => n.id));

  const toggleActive = (id: string) => {
    const npc = npcs.find((n) => n.id === id);
    if (!npc) return;
    void updateNpc({
      ...npc,
      hidden: !npc.hidden,
      updatedAt: new Date().toISOString(),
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
