'use client';

import { useMemo, useState } from 'react';
import {
  CatalogAbility,
  CatalogDescriptor,
  CatalogFocus,
  CatalogSkill,
  CatalogSpecies,
  CatalogType,
} from '../../types/cypherCatalog';
import {
  formatAbilityCost,
  formatActionTimingLabel,
  formatPoolBonusSummary,
  mergeCatalogEntries,
} from '../../lib/cypherCatalog';
import { useCypherCatalog } from '../hooks/useCypherCatalog';

export type CatalogPickerKind =
  | 'descriptor'
  | 'species'
  | 'type'
  | 'focus'
  | 'skill'
  | 'ability';

interface CatalogPickerModalProps {
  kind: CatalogPickerKind;
  onClose: () => void;
  onSelectDescriptor?: (item: CatalogDescriptor, applyModifiers: boolean) => void;
  onSelectSpecies?: (item: CatalogSpecies) => void;
  onSelectType?: (item: CatalogType, applyProficiencies: boolean) => void;
  onSelectFocus?: (item: CatalogFocus) => void;
  onSelectSkill?: (item: CatalogSkill) => void;
  onSelectAbility?: (item: CatalogAbility) => void;
}

const TITLES: Record<CatalogPickerKind, string> = {
  descriptor: 'Browse Descriptors',
  species: 'Browse Species (2026 OG-CRD)',
  type: 'Browse Types',
  focus: 'Browse Foci',
  skill: 'Browse Skills (2026 OG-CRD)',
  ability: 'Browse Abilities',
};

export function CatalogPickerModal({
  kind,
  onClose,
  onSelectDescriptor,
  onSelectSpecies,
  onSelectType,
  onSelectFocus,
  onSelectSkill,
  onSelectAbility,
}: CatalogPickerModalProps) {
  const [search, setSearch] = useState('');
  const [includeLegacy, setIncludeLegacy] = useState(false);
  const [applyStats, setApplyStats] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const supportsLegacy = kind !== 'species' && kind !== 'skill';
  const { crdPack, csrdPack, isLoadingCrd, isLoadingCsrd, error } =
    useCypherCatalog(supportsLegacy && includeLegacy);

  const q = search.trim().toLowerCase();

  const descriptors = useMemo(() => {
    if (kind !== 'descriptor' || !crdPack) return [];
    return mergeCatalogEntries(
      crdPack.descriptors,
      csrdPack?.descriptors ?? [],
      includeLegacy
    ).filter(
      ({ item }) =>
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        formatPoolBonusSummary(item).toLowerCase().includes(q)
    );
  }, [kind, crdPack, csrdPack, includeLegacy, q]);

  const speciesList = useMemo(() => {
    if (kind !== 'species' || !crdPack) return [];
    return crdPack.species.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.genres.some((g) => g.toLowerCase().includes(q))
    );
  }, [kind, crdPack, q]);

  const types = useMemo(() => {
    if (kind !== 'type' || !crdPack) return [];
    return mergeCatalogEntries(
      crdPack.types,
      csrdPack?.types ?? [],
      includeLegacy
    ).filter(
      ({ item }) =>
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q))
    );
  }, [kind, crdPack, csrdPack, includeLegacy, q]);

  const foci = useMemo(() => {
    if (kind !== 'focus' || !crdPack) return [];
    return mergeCatalogEntries(
      crdPack.foci,
      csrdPack?.foci ?? [],
      includeLegacy
    ).filter(
      ({ item }) =>
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
    );
  }, [kind, crdPack, csrdPack, includeLegacy, q]);

  const skills = useMemo(() => {
    if (kind !== 'skill' || !crdPack) return [];
    return crdPack.skills.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
    );
  }, [kind, crdPack, q]);

  const abilities = useMemo(() => {
    if (kind !== 'ability' || !crdPack) return [];
    return mergeCatalogEntries(
      crdPack.abilities,
      csrdPack?.abilities ?? [],
      includeLegacy
    )
      .filter(
        ({ item }) =>
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q)
      )
      .slice(0, 120);
  }, [kind, crdPack, csrdPack, includeLegacy, q]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-lg bg-zinc-900 border border-zinc-700 shadow-2xl overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-3 py-2.5 bg-zinc-800 border-b border-zinc-700 flex items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-zinc-100">{TITLES[kind]}</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100 text-lg leading-none px-1"
            aria-label="Close catalog picker"
          >
            ×
          </button>
        </div>

        {/* Search & Options Bar */}
        <div className="p-2.5 border-b border-zinc-800 bg-zinc-950/60 flex flex-wrap items-center gap-2">
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, effect, or genre…"
            className="flex-1 min-w-[200px] bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
          />
          {supportsLegacy && (
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeLegacy}
                onChange={(e) => setIncludeLegacy(e.target.checked)}
                className="accent-amber-500"
              />
              Include 2015–2025 Legacy
              {isLoadingCsrd && (
                <span className="text-[10px] text-amber-400 animate-pulse">Loading…</span>
              )}
            </label>
          )}
          {(kind === 'descriptor' || kind === 'type') && (
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={applyStats}
                onChange={(e) => setApplyStats(e.target.checked)}
                className="accent-violet-500"
              />
              {kind === 'descriptor'
                ? 'Also apply Pool/gear changes'
                : 'Also merge proficiencies'}
            </label>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {isLoadingCrd && (
            <div className="p-6 text-center text-zinc-400">Loading catalog…</div>
          )}
          {error && (
            <div className="p-3 rounded border border-red-900 bg-red-950/30 text-red-300">
              {error}
            </div>
          )}

          {!isLoadingCrd && kind === 'descriptor' && (
            <div className="space-y-1.5">
              {descriptors.map(({ item, hasNewer2026Version }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                const expanded = expandedId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-zinc-100">{item.name}</span>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded border ${
                              isLegacy
                                ? 'bg-amber-950/50 border-amber-800 text-amber-300'
                                : 'bg-emerald-950/40 border-emerald-900 text-emerald-300'
                            }`}
                          >
                            {isLegacy ? 'Legacy' : '2026'}
                          </span>
                          <span className="text-[10px] text-sky-300 font-bold">
                            {formatPoolBonusSummary(item)}
                          </span>
                          {hasNewer2026Version && (
                            <span className="text-[9px] text-amber-400">
                              (2026 version exists)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">
                          {item.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectDescriptor?.(item, applyStats);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                      >
                        Select
                      </button>
                    </div>
                    {item.conversionNotes && item.conversionNotes.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : item.id)}
                          className="text-[10px] text-amber-300 hover:underline"
                        >
                          {expanded ? 'Hide' : 'Show'} Converted → 2026 notes
                        </button>
                        {expanded && (
                          <div className="mt-1 p-1.5 rounded bg-amber-950/30 border border-amber-900/60 text-[10px] text-amber-200 space-y-0.5">
                            {item.conversionNotes.map((n, i) => (
                              <div key={i}>• {n}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!isLoadingCrd && kind === 'species' && (
            <div className="space-y-1.5">
              {speciesList.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-zinc-100">{item.name}</span>
                      <span className="text-[10px] text-zinc-500">
                        {item.genres.length > 0 ? item.genres.join(', ') : 'All Genres'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">
                      {item.summary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSpecies?.(item);
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                  >
                    Select
                  </button>
                </div>
              ))}
            </div>
          )}

          {!isLoadingCrd && kind === 'type' && (
            <div className="space-y-1.5">
              {types.map(({ item }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-zinc-100">{item.name}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded border ${
                            isLegacy
                              ? 'bg-amber-950/50 border-amber-800 text-amber-300'
                              : 'bg-emerald-950/40 border-emerald-900 text-emerald-300'
                          }`}
                        >
                          {isLegacy ? 'Legacy' : '2026'}
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          {item.genres.join(', ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">
                        {item.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectType?.(item, applyStats);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                    >
                      Select
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {!isLoadingCrd && kind === 'focus' && (
            <div className="space-y-1.5">
              {foci.map(({ item, hasNewer2026Version }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-zinc-100">{item.name}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded border ${
                            isLegacy
                              ? 'bg-amber-950/50 border-amber-800 text-amber-300'
                              : 'bg-emerald-950/40 border-emerald-900 text-emerald-300'
                          }`}
                        >
                          {isLegacy ? 'Legacy · Linear' : '2026'}
                        </span>
                        {hasNewer2026Version && (
                          <span className="text-[9px] text-amber-400">
                            (2026 version exists)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">
                        {item.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFocus?.(item);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                    >
                      Select
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {!isLoadingCrd && kind === 'skill' && (
            <div className="space-y-1.5">
              {skills.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-zinc-100">{item.name}</span>
                      {item.combat && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-950/50 border border-rose-900 text-rose-300">
                          Combat
                        </span>
                      )}
                      {item.tierRestricted && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/50 border border-amber-900 text-amber-300">
                          Tier-restricted
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">
                      {item.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSkill?.(item);
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                  >
                    + Add
                  </button>
                </div>
              ))}
            </div>
          )}

          {!isLoadingCrd && kind === 'ability' && (
            <div className="space-y-1.5">
              {abilities.length === 120 && (
                <div className="text-[10px] text-zinc-500 px-1">
                  Showing first 120 matches — narrow your search to see specific abilities.
                </div>
              )}
              {abilities.map(({ item, hasNewer2026Version }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                const expanded = expandedId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-zinc-100">{item.name}</span>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded border ${
                              isLegacy
                                ? 'bg-amber-950/50 border-amber-800 text-amber-300'
                                : 'bg-emerald-950/40 border-emerald-900 text-emerald-300'
                            }`}
                          >
                            {isLegacy ? 'Legacy' : '2026'}
                          </span>
                          <span className="text-[10px] text-sky-300">
                            {formatAbilityCost(item)}
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            {formatActionTimingLabel(item.actionType)}
                          </span>
                          {hasNewer2026Version && (
                            <span className="text-[9px] text-amber-400">
                              (2026 version exists)
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[11px] text-zinc-400 mt-0.5 ${
                            expanded ? '' : 'line-clamp-2'
                          }`}
                        >
                          {item.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectAbility?.(item);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                      >
                        + Add
                      </button>
                    </div>
                    <div className="flex items-center gap-3 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : item.id)}
                        className="text-zinc-500 hover:text-zinc-300"
                      >
                        {expanded ? 'Collapse' : 'Read full text'}
                      </button>
                      {item.conversionNotes && item.conversionNotes.length > 0 && (
                        <span className="text-amber-300">
                          ⚠ {item.conversionNotes.length} 2026 conversion note
                          {item.conversionNotes.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    {expanded && item.conversionNotes && item.conversionNotes.length > 0 && (
                      <div className="p-1.5 rounded bg-amber-950/30 border border-amber-900/60 text-[10px] text-amber-200 space-y-0.5">
                        {item.conversionNotes.map((n, i) => (
                          <div key={i}>• {n}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
