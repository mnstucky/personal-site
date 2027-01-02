'use client';

import { useMemo, useState } from 'react';
import {
  CatalogAbility,
  CatalogArtifact,
  CatalogCypher,
  CatalogCypherCategory,
  CatalogDescriptor,
  CatalogFocus,
  CatalogSkill,
  CatalogSpecies,
  CatalogType,
} from '../../types/cypherCatalog';
import type { GenreId, StatName } from '../../types/cypher';
import {
  formatAbilityCost,
  formatActionTimingLabel,
  formatCypherCategoryLabel,
  formatPoolBonusSummary,
  mergeCatalogEntries,
  pickCypherFormForGenre,
  rollArtifactQuirk,
} from '../../lib/cypherCatalog';
import { useArtifactCatalog } from '../hooks/useArtifactCatalog';
import { useCypherCatalog } from '../hooks/useCypherCatalog';

import { ModalShell } from './ui/ModalShell';

export type CatalogPickerKind =
  | 'descriptor'
  | 'species'
  | 'type'
  | 'focus'
  | 'skill'
  | 'ability'
  | 'cypher'
  | 'artifact';

export interface DescriptorSelectOptions {
  chosenPoolStat?: StatName;
  chosenSkill?: string;
}

export interface SpeciesSelectOptions {
  chosenSkill?: string;
}

export interface TypeSelectOptions {
  chosenEdgeStat?: StatName;
}

interface CatalogPickerModalProps {
  kind: CatalogPickerKind;
  characterGenre?: GenreId;
  defaultApplyModifiers?: boolean;
  onClose: () => void;
  onSelectDescriptor?: (
    item: CatalogDescriptor,
    applyModifiers: boolean,
    options?: DescriptorSelectOptions
  ) => void;
  onSelectSpecies?: (
    item: CatalogSpecies,
    applyModifiers: boolean,
    options?: SpeciesSelectOptions
  ) => void;
  onSelectType?: (
    item: CatalogType,
    applyProficiencies: boolean,
    options?: TypeSelectOptions
  ) => void;
  onSelectFocus?: (item: CatalogFocus) => void;
  onSelectSkill?: (item: CatalogSkill) => void;
  onSelectAbility?: (item: CatalogAbility) => void;
  onSelectCypher?: (item: CatalogCypher, options: { rollLevel: boolean }) => void;
  onSelectArtifact?: (
    item: CatalogArtifact,
    options: { rollLevel: boolean; quirk?: string }
  ) => void;
}

const TITLES: Record<CatalogPickerKind, string> = {
  descriptor: 'Browse Descriptors',
  species: 'Browse Species (2026 OG-CRD)',
  type: 'Browse Types',
  focus: 'Browse Foci',
  skill: 'Browse Skills (2026 OG-CRD)',
  ability: 'Browse Abilities',
  cypher: 'Browse Cyphers',
  artifact: 'Browse Artifacts (OG-CSRD Legacy)',
};

export function CatalogPickerModal({
  kind,
  characterGenre,
  defaultApplyModifiers = false,
  onClose,
  onSelectDescriptor,
  onSelectSpecies,
  onSelectType,
  onSelectFocus,
  onSelectSkill,
  onSelectAbility,
  onSelectCypher,
  onSelectArtifact,
}: CatalogPickerModalProps) {
  const [search, setSearch] = useState('');
  const [includeLegacy, setIncludeLegacy] = useState(false);
  const [applyStats, setApplyStats] = useState(defaultApplyModifiers);
  const [descPoolChoices, setDescPoolChoices] = useState<Record<string, StatName>>({});
  const [descSkillChoices, setDescSkillChoices] = useState<Record<string, string>>({});
  const [speciesSkillChoices, setSpeciesSkillChoices] = useState<Record<string, string>>({});
  const [typeEdgeChoices, setTypeEdgeChoices] = useState<Record<string, StatName>>({});
  const [cypherCategory, setCypherCategory] = useState<'all' | CatalogCypherCategory>('all');
  const [cypherGenrePack, setCypherGenrePack] = useState<string>('all');
  const [artifactGenrePack, setArtifactGenrePack] = useState<string>('all');
  const [artifactSubcategory, setArtifactSubcategory] = useState<string>('all');
  const [artifactQuirkRoll, setArtifactQuirkRoll] = useState<'none' | 'd10' | 'd20'>('none');
  const [showQuirkTables, setShowQuirkTables] = useState(false);
  const [rollLegacyLevel, setRollLegacyLevel] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const supportsLegacy = kind !== 'species' && kind !== 'skill' && kind !== 'artifact';
  const { crdPack, csrdPack, isLoadingCrd, isLoadingCsrd, error } =
    useCypherCatalog(supportsLegacy && includeLegacy);
  const {
    artifactPack,
    isLoading: isLoadingArtifacts,
    error: artifactError,
  } = useArtifactCatalog(kind === 'artifact');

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

  const cypherGenrePacks = useMemo(() => {
    if (kind !== 'cypher' || !includeLegacy || !csrdPack) return [];
    const set = new Set<string>();
    for (const c of csrdPack.cyphers ?? []) {
      if (c.genrePack) set.add(c.genrePack);
    }
    return [...set].sort();
  }, [kind, includeLegacy, csrdPack]);

  const cyphers = useMemo(() => {
    if (kind !== 'cypher' || !crdPack) return [];
    return mergeCatalogEntries(
      crdPack.cyphers ?? [],
      csrdPack?.cyphers ?? [],
      includeLegacy
    )
      .filter(({ item }) => {
        if (cypherCategory !== 'all' && !item.category.includes(cypherCategory)) {
          return false;
        }
        if (cypherGenrePack !== 'all') {
          if (item.sourcePack !== 'csrd_2015' || item.genrePack !== cypherGenrePack) {
            return false;
          }
        }
        if (!q) return true;
        const formText = item.genreForms
          ? Object.values(item.genreForms).join(' ').toLowerCase()
          : (item.defaultForm ?? '').toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.effect.toLowerCase().includes(q) ||
          (item.genrePack ?? '').toLowerCase().includes(q) ||
          formText.includes(q)
        );
      })
      .slice(0, 150);
  }, [kind, crdPack, csrdPack, includeLegacy, cypherCategory, cypherGenrePack, q]);

  const artifactGenrePacks = useMemo(() => {
    if (kind !== 'artifact' || !artifactPack) return [];
    const counts = new Map<string, number>();
    for (const a of artifactPack.artifacts) {
      counts.set(a.genrePack, (counts.get(a.genrePack) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [kind, artifactPack]);

  const artifactSubcategories = useMemo(() => {
    if (kind !== 'artifact' || !artifactPack) return [];
    const set = new Set<string>();
    for (const a of artifactPack.artifacts) {
      if (artifactGenrePack !== 'all' && a.genrePack !== artifactGenrePack) continue;
      if (a.subcategory) set.add(a.subcategory);
    }
    return [...set].sort();
  }, [kind, artifactPack, artifactGenrePack]);

  const artifacts = useMemo(() => {
    if (kind !== 'artifact' || !artifactPack) return [];
    return artifactPack.artifacts
      .filter((item) => {
        if (artifactGenrePack !== 'all' && item.genrePack !== artifactGenrePack) {
          return false;
        }
        if (artifactSubcategory !== 'all' && item.subcategory !== artifactSubcategory) {
          return false;
        }
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.form.toLowerCase().includes(q) ||
          item.effect.toLowerCase().includes(q) ||
          item.genrePack.toLowerCase().includes(q) ||
          (item.subcategory ?? '').toLowerCase().includes(q) ||
          item.depletion.toLowerCase().includes(q) ||
          item.sourceRef.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 150);
  }, [kind, artifactPack, artifactGenrePack, artifactSubcategory, q]);

  return (
    <ModalShell
      onClose={onClose}
      ariaLabel={TITLES[kind]}
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3"
    >
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-lg bg-zinc-900 border border-zinc-700 shadow-2xl overflow-hidden text-xs">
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
            placeholder={
              kind === 'artifact'
                ? 'Search by name, form, effect, genre, or source…'
                : 'Search by name, effect, or genre…'
            }
            className="flex-1 min-w-[200px] bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
          />
          {kind === 'artifact' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded border bg-amber-950/50 border-amber-800 text-amber-300 whitespace-nowrap">
              OG-CSRD (2015–2025)
            </span>
          )}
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
          {(kind === 'descriptor' || kind === 'type' || kind === 'species') && (
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={applyStats}
                onChange={(e) => setApplyStats(e.target.checked)}
                className="accent-violet-500"
              />
              {kind === 'descriptor'
                ? 'Also apply Pool/gear changes'
                : kind === 'species'
                  ? 'Also apply species skills & traits'
                  : 'Also merge proficiencies & wounds'}
            </label>
          )}
          {kind === 'cypher' && (
            <div className="w-full flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-800/70">
              <select
                value={cypherCategory}
                onChange={(e) =>
                  setCypherCategory(e.target.value as 'all' | CatalogCypherCategory)
                }
                aria-label="Filter cyphers by category"
                className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-500"
              >
                <option value="all">All Categories</option>
                <option value="manifest">Manifest</option>
                <option value="subtle">Subtle</option>
                <option value="power-boost">Power Boost</option>
                <option value="fantastic">Fantastic (Legacy)</option>
              </select>
              {includeLegacy && cypherGenrePacks.length > 0 && (
                <select
                  value={cypherGenrePack}
                  onChange={(e) => setCypherGenrePack(e.target.value)}
                  aria-label="Filter legacy cyphers by genre pack"
                  className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-500"
                >
                  <option value="all">All Packs (2026 + Legacy)</option>
                  {cypherGenrePacks.map((pack) => (
                    <option key={pack} value={pack}>
                      {pack} (Legacy)
                    </option>
                  ))}
                </select>
              )}
              {includeLegacy && (
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer whitespace-nowrap ml-auto">
                  <input
                    type="checkbox"
                    checked={rollLegacyLevel}
                    onChange={(e) => setRollLegacyLevel(e.target.checked)}
                    className="accent-violet-500"
                  />
                  Roll legacy level formula
                </label>
              )}
            </div>
          )}
          {kind === 'artifact' && (
            <div className="w-full flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-800/70">
              <select
                value={artifactGenrePack}
                onChange={(e) => {
                  setArtifactGenrePack(e.target.value);
                  setArtifactSubcategory('all');
                }}
                aria-label="Filter artifacts by genre"
                className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-500"
              >
                <option value="all">
                  All Genres ({artifactPack?.artifacts.length ?? 212})
                </option>
                {artifactGenrePacks.map(([pack, count]) => (
                  <option key={pack} value={pack}>
                    {pack} ({count})
                  </option>
                ))}
              </select>
              {artifactSubcategories.length > 0 && (
                <select
                  value={artifactSubcategory}
                  onChange={(e) => setArtifactSubcategory(e.target.value)}
                  aria-label="Filter artifacts by subcategory"
                  className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-500"
                >
                  <option value="all">All Subcategories</option>
                  {artifactSubcategories.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={artifactQuirkRoll}
                onChange={(e) =>
                  setArtifactQuirkRoll(e.target.value as 'none' | 'd10' | 'd20')
                }
                aria-label="Optional Fairy Tale quirk roll on add"
                className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-500"
              >
                <option value="none">No quirk</option>
                <option value="d10">Roll d10 Quirk</option>
                <option value="d20">Roll d20 Quirk</option>
              </select>
              <button
                type="button"
                onClick={() => setShowQuirkTables((v) => !v)}
                className="text-[10px] text-amber-300 hover:underline whitespace-nowrap"
              >
                {showQuirkTables ? 'Hide Quirk Tables' : 'Quirk Tables'}
              </button>
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer whitespace-nowrap ml-auto">
                <input
                  type="checkbox"
                  checked={rollLegacyLevel}
                  onChange={(e) => setRollLegacyLevel(e.target.checked)}
                  className="accent-violet-500"
                />
                Roll level formula
              </label>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {((kind === 'artifact' && isLoadingArtifacts) ||
            (kind !== 'artifact' && isLoadingCrd)) && (
            <div className="p-6 text-center text-zinc-400">Loading catalog…</div>
          )}
          {kind !== 'artifact' && error && (
            <div className="p-3 rounded border border-red-900 bg-red-950/30 text-red-300">
              {error}
            </div>
          )}
          {kind === 'artifact' && artifactError && (
            <div className="p-3 rounded border border-red-900 bg-red-950/30 text-red-300">
              {artifactError}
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
                          const chosenPoolStat =
                            item.poolBonus.kind === 'choice' && item.poolBonus.stats?.length
                              ? (descPoolChoices[item.id] ?? item.poolBonus.stats[0])
                              : undefined;
                          const chosenSkill =
                            item.skillChoices && item.skillChoices.length > 0
                              ? (descSkillChoices[item.id] ?? item.skillChoices[0])
                              : undefined;
                          onSelectDescriptor?.(item, applyStats, { chosenPoolStat, chosenSkill });
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                      >
                        Select
                      </button>
                    </div>
                    {applyStats &&
                      ((item.poolBonus.kind === 'choice' && (item.poolBonus.stats?.length ?? 0) > 1) ||
                        (item.skillChoices?.length ?? 0) > 0) && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {item.poolBonus.kind === 'choice' && (item.poolBonus.stats?.length ?? 0) > 1 && (
                            <label className="flex items-center gap-1 text-[10px] text-zinc-400">
                              Pool +2:
                              <select
                                value={descPoolChoices[item.id] ?? item.poolBonus.stats![0]}
                                onChange={(e) =>
                                  setDescPoolChoices((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value as StatName,
                                  }))
                                }
                                className="bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-[10px] text-zinc-100"
                              >
                                {item.poolBonus.stats!.map((st) => (
                                  <option key={st} value={st}>
                                    {st[0].toUpperCase() + st.slice(1)}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {item.skillChoices && item.skillChoices.length > 0 && (
                            <label className="flex items-center gap-1 text-[10px] text-zinc-400">
                              Skill:
                              <select
                                value={descSkillChoices[item.id] ?? item.skillChoices[0]}
                                onChange={(e) =>
                                  setDescSkillChoices((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                className="bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-[10px] text-zinc-100"
                              >
                                {item.skillChoices.map((sk) => (
                                  <option key={sk} value={sk}>
                                    {sk}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                      )}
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
                  className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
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
                        const chosenSkill =
                          item.skillChoice && item.skillChoice.length > 0
                            ? (speciesSkillChoices[item.id] ?? item.skillChoice[0])
                            : undefined;
                        onSelectSpecies?.(item, applyStats, { chosenSkill });
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                    >
                      Select
                    </button>
                  </div>
                  {applyStats && item.skillChoice && item.skillChoice.length > 0 && (
                    <label className="flex items-center gap-1 text-[10px] text-zinc-400 pt-1">
                      Bonus Skill:
                      <select
                        value={speciesSkillChoices[item.id] ?? item.skillChoice[0]}
                        onChange={(e) =>
                          setSpeciesSkillChoices((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className="bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-[10px] text-zinc-100"
                      >
                        {item.skillChoice.map((sk) => (
                          <option key={sk} value={sk}>
                            {sk}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              ))}
            </div>
          )}

          {!isLoadingCrd && kind === 'type' && (
            <div className="space-y-1.5">
              {types.map(({ item }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                const edgeChoices = item.edge.choiceAmount
                  ? (item.edge.choiceBetween ?? (['might', 'speed', 'intellect'] as StatName[]))
                  : [];
                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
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
                          const chosenEdgeStat =
                            edgeChoices.length > 0
                              ? (typeEdgeChoices[item.id] ?? edgeChoices[0])
                              : undefined;
                          onSelectType?.(item, applyStats, { chosenEdgeStat });
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold text-[11px] shrink-0"
                      >
                        Select
                      </button>
                    </div>
                    {applyStats && edgeChoices.length > 1 && (
                      <label className="flex items-center gap-1 text-[10px] text-zinc-400 pt-1">
                        +{item.edge.choiceAmount} Edge:
                        <select
                          value={typeEdgeChoices[item.id] ?? edgeChoices[0]}
                          onChange={(e) =>
                            setTypeEdgeChoices((prev) => ({
                              ...prev,
                              [item.id]: e.target.value as StatName,
                            }))
                          }
                          className="bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-[10px] text-zinc-100"
                        >
                          {edgeChoices.map((st) => (
                            <option key={st} value={st}>
                              {st[0].toUpperCase() + st.slice(1)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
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

          {!isLoadingCrd && kind === 'cypher' && (
            <div className="space-y-1.5">
              {cyphers.length === 150 && (
                <div className="text-[10px] text-zinc-500 px-1">
                  Showing first 150 matches — narrow your search or filter to see specific cyphers.
                </div>
              )}
              {cyphers.length === 0 && (
                <div className="p-6 text-center text-zinc-500 italic">
                  No cyphers match your filters.
                </div>
              )}
              {cyphers.map(({ item, hasNewer2026Version }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                const expanded = expandedId === item.id;
                const genreForm = pickCypherFormForGenre(item, characterGenre);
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
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            {formatCypherCategoryLabel(item.category)}
                          </span>
                          {item.nonstandard && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800/80 border border-zinc-700 text-zinc-400">
                              Nonstandard
                            </span>
                          )}
                          {item.powerTiers && item.powerTiers.length > 0 && (
                            <span className="text-[10px] text-sky-300 font-semibold">
                              Tier: {item.powerTiers.join(' / ')}
                            </span>
                          )}
                          {item.levelFormula && (
                            <span className="text-[10px] text-sky-300 font-semibold">
                              Lvl {item.levelFormula}
                            </span>
                          )}
                          {item.genrePack && (
                            <span className="text-[10px] text-zinc-500">{item.genrePack}</span>
                          )}
                          {(hasNewer2026Version || item.crdEquivalentId) && isLegacy && (
                            <span className="text-[9px] text-amber-400">
                              (2026 version exists)
                            </span>
                          )}
                        </div>
                        {genreForm && (
                          <div className="text-[10px] text-zinc-500 mt-0.5">
                            Form: {genreForm}
                          </div>
                        )}
                        <p
                          className={`text-[11px] text-zinc-400 mt-0.5 ${
                            expanded ? '' : 'line-clamp-2'
                          }`}
                        >
                          {item.effect}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCypher?.(item, { rollLevel: rollLegacyLevel });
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
                      {item.sourceRef && (
                        <span className="text-zinc-600">{item.sourceRef}</span>
                      )}
                    </div>
                    {expanded && (item.explanation || item.notes || item.genreForms) && (
                      <div className="p-2 rounded bg-zinc-900/80 border border-zinc-800 text-[10px] text-zinc-400 space-y-1">
                        {item.genreForms && Object.keys(item.genreForms).length > 0 && (
                          <div>
                            <span className="text-zinc-300 font-semibold">Genre Forms: </span>
                            {Object.entries(item.genreForms)
                              .map(([g, f]) => `${g}: ${f}`)
                              .join(' · ')}
                          </div>
                        )}
                        {item.explanation && (
                          <div>
                            <span className="text-zinc-300 font-semibold">Prompts: </span>
                            {item.explanation}
                          </div>
                        )}
                        {item.notes && (
                          <div>
                            <span className="text-zinc-300 font-semibold">Note: </span>
                            {item.notes}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!isLoadingArtifacts && kind === 'artifact' && (
            <div className="space-y-1.5">
              <div className="text-[10px] text-amber-300/80 bg-amber-950/25 border border-amber-900/50 rounded px-2 py-1">
                OG-CRD (2026) does not include an artifact catalog. Showing OG-CSRD (2015–2025 Legacy) artifacts.
              </div>
              {showQuirkTables && artifactPack && (
                <div className="p-2.5 rounded bg-zinc-950/80 border border-amber-900/50 space-y-2 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-300 uppercase tracking-wider">
                      Fairy Tale Artifact Quirks (We Are All Mad Here)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowQuirkTables(false)}
                      className="text-zinc-500 hover:text-zinc-300"
                    >
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div>
                      <div className="font-semibold text-zinc-300 mb-1">d10 Quirks</div>
                      <div className="space-y-0.5 text-zinc-400">
                        {artifactPack.quirks.d10.map((qEntry) => (
                          <div key={`d10-${qEntry.roll}`}>
                            <span className="text-amber-300 font-semibold">{qEntry.roll}.</span>{' '}
                            {qEntry.text}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="font-semibold text-zinc-300 mb-1">d20 Quirks</div>
                      <div className="space-y-0.5 text-zinc-400">
                        {artifactPack.quirks.d20.map((qEntry) => (
                          <div key={`d20-${qEntry.roll}`}>
                            <span className="text-amber-300 font-semibold">{qEntry.roll}.</span>{' '}
                            {qEntry.text}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {artifacts.length === 150 && (
                <div className="text-[10px] text-zinc-500 px-1">
                  Showing first 150 matches — narrow your search or filter to see specific artifacts.
                </div>
              )}
              {artifacts.length === 0 && (
                <div className="p-6 text-center text-zinc-500 italic">
                  No artifacts match your filters.
                </div>
              )}
              {artifacts.map((item) => {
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
                          <span className="text-[9px] px-1.5 py-0.5 rounded border bg-amber-950/50 border-amber-800 text-amber-300">
                            Legacy
                          </span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            {item.genrePack}
                          </span>
                          {item.subcategory && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800/80 border border-zinc-700 text-zinc-400">
                              {item.subcategory}
                            </span>
                          )}
                          <span className="text-[10px] text-sky-300 font-semibold">
                            Lvl {item.levelFormula}
                          </span>
                          <span className="text-[10px] text-red-400">
                            Depletion: {item.depletion}
                          </span>
                        </div>
                        {item.form && (
                          <div className="text-[10px] text-zinc-500 mt-0.5">
                            Form: {item.form}
                          </div>
                        )}
                        <p
                          className={`text-[11px] text-zinc-400 mt-0.5 ${
                            expanded ? '' : 'line-clamp-2'
                          }`}
                        >
                          {item.effect}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const quirk =
                            artifactQuirkRoll !== 'none' && artifactPack
                              ? rollArtifactQuirk(
                                  artifactPack.quirks[artifactQuirkRoll],
                                  artifactQuirkRoll
                                )
                              : undefined;
                          onSelectArtifact?.(item, { rollLevel: rollLegacyLevel, quirk });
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
                      {item.sourceRef && (
                        <span className="text-zinc-600">{item.sourceRef}</span>
                      )}
                    </div>
                    {expanded && item.notes && (
                      <div className="p-2 rounded bg-zinc-900/80 border border-zinc-800 text-[10px] text-zinc-400 space-y-1">
                        <div>
                          <span className="text-zinc-300 font-semibold">Note: </span>
                          {item.notes}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
