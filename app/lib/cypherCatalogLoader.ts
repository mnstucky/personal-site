import type { CypherCatalogPack } from '../types/cypherCatalog';

let crdPromise: Promise<CypherCatalogPack> | null = null;
let csrdPromise: Promise<CypherCatalogPack> | null = null;

/**
 * Lazily loads the OG-CRD (2026 Core) catalog JSON bundle.
 * Cached after first load.
 */
export function loadOgCrdCatalog(): Promise<CypherCatalogPack> {
  if (!crdPromise) {
    crdPromise = import('@/app/data/cypherCatalog/og-crd.json').then(
      (mod) => (mod.default ?? mod) as unknown as CypherCatalogPack
    );
  }
  return crdPromise;
}

/**
 * Lazily loads the OG-CSRD (2015–2025 Legacy) catalog JSON bundle.
 * Only fetched when a player enables legacy options.
 */
export function loadOgCsrdCatalog(): Promise<CypherCatalogPack> {
  if (!csrdPromise) {
    csrdPromise = import('@/app/data/cypherCatalog/og-csrd.json').then(
      (mod) => (mod.default ?? mod) as unknown as CypherCatalogPack
    );
  }
  return csrdPromise;
}
