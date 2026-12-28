'use client';

import { useEffect, useState } from 'react';
import { loadOgCsrdArtifacts } from '../../lib/cypherCatalogLoader';
import type { ArtifactCatalogPack } from '../../types/cypherCatalog';

export function useArtifactCatalog(enabled: boolean) {
  const [artifactPack, setArtifactPack] = useState<ArtifactCatalogPack | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || artifactPack) return;
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const pack = await loadOgCsrdArtifacts();
        if (!active) return;
        setArtifactPack(pack);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load artifact catalog.');
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [enabled, artifactPack]);

  return {
    artifactPack,
    isLoading,
    error,
  };
}
