import type {
  ArtifactCatalogPack,
  CypherCatalogPack,
  OgCrdReferencePack,
} from '../types/cypherCatalog';

let crdPromise: Promise<CypherCatalogPack> | null = null;
let crdRefPromise: Promise<OgCrdReferencePack> | null = null;
let csrdPromise: Promise<CypherCatalogPack> | null = null;
let artifactsPromise: Promise<ArtifactCatalogPack> | null = null;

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
 * Lazily loads the OG-CRD (2026 Core) reference tables, genres, power shifts,
 * intrusions, glossary, edition differences, and character arc ideas.
 */
export function loadOgCrdReference(): Promise<OgCrdReferencePack> {
  if (!crdRefPromise) {
    crdRefPromise = import('@/app/data/cypherCatalog/og-crd-reference.json').then(
      (mod) => (mod.default ?? mod) as unknown as OgCrdReferencePack
    );
  }
  return crdRefPromise;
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

/**
 * Lazily loads the OG-CSRD (2015–2025 Legacy) artifact catalog JSON bundle.
 * OG-CRD (2026) does not include an artifact catalog.
 */
export function loadOgCsrdArtifacts(): Promise<ArtifactCatalogPack> {
  if (!artifactsPromise) {
    artifactsPromise = import('@/app/data/cypherCatalog/artifacts-og-csrd.json').then(
      (mod) => (mod.default ?? mod) as unknown as ArtifactCatalogPack
    );
  }
  return artifactsPromise;
}
