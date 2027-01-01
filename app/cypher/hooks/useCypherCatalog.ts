'use client';

import { useEffect, useState } from 'react';
import {
  loadOgCrdCatalog,
  loadOgCrdReference,
  loadOgCsrdCatalog,
} from '../../lib/cypherCatalogLoader';
import type { CypherCatalogPack, OgCrdReferencePack } from '../../types/cypherCatalog';

export function useOgCrdReference(enabled = true) {
  const [refPack, setRefPack] = useState<OgCrdReferencePack | null>(null);

  useEffect(() => {
    if (!enabled || refPack) return;
    let active = true;
    loadOgCrdReference()
      .then((pack) => {
        if (!active) return;
        setRefPack(pack);
      })
      .catch(() => {
        // Non-fatal fallback: UI gracefully handles missing reference data
      });
    return () => {
      active = false;
    };
  }, [enabled, refPack]);

  return refPack;
}

export function useCypherCatalog(includeLegacy: boolean) {
  const [crdPack, setCrdPack] = useState<CypherCatalogPack | null>(null);
  const [csrdPack, setCsrdPack] = useState<CypherCatalogPack | null>(null);
  const [isLoadingCrd, setIsLoadingCrd] = useState(true);
  const [isLoadingCsrd, setIsLoadingCsrd] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadOgCrdCatalog()
      .then((pack) => {
        if (!active) return;
        setCrdPack(pack);
        setIsLoadingCrd(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load 2026 SRD catalog.');
        setIsLoadingCrd(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!includeLegacy || csrdPack) return;
    let active = true;
    const load = async () => {
      setIsLoadingCsrd(true);
      try {
        const pack = await loadOgCsrdCatalog();
        if (!active) return;
        setCsrdPack(pack);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load legacy SRD catalog.');
      } finally {
        if (active) setIsLoadingCsrd(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [includeLegacy, csrdPack]);

  return {
    crdPack,
    csrdPack,
    isLoadingCrd,
    isLoadingCsrd,
    error,
  };
}
