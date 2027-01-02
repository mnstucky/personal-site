'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CypherCharacter,
  GenreId,
  StatName,
} from '../../types/cypher';
import {
  CatalogDescriptor,
  CatalogFlavor,
  CatalogFocus,
  CatalogSpecies,
  CatalogType,
  OgCrdReferencePack,
} from '../../types/cypherCatalog';
import {
  PROFICIENCY_LABELS,
} from '../../lib/cypherRules';
import { loadOgCrdReference } from '../../lib/cypherCatalogLoader';
import {
  buildCharacterFromWizard,
  collectCharacterConversionNotes,
  findAbilityByName,
  formatAbilityCost,
  formatActionTimingLabel,
  formatPoolBonusSummary,
  getGenreReferenceEntry,
  matchesGenre,
  mergeCatalogEntries,
} from '../../lib/cypherCatalog';
import { computeCharacterSheetModifiers } from '../../lib/sheetModifiers';
import { WIZARD_INPUT_CLS as inputCls } from '../constants';
import { useCypherCatalog } from '../hooks/useCypherCatalog';
import { FocusSkillTree } from './FocusSkillTree';
import { WizardStepGenre } from './wizard/WizardStepGenre';
import { STEP_LABELS, type WizardStep } from './wizard/wizardTypes';

interface CharacterCreationWizardProps {
  onCreate: (char: CypherCharacter) => void;
  onSwitchToBlank: () => void;
}

export function CharacterCreationWizard({
  onCreate,
  onSwitchToBlank,
}: CharacterCreationWizardProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [includeLegacy, setIncludeLegacy] = useState(false);
  const [showAllGenres, setShowAllGenres] = useState(false);

  const { crdPack, csrdPack, isLoadingCrd, isLoadingCsrd, error } =
    useCypherCatalog(includeLegacy);
  const [crdRefPack, setCrdRefPack] = useState<OgCrdReferencePack | null>(null);

  useEffect(() => {
    let active = true;
    loadOgCrdReference()
      .then((pack) => {
        if (active) setCrdRefPack(pack);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  // Step 1: Identity & Genre
  const [name, setName] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [genre, setGenre] = useState<GenreId>('fantasy');
  const [background, setBackground] = useState('');

  // Step 2: Type (+ optional legacy Flavor / Superheroes Origin ability)
  const [typeSearch, setTypeSearch] = useState('');
  const [selectedType, setSelectedType] = useState<CatalogType | null>(null);
  const [selectedFlavor, setSelectedFlavor] = useState<CatalogFlavor | null>(null);
  const [chosenTypeTier1Abilities, setChosenTypeTier1Abilities] = useState<string[]>([]);
  const [superheroOriginAbility, setSuperheroOriginAbility] = useState('');

  // Step 3: Descriptor
  const [descSearch, setDescSearch] = useState('');
  const [selectedDescriptor, setSelectedDescriptor] = useState<CatalogDescriptor | null>(null);
  const [descriptorPoolChoice, setDescriptorPoolChoice] = useState<StatName>('intellect');
  const [descriptorSkillChoice, setDescriptorSkillChoice] = useState('');

  // Step 4: Species (+ optional Human 2nd Descriptor / Mutant bonus Tier 1 ability)
  const [selectedSpecies, setSelectedSpecies] = useState<CatalogSpecies | null>(null);
  const [speciesSkillChoice, setSpeciesSkillChoice] = useState('');
  const [mutantBonusAbility, setMutantBonusAbility] = useState('');
  const [secondaryDescriptor, setSecondaryDescriptor] = useState<CatalogDescriptor | null>(null);
  const [secondaryDescPoolChoice, setSecondaryDescPoolChoice] = useState<StatName>('speed');
  const [secondaryDescSkillChoice, setSecondaryDescSkillChoice] = useState('');

  // Step 5: Focus
  const [focusSearch, setFocusSearch] = useState('');
  const [selectedFocus, setSelectedFocus] = useState<CatalogFocus | null>(null);
  const [chosenFocusTier1Abilities, setChosenFocusTier1Abilities] = useState<string[]>([]);

  // Step 6: Flex Pools, Edge, Genre Skills, Background Skill, Gear
  const [edgeChoiceStat, setEdgeChoiceStat] = useState<StatName>('might');
  const [flexPool, setFlexPool] = useState<Record<StatName, number>>({
    might: 2,
    speed: 2,
    intellect: 2,
  });
  const [genreSkill1, setGenreSkill1] = useState('');
  const [genreSkill2, setGenreSkill2] = useState('');
  const [useSkillTrade, setUseSkillTrade] = useState(false);
  const [bonusGenreSkill, setBonusGenreSkill] = useState('');
  const [inabilitySkill, setInabilitySkill] = useState('');
  const [backgroundSkillName, setBackgroundSkillName] = useState('');
  const [includeStartingGear, setIncludeStartingGear] = useState(true);

  // Filtered merged lists
  const mergedTypes = useMemo(() => {
    if (!crdPack) return [];
    const list = mergeCatalogEntries(
      crdPack.types,
      csrdPack?.types ?? [],
      includeLegacy
    );
    const q = typeSearch.trim().toLowerCase();
    return list.filter(({ item }) => {
      if (!showAllGenres && !matchesGenre(item.genres, genre, includeLegacy)) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [crdPack, csrdPack, includeLegacy, showAllGenres, genre, typeSearch]);

  const mergedDescriptors = useMemo(() => {
    if (!crdPack) return [];
    const list = mergeCatalogEntries(
      crdPack.descriptors,
      csrdPack?.descriptors ?? [],
      includeLegacy
    );
    const q = descSearch.trim().toLowerCase();
    return list.filter(({ item }) => {
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        formatPoolBonusSummary(item).toLowerCase().includes(q)
      );
    });
  }, [crdPack, csrdPack, includeLegacy, descSearch]);

  const filteredSpecies = useMemo(() => {
    if (!crdPack) return [];
    return crdPack.species.filter((sp) => {
      if (showAllGenres) return true;
      return matchesGenre(sp.genres, genre, false);
    });
  }, [crdPack, showAllGenres, genre]);

  const mergedFoci = useMemo(() => {
    if (!crdPack) return [];
    const list = mergeCatalogEntries(
      crdPack.foci,
      csrdPack?.foci ?? [],
      includeLegacy
    );
    const q = focusSearch.trim().toLowerCase();
    return list.filter(({ item }) => {
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.genres.some(
          (g) =>
            g.name.toLowerCase().includes(q) ||
            (g.theme ?? '').toLowerCase().includes(q)
        )
      );
    });
  }, [crdPack, csrdPack, includeLegacy, focusSearch]);

  const totalFlexAllowed =
    (selectedType?.bonusPoolPoints ?? 6) +
    (selectedDescriptor?.poolBonus.bonusChoicePoints ?? 0) +
    (secondaryDescriptor?.poolBonus.bonusChoicePoints ?? 0);
  const totalFlexSpent = flexPool.might + flexPool.speed + flexPool.intellect;
  const flexRemaining = totalFlexAllowed - totalFlexSpent;

  const isHumanSelected = selectedSpecies?.name.toLowerCase() === 'human';
  const isMutantSelected = selectedSpecies?.name.toLowerCase() === 'mutant';

  const mutantTier1Options = useMemo(() => {
    if (!crdPack || !isMutantSelected) return [];
    const seen = new Set<string>();
    const options: Array<{ name: string; focusName: string }> = [];
    for (const fc of crdPack.foci) {
      const t1 = fc.tiers.find((t) => t.tier === 1);
      for (const ab of t1?.abilities ?? []) {
        const key = ab.name.trim().toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        options.push({ name: ab.name, focusName: fc.name });
      }
    }
    return options.sort((a, b) => a.name.localeCompare(b.name));
  }, [crdPack, isMutantSelected]);

  // Live preview of the built character (on Step 6)
  const previewCharacter = useMemo(() => {
    if (!crdPack || !selectedType || !selectedDescriptor || !selectedFocus) {
      return null;
    }
    return buildCharacterFromWizard({
      name: name.trim() || 'Unnamed Hero',
      playerName,
      genre,
      selectedType,
      selectedFlavor: selectedType.sourcePack === 'csrd_2015' ? (selectedFlavor ?? undefined) : undefined,
      selectedDescriptor,
      descriptorPoolChoice,
      descriptorSkillChoice,
      selectedSpecies: selectedSpecies ?? undefined,
      speciesSkillChoice,
      mutantBonusAbility: isMutantSelected ? mutantBonusAbility || undefined : undefined,
      secondaryDescriptor: isHumanSelected ? (secondaryDescriptor ?? undefined) : undefined,
      secondaryDescriptorPoolChoice: secondaryDescPoolChoice,
      secondaryDescriptorSkillChoice: secondaryDescSkillChoice,
      selectedFocus,
      chosenFocusTier1Abilities,
      chosenTypeTier1Abilities,
      edgeChoiceStat,
      flexPoolAllocation: flexPool,
      genreSkills: [genreSkill1, genreSkill2].filter(Boolean),
      bonusGenreSkill: useSkillTrade ? bonusGenreSkill : undefined,
      inabilitySkill: useSkillTrade ? inabilitySkill : undefined,
      backgroundSkillName: backgroundSkillName || undefined,
      superheroOriginAbility: genre === 'superheroes' ? superheroOriginAbility || undefined : undefined,
      background,
      includeStartingGear,
      crdPack,
      csrdPack,
    });
  }, [
    crdPack,
    csrdPack,
    name,
    playerName,
    genre,
    selectedType,
    selectedFlavor,
    selectedDescriptor,
    descriptorPoolChoice,
    descriptorSkillChoice,
    selectedSpecies,
    speciesSkillChoice,
    isMutantSelected,
    mutantBonusAbility,
    isHumanSelected,
    secondaryDescriptor,
    secondaryDescPoolChoice,
    secondaryDescSkillChoice,
    selectedFocus,
    chosenFocusTier1Abilities,
    chosenTypeTier1Abilities,
    edgeChoiceStat,
    flexPool,
    genreSkill1,
    genreSkill2,
    useSkillTrade,
    bonusGenreSkill,
    inabilitySkill,
    backgroundSkillName,
    superheroOriginAbility,
    background,
    includeStartingGear,
  ]);

  const previewSheetMods = useMemo(
    () =>
      previewCharacter
        ? computeCharacterSheetModifiers(previewCharacter, { crdPack, csrdPack })
        : null,
    [previewCharacter, crdPack, csrdPack]
  );

  const previewConversionNotes = useMemo(
    () => (previewCharacter ? collectCharacterConversionNotes(previewCharacter) : []),
    [previewCharacter]
  );

  const combatSkillWarnings = useMemo(() => {
    if (!crdPack) return [];
    const chosen = [genreSkill1, genreSkill2, useSkillTrade ? bonusGenreSkill : ''].filter(Boolean);
    return chosen.filter((skName) => {
      const found = crdPack.skills.find((s) => s.name.toLowerCase() === skName.toLowerCase());
      return found?.tierRestricted;
    });
  }, [crdPack, genreSkill1, genreSkill2, useSkillTrade, bonusGenreSkill]);

  const handleToggleLegacy = (checked: boolean) => {
    setIncludeLegacy(checked);
    if (!checked) {
      if (selectedType?.sourcePack === 'csrd_2015') {
        setSelectedType(null);
        setSelectedFlavor(null);
        setChosenTypeTier1Abilities([]);
      }
      if (selectedDescriptor?.sourcePack === 'csrd_2015') {
        setSelectedDescriptor(null);
        setDescriptorSkillChoice('');
      }
      if (secondaryDescriptor?.sourcePack === 'csrd_2015') {
        setSecondaryDescriptor(null);
        setSecondaryDescSkillChoice('');
      }
      if (selectedFocus?.sourcePack === 'csrd_2015') {
        setSelectedFocus(null);
        setChosenFocusTier1Abilities([]);
      }
    }
  };

  const handleSelectType = (t: CatalogType) => {
    setSelectedType(t);
    setSelectedFlavor(null);
    setChosenTypeTier1Abilities([]);
    if (t.edge.choiceBetween?.length) {
      setEdgeChoiceStat(t.edge.choiceBetween[0]);
    }
  };

  const handleSelectDescriptor = (d: CatalogDescriptor) => {
    setSelectedDescriptor(d);
    if (d.poolBonus.kind === 'choice' && d.poolBonus.stats?.length) {
      setDescriptorPoolChoice(d.poolBonus.stats[0]);
    }
    setDescriptorSkillChoice(d.skillChoices?.[0] ?? '');
  };

  const handleSelectSecondaryDescriptor = (d: CatalogDescriptor) => {
    setSecondaryDescriptor(d);
    if (d.poolBonus.kind === 'choice' && d.poolBonus.stats?.length) {
      setSecondaryDescPoolChoice(d.poolBonus.stats[0]);
    }
    setSecondaryDescSkillChoice(d.skillChoices?.[0] ?? '');
  };

  const handleSelectFocus = (f: CatalogFocus) => {
    setSelectedFocus(f);
    if (f.progressionMode === 'linear_grant') {
      setChosenFocusTier1Abilities(
        f.tiers.find((t) => t.tier === 1)?.abilities.map((a) => a.name) ?? []
      );
    } else {
      setChosenFocusTier1Abilities([]);
    }
  };

  const toggleTypeAbility = (abName: string, limit: number) => {
    setChosenTypeTier1Abilities((prev) => {
      if (prev.includes(abName)) return prev.filter((x) => x !== abName);
      if (prev.length >= limit) return prev;
      return [...prev, abName];
    });
  };

  const toggleFocusAbility = (abName: string) => {
    setChosenFocusTier1Abilities((prev) => {
      if (prev.includes(abName)) return prev.filter((x) => x !== abName);
      if (prev.length >= 2) return prev;
      return [...prev, abName];
    });
  };

  const sentencePreview = (() => {
    const descParts = [
      selectedDescriptor?.name || '___',
      isHumanSelected && secondaryDescriptor ? secondaryDescriptor.name : null,
    ].filter(Boolean);
    const sp = selectedSpecies?.name;
    const tp = selectedType?.name || '___';
    const fc = selectedFocus?.name || '___';
    return `A ${descParts.join(', ')} ${sp ? `${sp} ${tp}` : tp} who ${fc}`;
  })();

  const canProceed = (s: WizardStep): boolean => {
    if (s === 1) return true;
    if (s === 2) {
      if (!selectedType) return false;
      if (selectedType.progressionMode === 'pick_per_tier') {
        return chosenTypeTier1Abilities.length === (selectedType.pickCountTier1 ?? 4);
      }
      return true;
    }
    if (s === 3) return Boolean(selectedDescriptor);
    if (s === 4) return true; // Species is optional
    if (s === 5) {
      if (!selectedFocus) return false;
      if (selectedFocus.progressionMode === 'tree_choice') {
        return chosenFocusTier1Abilities.length === 2;
      }
      return true;
    }
    return Boolean(previewCharacter);
  };

  const handleSubmit = () => {
    if (!previewCharacter) return;
    onCreate(previewCharacter);
  };

  const findSkillByName = (skillName: string) => {
    const target = skillName.trim().toLowerCase();
    return crdPack?.skills.find((s) => s.name.trim().toLowerCase() === target);
  };

  if (isLoadingCrd) {
    return (
      <div className="p-6 text-center text-xs text-zinc-400">
        Loading 2026 Cypher SRD character options…
      </div>
    );
  }

  if (error || !crdPack) {
    return (
      <div className="p-4 rounded border border-red-900 bg-red-950/30 text-xs text-red-300 space-y-2">
        <p>{error || 'Could not load SRD catalog.'}</p>
        <button
          type="button"
          onClick={onSwitchToBlank}
          className="px-3 py-1 rounded bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
        >
          Use Blank Sheet Editor
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Top Toolbar: Source Toggle & Blank Editor Escape Hatch */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-zinc-950/70 border border-zinc-800">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeLegacy}
              onChange={(e) => handleToggleLegacy(e.target.checked)}
              className="accent-amber-500"
            />
            <span className="text-[11px] font-medium text-zinc-200">
              Include 2015–2025 Legacy Options
            </span>
            {isLoadingCsrd && (
              <span className="text-[10px] text-amber-400 animate-pulse">Loading…</span>
            )}
          </label>
          <span className="text-[10px] text-zinc-500">
            Runtime rules: <span className="text-emerald-400 font-bold">2026 Core (OG-CRD)</span>
          </span>
        </div>
        <button
          type="button"
          onClick={onSwitchToBlank}
          className="text-[11px] text-zinc-400 hover:text-zinc-100 underline underline-offset-2"
        >
          Switch to blank form editor
        </button>
      </div>

      {/* Live Sentence Preview + Step Pills */}
      <div className="space-y-2">
        <div className="px-3 py-2 rounded-lg bg-violet-950/20 border border-violet-900/60 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-violet-400 font-bold">
              Character Sentence
            </div>
            <div className="text-sm font-bold text-zinc-100">{sentencePreview}</div>
          </div>
          {selectedFlavor && selectedType?.sourcePack === 'csrd_2015' && (
            <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800 text-[10px] text-amber-200">
              Flavor: {selectedFlavor.name}
            </span>
          )}
        </div>

        <nav className="flex flex-wrap gap-1.5" aria-label="Wizard steps">
          {STEP_LABELS.map((s) => {
            const active = step === s.id;
            const completed = s.id < step && canProceed(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                  active
                    ? 'bg-violet-600 border-violet-500 text-white font-bold'
                    : completed
                      ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200 hover:border-emerald-600'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {s.id}. {s.title}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Step Content */}
      <div className="p-3 rounded-lg bg-zinc-950/50 border border-zinc-800 space-y-3">
        {/* STEP 1: GENRE & NAME */}
        {step === 1 && (
          <WizardStepGenre
            name={name}
            onNameChange={setName}
            playerName={playerName}
            onPlayerNameChange={setPlayerName}
            genre={genre}
            onGenreChange={setGenre}
            background={background}
            onBackgroundChange={setBackground}
          />
        )}

        {/* STEP 2: TYPE */}
        {step === 2 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Step 2: Choose Type ({mergedTypes.length})
              </h3>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showAllGenres}
                    onChange={(e) => setShowAllGenres(e.target.checked)}
                    className="accent-violet-500"
                  />
                  Show all genres
                </label>
                <input
                  value={typeSearch}
                  onChange={(e) => setTypeSearch(e.target.value)}
                  placeholder="Search types…"
                  className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-100 w-40"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto pr-1">
              {mergedTypes.map(({ item }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                const active = selectedType?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectType(item)}
                    className={`p-2.5 rounded-lg border text-left space-y-1 transition-colors ${
                      active
                        ? 'bg-violet-950/50 border-violet-500'
                        : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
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
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {item.genres.join(', ')}
                    </div>
                    <div className="text-[10px] text-zinc-300">
                      {isLegacy
                        ? `Base Pools M:${item.basePools.might} S:${item.basePools.speed} I:${item.basePools.intellect} (+6 flex)`
                        : `Bonus M:+${item.basePools.might} S:+${item.basePools.speed} I:+${item.basePools.intellect} · Wounds +${item.woundsBonus.minor}m/+${item.woundsBonus.moderate}mod`}
                    </div>
                    <p className="text-[10px] text-zinc-500 line-clamp-2">{item.summary}</p>
                  </button>
                );
              })}
            </div>

            {selectedType && (
              <div className="p-3 rounded border border-zinc-700 bg-zinc-900/70 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-zinc-100">
                    Selected: {selectedType.name}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    Freely use:{' '}
                    {selectedType.proficiencies
                      .map((p) => PROFICIENCY_LABELS[p])
                      .join(', ')}
                    {selectedType.customWeapons?.length
                      ? `, ${selectedType.customWeapons.join(', ')}`
                      : ''}
                  </div>
                </div>
                {selectedType.summary && (
                  <p className="text-[11px] leading-relaxed text-zinc-300">
                    {selectedType.summary}
                  </p>
                )}
                {selectedType.conversionNotes && (
                  <div className="text-[10px] text-amber-300 bg-amber-950/30 border border-amber-900/60 rounded px-2 py-1.5 space-y-0.5">
                    {selectedType.conversionNotes.map((n, i) => (
                      <div key={i}>• {n}</div>
                    ))}
                  </div>
                )}

                {selectedType.progressionMode === 'auto_scale' ? (
                  <div className="space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                      Starting Abilities (Auto-Granted)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {selectedType.startingAbilities.map((abName) => {
                        const ab = findAbilityByName(abName, 'crd_2026', crdPack, csrdPack);
                        return (
                          <div
                            key={abName}
                            className="p-2 rounded bg-zinc-950 border border-zinc-700 space-y-0.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                              <span className="font-bold text-zinc-100">{abName}</span>
                              {ab && (
                                <span className="text-[9px] text-zinc-400">
                                  {formatAbilityCost(ab)} · {formatActionTimingLabel(ab.actionType)}
                                </span>
                              )}
                            </div>
                            {ab && (
                              <p className="text-[10px] leading-relaxed text-zinc-400">
                                {ab.summary}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {/* Optional Flavor drawer for legacy Core Types */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                        Optional Flavor Swap:
                      </span>
                      <select
                        value={selectedFlavor?.id ?? ''}
                        onChange={(e) => {
                          const fl = csrdPack?.flavors.find((f) => f.id === e.target.value) ?? null;
                          setSelectedFlavor(fl);
                        }}
                        className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-100"
                      >
                        <option value="">None (Standard {selectedType.name})</option>
                        {(csrdPack?.flavors ?? []).map((fl) => (
                          <option key={fl.id} value={fl.id}>
                            {fl.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {selectedFlavor?.summary && (
                      <p className="text-[10px] leading-relaxed text-amber-200/80">
                        {selectedFlavor.summary}
                      </p>
                    )}

                    <div className="text-[10px] text-zinc-300">
                      Pick {selectedType.pickCountTier1 ?? 4} Tier 1 abilities (
                      {chosenTypeTier1Abilities.length}/{selectedType.pickCountTier1 ?? 4}{' '}
                      selected):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {(selectedType.tierAbilities?.[1] ?? []).map((abName) => {
                        const checked = chosenTypeTier1Abilities.includes(abName);
                        const ab = findAbilityByName(abName, 'csrd_2015', crdPack, csrdPack);
                        return (
                          <button
                            key={`type_${abName}`}
                            type="button"
                            onClick={() =>
                              toggleTypeAbility(abName, selectedType.pickCountTier1 ?? 4)
                            }
                            className={`p-2 rounded border text-left space-y-0.5 transition-colors ${
                              checked
                                ? 'bg-violet-600/30 border-violet-500 text-zinc-100'
                                : 'bg-zinc-950 border-zinc-700 text-zinc-300 hover:border-zinc-500'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                              <span className="font-bold">{abName}</span>
                              {ab && (
                                <span className="text-[9px] text-zinc-400">
                                  {formatAbilityCost(ab)} · {formatActionTimingLabel(ab.actionType)}
                                </span>
                              )}
                            </div>
                            {ab && (
                              <p className="text-[10px] leading-relaxed text-zinc-400">
                                {ab.summary}
                              </p>
                            )}
                          </button>
                        );
                      })}
                      {selectedFlavor?.tiers[1]?.map((abName) => {
                        const checked = chosenTypeTier1Abilities.includes(abName);
                        const ab = findAbilityByName(abName, 'csrd_2015', crdPack, csrdPack);
                        return (
                          <button
                            key={`flavor_${abName}`}
                            type="button"
                            onClick={() =>
                              toggleTypeAbility(abName, selectedType.pickCountTier1 ?? 4)
                            }
                            className={`p-2 rounded border text-left space-y-0.5 transition-colors ${
                              checked
                                ? 'bg-amber-600/30 border-amber-500 text-amber-100'
                                : 'bg-amber-950/30 border-amber-800/70 text-amber-200 hover:border-amber-600'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                              <span className="font-bold">
                                {abName} <span className="opacity-70">(Flavor)</span>
                              </span>
                              {ab && (
                                <span className="text-[9px] text-amber-300/80">
                                  {formatAbilityCost(ab)} · {formatActionTimingLabel(ab.actionType)}
                                </span>
                              )}
                            </div>
                            {ab && (
                              <p className="text-[10px] leading-relaxed text-amber-100/75">
                                {ab.summary}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {genre === 'superheroes' && (() => {
                  const originOptions =
                    getGenreReferenceEntry('superheroes', crdRefPack)?.abilitiesOrigin ?? [];
                  if (originOptions.length === 0) return null;
                  const pickedAb = superheroOriginAbility && crdPack
                    ? findAbilityByName(superheroOriginAbility, 'crd_2026', crdPack, csrdPack)
                    : undefined;
                  return (
                    <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        Superheroes Tier 1 Origin Ability (OG-CRD)
                      </div>
                      <select
                        value={superheroOriginAbility}
                        onChange={(e) => setSuperheroOriginAbility(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">Choose 1 Origin ability (optional)…</option>
                        {originOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      {pickedAb && (
                        <p className="text-[10px] text-amber-100/80 leading-relaxed bg-amber-950/30 border border-amber-900/50 rounded p-2">
                          <strong>{pickedAb.name}</strong> ({formatAbilityCost(pickedAb)} ·{' '}
                          {formatActionTimingLabel(pickedAb.actionType)}): {pickedAb.summary}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {selectedType.backgrounds && selectedType.backgrounds.length > 0 && (
                  <div className="space-y-1 pt-2 border-t border-zinc-800">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Suggested Backgrounds (click to fill)
                    </div>
                    <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                      {selectedType.backgrounds.map((bg, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setBackground(bg)}
                          className="block w-full text-left text-[10px] px-2 py-1 rounded border border-zinc-800 bg-zinc-900/60 hover:border-violet-500 text-zinc-300 transition-colors"
                        >
                          {bg}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {selectedType.equipment.length > 0 && (
                  <div className="text-[10px] text-zinc-400 pt-1 border-t border-zinc-800">
                    <strong className="text-zinc-300">Starting Equipment:</strong>{' '}
                    {selectedType.startingWeaponCount ? (
                      <span className="text-amber-300 font-semibold">
                        ({selectedType.startingWeaponCount} starting weapon
                        {selectedType.startingWeaponCount > 1 ? 's' : ''}) {' '}
                      </span>
                    ) : null}
                    {selectedType.equipment.join(', ')}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 3: DESCRIPTOR */}
        {step === 3 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Step 3: Choose Descriptor ({mergedDescriptors.length})
              </h3>
              <input
                value={descSearch}
                onChange={(e) => setDescSearch(e.target.value)}
                placeholder="Search descriptors…"
                className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-100 w-44"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto pr-1">
              {mergedDescriptors.map(({ item, hasNewer2026Version }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                const active = selectedDescriptor?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectDescriptor(item)}
                    className={`p-2.5 rounded-lg border text-left space-y-1 transition-colors ${
                      active
                        ? 'bg-violet-950/50 border-violet-500'
                        : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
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
                    </div>
                    <div className="text-[10px] font-bold text-sky-300">
                      {formatPoolBonusSummary(item)}
                    </div>
                    {hasNewer2026Version && (
                      <div className="text-[9px] text-amber-400">
                        2026 version also available above
                      </div>
                    )}
                    <p className="text-[10px] text-zinc-500 line-clamp-2">
                      {item.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {selectedDescriptor && (
              <div className="p-2.5 rounded border border-zinc-700 bg-zinc-900/70 space-y-2">
                <div className="font-bold text-zinc-100">
                  Selected: {selectedDescriptor.name} —{' '}
                  <span className="text-sky-300">
                    {formatPoolBonusSummary(selectedDescriptor)}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  {selectedDescriptor.description}
                </p>

                {selectedDescriptor.poolBonus.kind === 'choice' &&
                  selectedDescriptor.poolBonus.stats && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase text-zinc-400">
                        Pick +{selectedDescriptor.poolBonus.amount ?? 2} Pool:
                      </span>
                      {selectedDescriptor.poolBonus.stats.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setDescriptorPoolChoice(st)}
                          className={`px-2 py-0.5 rounded border capitalize text-[11px] ${
                            descriptorPoolChoice === st
                              ? 'bg-sky-600 border-sky-500 text-white font-bold'
                              : 'bg-zinc-950 border-zinc-700 text-zinc-300'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  )}

                {selectedDescriptor.skillChoices &&
                  selectedDescriptor.skillChoices.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] uppercase text-zinc-400">
                        Pick 1 Trained Skill:
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {selectedDescriptor.skillChoices.map((sk) => {
                          const info = findSkillByName(sk);
                          const selected = descriptorSkillChoice === sk;
                          return (
                            <button
                              key={sk}
                              type="button"
                              onClick={() => setDescriptorSkillChoice(sk)}
                              className={`p-2 rounded border text-left space-y-0.5 transition-colors ${
                                selected
                                  ? 'bg-violet-600/30 border-violet-500 text-zinc-100'
                                  : 'bg-zinc-950 border-zinc-700 text-zinc-300 hover:border-zinc-500'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                <span className="font-bold">{sk}</span>
                                <span className="flex items-center gap-1">
                                  {info?.combat && (
                                    <span className="text-[9px] px-1 py-0.5 rounded bg-rose-950/50 border border-rose-900 text-rose-300">
                                      Combat
                                    </span>
                                  )}
                                  {info?.tierRestricted && (
                                    <span className="text-[9px] px-1 py-0.5 rounded bg-amber-950/50 border border-amber-900 text-amber-300">
                                      Tier-restr.
                                    </span>
                                  )}
                                </span>
                              </div>
                              <p className="text-[10px] leading-relaxed text-zinc-400">
                                {info
                                  ? info.description
                                  : sk.toLowerCase() === 'similar'
                                    ? 'Choose another similar skill with your GM.'
                                    : 'No catalog description available.'}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {selectedDescriptor.sourcePack === 'csrd_2015' && (
                  <div className="space-y-1.5 text-[10px]">
                    {selectedDescriptor.skills && selectedDescriptor.skills.length > 0 && (
                      <div className="text-emerald-300">
                        <strong>Skills:</strong> {selectedDescriptor.skills.join(' ')}
                      </div>
                    )}
                    {selectedDescriptor.inabilities &&
                      selectedDescriptor.inabilities.length > 0 && (
                        <div className="text-rose-300">
                          <strong>Inabilities:</strong>{' '}
                          {selectedDescriptor.inabilities.join(' ')}
                        </div>
                      )}
                    {selectedDescriptor.traits && selectedDescriptor.traits.length > 0 && (
                      <div className="text-zinc-300 space-y-0.5">
                        {selectedDescriptor.traits.map((tr, i) => (
                          <div key={i}>
                            <strong className="text-zinc-200">{tr.label}:</strong> {tr.text}
                          </div>
                        ))}
                      </div>
                    )}
                    {selectedDescriptor.equipment && selectedDescriptor.equipment.length > 0 && (
                      <div className="text-zinc-400">
                        <strong className="text-zinc-300">Additional Equipment:</strong>{' '}
                        {selectedDescriptor.equipment.join(' ')}
                      </div>
                    )}
                    {selectedDescriptor.conversionNotes && (
                      <div className="text-amber-300 bg-amber-950/30 border border-amber-900/60 rounded px-2 py-1.5 space-y-0.5">
                        {selectedDescriptor.conversionNotes.map((n, i) => (
                          <div key={i}>• {n}</div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 4: SPECIES */}
        {step === 4 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Step 4: Choose Species (Optional, 2026 OG-CRD)
              </h3>
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAllGenres}
                  onChange={(e) => setShowAllGenres(e.target.checked)}
                  className="accent-violet-500"
                />
                Show all genres
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedSpecies(null);
                  setSecondaryDescriptor(null);
                }}
                className={`p-2.5 rounded-lg border text-left space-y-1 transition-colors ${
                  selectedSpecies === null
                    ? 'bg-violet-950/50 border-violet-500'
                    : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <div className="font-bold text-zinc-100">None / Skip Species</div>
                <div className="text-[10px] text-zinc-500">
                  Standard genre without a separate Species slot (e.g., Real World).
                </div>
              </button>

              {filteredSpecies.map((sp) => {
                const active = selectedSpecies?.id === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => {
                      setSelectedSpecies(sp);
                      setSpeciesSkillChoice(sp.skillChoice?.[0] ?? '');
                      if (sp.name.toLowerCase() !== 'human') {
                        setSecondaryDescriptor(null);
                      }
                    }}
                    className={`p-2.5 rounded-lg border text-left space-y-1 transition-colors ${
                      active
                        ? 'bg-violet-950/50 border-violet-500'
                        : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-zinc-100">{sp.name}</span>
                      <span className="text-[9px] text-zinc-400">
                        {sp.genres.length > 0 ? sp.genres.join(', ') : 'All Genres'}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-400 line-clamp-2">{sp.summary}</p>
                  </button>
                );
              })}
            </div>

            {selectedSpecies && (
              <div className="p-3 rounded border border-zinc-700 bg-zinc-900/70 space-y-2">
                <div className="font-bold text-zinc-100">{selectedSpecies.name}</div>
                <p className="text-[11px] leading-relaxed text-zinc-300">
                  {selectedSpecies.summary}
                </p>
                <div className="flex flex-wrap gap-2 text-[10px]">
                  {selectedSpecies.skill && (
                    <span className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-emerald-300">
                      Skill: {selectedSpecies.skill}
                      {selectedSpecies.skillQualifier
                        ? ` (${selectedSpecies.skillQualifier})`
                        : ''}
                    </span>
                  )}
                  {selectedSpecies.damage && (
                    <span className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-orange-300">
                      Attack Training: {selectedSpecies.damage}
                    </span>
                  )}
                  {selectedSpecies.resistance && (
                    <span className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-sky-300">
                      Resistance: {selectedSpecies.resistance}
                    </span>
                  )}
                  {selectedSpecies.extraMinorWounds ? (
                    <span className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-rose-300">
                      +{selectedSpecies.extraMinorWounds} Minor Wound
                    </span>
                  ) : null}
                  {selectedSpecies.noGmiDefense && (
                    <span className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-amber-300">
                      No-GMI Defense: {selectedSpecies.noGmiDefense}
                    </span>
                  )}
                </div>
                {selectedSpecies.benefits.length > 0 && (
                  <div className="text-[10px] text-zinc-300 space-y-0.5">
                    {selectedSpecies.benefits.map((b, i) => (
                      <div key={i}>• {b}</div>
                    ))}
                  </div>
                )}

                {selectedSpecies.skillChoice && selectedSpecies.skillChoice.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] uppercase text-zinc-400">
                      Pick 1 Species Skill:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {selectedSpecies.skillChoice.map((sk) => {
                        const info = findSkillByName(sk);
                        const selected = speciesSkillChoice === sk;
                        return (
                          <button
                            key={sk}
                            type="button"
                            onClick={() => setSpeciesSkillChoice(sk)}
                            className={`p-2 rounded border text-left space-y-0.5 transition-colors ${
                              selected
                                ? 'bg-violet-600/30 border-violet-500 text-zinc-100'
                                : 'bg-zinc-950 border-zinc-700 text-zinc-300 hover:border-zinc-500'
                            }`}
                          >
                            <div className="font-bold text-[11px]">{sk}</div>
                            {info && (
                              <p className="text-[10px] leading-relaxed text-zinc-400">
                                {info.description}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isMutantSelected && (
                  <div className="pt-2 border-t border-zinc-800 space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-violet-300 font-bold">
                      Mutant Benefit: Choose a Bonus Tier 1 Focus Ability (Optional)
                    </div>
                    <select
                      value={mutantBonusAbility}
                      onChange={(e) => setMutantBonusAbility(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">None selected (pick any Tier 1 Focus ability)</option>
                      {mutantTier1Options.map((opt) => (
                        <option key={opt.name} value={opt.name}>
                          {opt.name.replace(/-v\d+$/i, '')} — ({opt.focusName})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {isHumanSelected && (
                  <div className="pt-2 border-t border-zinc-800 space-y-2">
                    <div className="text-[10px] uppercase tracking-wider text-violet-300 font-bold">
                      Human Benefit: Choose a Second Descriptor (Optional)
                    </div>
                    <select
                      value={secondaryDescriptor?.id ?? ''}
                      onChange={(e) => {
                        const found = mergedDescriptors.find(
                          (m) => m.item.id === e.target.value
                        )?.item;
                        if (found) handleSelectSecondaryDescriptor(found);
                        else setSecondaryDescriptor(null);
                      }}
                      className={inputCls}
                    >
                      <option value="">None selected</option>
                      {mergedDescriptors.map(({ item }) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({formatPoolBonusSummary(item)})
                          {item.sourcePack === 'csrd_2015' ? ' [Legacy]' : ''}
                        </option>
                      ))}
                    </select>
                    {secondaryDescriptor && (
                      <div className="space-y-2">
                        <p className="text-[11px] leading-relaxed text-zinc-300">
                          {secondaryDescriptor.description}
                        </p>
                        {secondaryDescriptor.poolBonus.kind === 'choice' &&
                          secondaryDescriptor.poolBonus.stats && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[10px] uppercase text-zinc-400">
                                Pick +{secondaryDescriptor.poolBonus.amount ?? 2} Pool:
                              </span>
                              {secondaryDescriptor.poolBonus.stats.map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setSecondaryDescPoolChoice(st)}
                                  className={`px-2 py-0.5 rounded border capitalize text-[10px] ${
                                    secondaryDescPoolChoice === st
                                      ? 'bg-sky-600 border-sky-500 text-white font-bold'
                                      : 'bg-zinc-950 border-zinc-700 text-zinc-300'
                                  }`}
                                >
                                  +2 {st}
                                </button>
                              ))}
                            </div>
                          )}
                        {secondaryDescriptor.skillChoices &&
                          secondaryDescriptor.skillChoices.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[10px] uppercase text-zinc-400">
                                Pick 1 Trained Skill:
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {secondaryDescriptor.skillChoices.map((sk) => {
                                  const info = findSkillByName(sk);
                                  const selected = secondaryDescSkillChoice === sk;
                                  return (
                                    <button
                                      key={sk}
                                      type="button"
                                      onClick={() => setSecondaryDescSkillChoice(sk)}
                                      className={`p-2 rounded border text-left space-y-0.5 transition-colors ${
                                        selected
                                          ? 'bg-violet-600/30 border-violet-500 text-zinc-100'
                                          : 'bg-zinc-950 border-zinc-700 text-zinc-300 hover:border-zinc-500'
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                        <span className="font-bold">{sk}</span>
                                        <span className="flex items-center gap-1">
                                          {info?.combat && (
                                            <span className="text-[9px] px-1 py-0.5 rounded bg-rose-950/50 border border-rose-900 text-rose-300">
                                              Combat
                                            </span>
                                          )}
                                          {info?.tierRestricted && (
                                            <span className="text-[9px] px-1 py-0.5 rounded bg-amber-950/50 border border-amber-900 text-amber-300">
                                              Tier-restr.
                                            </span>
                                          )}
                                        </span>
                                      </div>
                                      <p className="text-[10px] leading-relaxed text-zinc-400">
                                        {info
                                          ? info.description
                                          : sk.toLowerCase() === 'similar'
                                            ? 'Choose another similar skill with your GM.'
                                            : 'No catalog description available.'}
                                      </p>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        {secondaryDescriptor.sourcePack === 'csrd_2015' && (
                          <div className="space-y-1 text-[10px]">
                            {secondaryDescriptor.skills && secondaryDescriptor.skills.length > 0 && (
                              <div className="text-emerald-300">
                                <strong>Skills:</strong> {secondaryDescriptor.skills.join(' ')}
                              </div>
                            )}
                            {secondaryDescriptor.inabilities &&
                              secondaryDescriptor.inabilities.length > 0 && (
                                <div className="text-rose-300">
                                  <strong>Inabilities:</strong>{' '}
                                  {secondaryDescriptor.inabilities.join(' ')}
                                </div>
                              )}
                            {secondaryDescriptor.traits && secondaryDescriptor.traits.length > 0 && (
                              <div className="text-zinc-300 space-y-0.5">
                                {secondaryDescriptor.traits.map((tr, i) => (
                                  <div key={i}>
                                    <strong className="text-zinc-200">{tr.label}:</strong>{' '}
                                    {tr.text}
                                  </div>
                                ))}
                              </div>
                            )}
                            {secondaryDescriptor.equipment &&
                              secondaryDescriptor.equipment.length > 0 && (
                                <div className="text-zinc-400">
                                  <strong className="text-zinc-300">Additional Equipment:</strong>{' '}
                                  {secondaryDescriptor.equipment.join(' ')}
                                </div>
                              )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 5: FOCUS */}
        {step === 5 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Step 5: Choose Focus ({mergedFoci.length})
              </h3>
              <input
                value={focusSearch}
                onChange={(e) => setFocusSearch(e.target.value)}
                placeholder="Search foci…"
                className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-100 w-44"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
              {mergedFoci.map(({ item, hasNewer2026Version }) => {
                const isLegacy = item.sourcePack === 'csrd_2015';
                const active = selectedFocus?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectFocus(item)}
                    className={`p-2.5 rounded-lg border text-left space-y-1 transition-colors ${
                      active
                        ? 'bg-violet-950/50 border-violet-500'
                        : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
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
                    </div>
                    {hasNewer2026Version && (
                      <div className="text-[9px] text-amber-400">
                        2026 version also available above
                      </div>
                    )}
                    <p className="text-[10px] text-zinc-500 line-clamp-2">{item.summary}</p>
                  </button>
                );
              })}
            </div>

            {selectedFocus && (
              <div className="p-3 rounded border border-zinc-700 bg-zinc-900/70 space-y-2.5">
                <div>
                  <div className="font-bold text-zinc-100">{selectedFocus.name}</div>
                  <p className="text-[11px] leading-relaxed text-zinc-300 mt-0.5">
                    {selectedFocus.summary}
                  </p>
                </div>

                {selectedFocus.conversionNotes && selectedFocus.conversionNotes.length > 0 && (
                  <div className="text-[10px] text-amber-300 bg-amber-950/30 border border-amber-900/60 rounded px-2 py-1.5 space-y-0.5">
                    {selectedFocus.conversionNotes.map((n, i) => (
                      <div key={i}>• {n}</div>
                    ))}
                  </div>
                )}

                {selectedFocus.progressionMode === 'tree_choice' ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
                        Tier 1 — Pick 2 Starting Focus Abilities ({chosenFocusTier1Abilities.length}
                        /2)
                      </div>
                      {chosenFocusTier1Abilities.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                          {chosenFocusTier1Abilities.map((name) => (
                            <span
                              key={name}
                              className="px-1.5 py-0.5 rounded bg-violet-950/60 border border-violet-500/70 text-violet-200 font-medium"
                            >
                              ✓ {name.replace(/-v\d+$/i, '')}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <FocusSkillTree
                      focus={selectedFocus}
                      ownedFocusAbilityNames={[]}
                      typeGrantedAbilityNames={
                        selectedType
                          ? selectedType.progressionMode === 'auto_scale'
                            ? selectedType.startingAbilities
                            : chosenTypeTier1Abilities
                          : []
                      }
                      maxSelectableTier={1}
                      crdPack={crdPack}
                      csrdPack={csrdPack}
                      mode="pick_tier1"
                      selectedNames={chosenFocusTier1Abilities}
                      maxSelections={2}
                      onToggleSelect={toggleFocusAbility}
                      compact
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                      Legacy Linear Focus — Tier 1 Auto-Granted (Full Tiers 1–6 Roadmap Below):
                    </div>
                    <FocusSkillTree
                      focus={selectedFocus}
                      ownedFocusAbilityNames={chosenFocusTier1Abilities}
                      typeGrantedAbilityNames={
                        selectedType
                          ? selectedType.progressionMode === 'auto_scale'
                            ? selectedType.startingAbilities
                            : chosenTypeTier1Abilities
                          : []
                      }
                      maxSelectableTier={1}
                      crdPack={crdPack}
                      csrdPack={csrdPack}
                      mode="view"
                      compact
                    />
                  </div>
                )}

                {selectedFocus.equipment.length > 0 && (
                  <div className="text-[10px] text-zinc-400 pt-1 border-t border-zinc-800">
                    <strong className="text-zinc-300">Additional Equipment:</strong>{' '}
                    {selectedFocus.equipment.join(', ')}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 6: SKILLS, POOLS & REVIEW */}
        {step === 6 && (
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Step 6: Allocate Pools, Genre Skills & Review (2026 Rules)
            </h3>

            {!previewCharacter ? (
              <div className="p-3 rounded border border-amber-800 bg-amber-950/30 text-amber-200 text-xs">
                Select a Type, Descriptor, and Focus in the previous steps to preview and
                create your character.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Flex Pool Points */}
                  <div className="p-2.5 rounded border border-zinc-800 bg-zinc-900/60 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Flex Pool Points
                      </span>
                      <span
                        className={`text-[10px] font-bold ${
                          flexRemaining === 0
                            ? 'text-emerald-400'
                            : flexRemaining < 0
                              ? 'text-red-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {flexRemaining} remaining of {totalFlexAllowed}
                      </span>
                    </div>
                    {(['might', 'speed', 'intellect'] as StatName[]).map((st) => {
                      const effStat = previewSheetMods?.stats[st];
                      const effectiveMax = effStat?.effectiveMaxPool ?? previewCharacter.stats[st].maxPool;
                      const poolBonus = effStat?.poolBonus ?? 0;
                      return (
                        <div key={st} className="flex items-center justify-between gap-2">
                          <span className="capitalize text-zinc-300 w-20">{st}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setFlexPool((prev) => ({
                                  ...prev,
                                  [st]: Math.max(0, prev[st] - 1),
                                }))
                              }
                              className="w-6 h-6 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                            >
                              −
                            </button>
                            <span className="w-6 text-center font-bold">{flexPool[st]}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setFlexPool((prev) => ({ ...prev, [st]: prev[st] + 1 }))
                              }
                              className="w-6 h-6 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                            >
                              +
                            </button>
                          </div>
                          <span
                            className="text-zinc-400 text-[11px] w-32 text-right"
                            title={
                              poolBonus > 0 && effStat
                                ? `Base ${effStat.baseMaxPool} + ${effStat.poolSources.map((s) => s.label).join(', ')}`
                                : undefined
                            }
                          >
                            Total: <strong className="text-zinc-100">{effectiveMax}</strong>
                            {poolBonus > 0 && (
                              <span className="ml-1 text-[9px] text-violet-300 font-semibold">
                                (+{poolBonus})
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })}

                    {selectedType?.edge.choiceAmount ? (
                      <div className="pt-2 border-t border-zinc-800 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-zinc-400">
                          +{selectedType.edge.choiceAmount} Edge in:
                        </span>
                        {(selectedType.edge.choiceBetween ?? ['might', 'speed', 'intellect']).map(
                          (st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setEdgeChoiceStat(st)}
                              className={`px-2 py-0.5 rounded border capitalize text-[10px] ${
                                edgeChoiceStat === st
                                  ? 'bg-violet-600 border-violet-500 text-white font-bold'
                                  : 'bg-zinc-950 border-zinc-700 text-zinc-300'
                              }`}
                            >
                              {st}
                            </button>
                          )
                        )}
                      </div>
                    ) : null}
                  </div>

                  {/* Genre Skills */}
                  <div className="p-2.5 rounded border border-zinc-800 bg-zinc-900/60 space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      2026 Core Character Genre Skills (Pick 2)
                    </div>
                    <datalist id="og-crd-skills-list">
                      {crdPack.skills.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                    <input
                      list="og-crd-skills-list"
                      value={genreSkill1}
                      onChange={(e) => setGenreSkill1(e.target.value)}
                      placeholder="Genre skill 1 (e.g. Athletics)"
                      className={inputCls}
                    />
                    <input
                      list="og-crd-skills-list"
                      value={genreSkill2}
                      onChange={(e) => setGenreSkill2(e.target.value)}
                      placeholder="Genre skill 2 (e.g. Perception)"
                      className={inputCls}
                    />
                    <label className="flex items-center gap-2 text-[11px] text-zinc-400 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={useSkillTrade}
                        onChange={(e) => setUseSkillTrade(e.target.checked)}
                        className="accent-violet-500"
                      />
                      Take optional 3rd genre skill in exchange for an inability
                    </label>
                    {useSkillTrade && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          list="og-crd-skills-list"
                          value={bonusGenreSkill}
                          onChange={(e) => setBonusGenreSkill(e.target.value)}
                          placeholder="3rd trained skill"
                          className={inputCls}
                        />
                        <input
                          list="og-crd-skills-list"
                          value={inabilitySkill}
                          onChange={(e) => setInabilitySkill(e.target.value)}
                          placeholder="Inability"
                          className={inputCls}
                        />
                      </div>
                    )}
                    {combatSkillWarnings.length > 0 && (
                      <div className="text-[10px] text-amber-300 bg-amber-950/30 border border-amber-900/60 rounded px-2 py-1">
                        ⚠ 2026 Tier Restriction: {combatSkillWarnings.join(', ')} normally
                        requires Tier 2+ (unless granted by Type/Focus or GM override).
                      </div>
                    )}
                    {(() => {
                      const candidateBgSkills = [
                        genreSkill1,
                        genreSkill2,
                        useSkillTrade ? bonusGenreSkill : '',
                        descriptorSkillChoice,
                        secondaryDescSkillChoice,
                        selectedSpecies?.skill ?? '',
                        speciesSkillChoice,
                      ]
                        .map((s) => s.trim())
                        .filter(Boolean);
                      const uniqueBgSkills = [...new Set(candidateBgSkills)];
                      if (uniqueBgSkills.length === 0) return null;
                      return (
                        <label className="block space-y-1 pt-1">
                          <span className="text-[10px] uppercase tracking-wider text-zinc-400">
                            Background Skill (OG-CRD Core Character)
                          </span>
                          <select
                            value={backgroundSkillName}
                            onChange={(e) => setBackgroundSkillName(e.target.value)}
                            className={inputCls}
                          >
                            <option value="">None selected…</option>
                            {uniqueBgSkills.map((sk) => (
                              <option key={sk} value={sk}>
                                {sk}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })()}
                    <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={includeStartingGear}
                        onChange={(e) => setIncludeStartingGear(e.target.checked)}
                        className="accent-violet-500"
                      />
                      Include Type / Focus / Descriptor starting equipment (
                      {(selectedType?.equipment.length ?? 0) +
                        (selectedFocus?.equipment.length ?? 0) +
                        (selectedDescriptor?.equipment?.length ?? 0)}{' '}
                      items)
                    </label>
                    {includeStartingGear && previewCharacter && (
                      <div className="text-[10px] text-zinc-500 pl-5">
                        Auto-sorted: {previewCharacter.inventory.weapons.length} weapon
                        {previewCharacter.inventory.weapons.length === 1 ? '' : 's'},{' '}
                        {previewCharacter.inventory.armor.length} armor,{' '}
                        {previewCharacter.inventory.shields.length} shield
                        {previewCharacter.inventory.shields.length === 1 ? '' : 's'},{' '}
                        {previewCharacter.inventory.gear.length} gear
                      </div>
                    )}
                  </div>
                </div>

                {/* Live 2026 Sheet Summary */}
                <div className="p-3 rounded-lg border border-zinc-700 bg-zinc-900/60 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-zinc-100">
                      {previewCharacter.name} — {sentencePreview}
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px]">
                      <span
                        className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-rose-300"
                        title={
                          previewSheetMods
                            ? [
                                ...previewSheetMods.wounds.minor.baseBreakdown,
                                ...previewSheetMods.wounds.minor.bonusSources,
                                ...previewSheetMods.wounds.moderate.baseBreakdown,
                                ...previewSheetMods.wounds.moderate.bonusSources,
                                ...previewSheetMods.wounds.major.bonusSources,
                              ]
                                .map((s) => s.label)
                                .join(', ') || undefined
                            : undefined
                        }
                      >
                        Wounds:{' '}
                        {previewSheetMods?.wounds.minor.effectiveMax ??
                          previewCharacter.wounds.minor.max}
                        m /{' '}
                        {previewSheetMods?.wounds.moderate.effectiveMax ??
                          previewCharacter.wounds.moderate.max}
                        mod /{' '}
                        {previewSheetMods?.wounds.major.effectiveMax ??
                          previewCharacter.wounds.major.max}
                        maj
                      </span>
                      {(() => {
                        const effRecBonus = previewSheetMods?.recoveries.effectiveBonus ?? 0;
                        const totalRec = previewCharacter.tier + effRecBonus;
                        const recSources = [
                          ...(previewSheetMods?.recoveries.baseBreakdown ?? []),
                          ...(previewSheetMods?.recoveries.bonusSources ?? []),
                        ];
                        return (
                          <span
                            className={`px-2 py-0.5 rounded border ${
                              effRecBonus > 0
                                ? 'bg-emerald-950/50 border-emerald-700/70 text-emerald-200 font-semibold'
                                : 'bg-zinc-950 border-zinc-700 text-zinc-300'
                            }`}
                            title={
                              recSources.length > 0
                                ? `Tier ${previewCharacter.tier} + ${recSources.map((s) => s.label).join(', ')}`
                                : undefined
                            }
                          >
                            Recovery: 1d6 + {totalRec}
                            {effRecBonus !== 0
                              ? ` (${effRecBonus > 0 ? `+${effRecBonus}` : effRecBonus})`
                              : ''}
                          </span>
                        );
                      })()}
                      <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-zinc-300">
                        Cyphers:{' '}
                        {previewSheetMods?.cypherLimit.effectiveLimit ??
                          previewCharacter.cypherLimit}
                        {previewSheetMods && previewSheetMods.cypherLimit.conditionalExtra > 0
                          ? ` + ${previewSheetMods.cypherLimit.conditionalExtra}`
                          : ''}
                      </span>
                    </div>
                  </div>
                  {previewSheetMods &&
                    (previewSheetMods.recoveries.bonusSources.length > 0 ||
                      previewSheetMods.recoveries.baseBreakdown.length > 0 ||
                      previewSheetMods.recoveries.perStatExtra.might.amount > 0 ||
                      previewSheetMods.recoveries.perStatExtra.speed.amount > 0 ||
                      previewSheetMods.recoveries.perStatExtra.intellect.amount > 0 ||
                      previewSheetMods.resistances.length > 0 ||
                      previewSheetMods.noGmiOnNaturalOne.length > 0 ||
                      previewSheetMods.wounds.minor.bonusMax > 0 ||
                      previewSheetMods.wounds.moderate.bonusMax > 0 ||
                      previewSheetMods.wounds.major.bonusMax > 0) && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {[
                          ...previewSheetMods.recoveries.baseBreakdown,
                          ...previewSheetMods.recoveries.bonusSources,
                        ].map((src, idx) => (
                          <span
                            key={`wiz-rec-${src.sourceId}-${idx}`}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-700/70 text-emerald-200"
                          >
                            Recovery: {src.label}
                          </span>
                        ))}
                        {(['might', 'speed', 'intellect'] as StatName[]).map((st) =>
                          previewSheetMods.recoveries.perStatExtra[st].sources.map((src, idx) => (
                            <span
                              key={`wiz-recstat-${st}-${src.sourceId}-${idx}`}
                              className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950/40 border border-emerald-800/60 text-emerald-300"
                            >
                              Recovery: {src.label}
                            </span>
                          ))
                        )}
                        {previewSheetMods.wounds.minor.bonusSources.map((src, idx) => (
                          <span
                            key={`wiz-wm-${src.sourceId}-${idx}`}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/50 border border-violet-700/70 text-violet-200"
                          >
                            +{src.value} Minor Wound ({src.sourceName})
                          </span>
                        ))}
                        {previewSheetMods.wounds.moderate.bonusSources.map((src, idx) => (
                          <span
                            key={`wiz-wmod-${src.sourceId}-${idx}`}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/50 border border-violet-700/70 text-violet-200"
                          >
                            +{src.value} Moderate Wound ({src.sourceName})
                          </span>
                        ))}
                        {previewSheetMods.wounds.major.bonusSources.map((src, idx) => (
                          <span
                            key={`wiz-wmaj-${src.sourceId}-${idx}`}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/50 border border-violet-700/70 text-violet-200"
                          >
                            +{src.value} Major Wound ({src.sourceName})
                          </span>
                        ))}
                        {previewSheetMods.resistances.map((r, idx) => (
                          <span
                            key={`wiz-res-${r.sourceId}-${idx}`}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/40 border border-sky-800/60 text-sky-200"
                          >
                            {r.label}
                            {r.detail ? ` · ${r.detail}` : ''}
                          </span>
                        ))}
                        {previewSheetMods.noGmiOnNaturalOne.map((r, idx) => (
                          <span
                            key={`wiz-nogmi-${r.sourceId}-${idx}`}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/40 border border-amber-800/60 text-amber-200"
                          >
                            {r.label}
                          </span>
                        ))}
                      </div>
                    )}
                  <div className="text-[10px] text-zinc-400">
                    <strong>Proficiencies:</strong>{' '}
                    {[
                      ...(previewSheetMods?.proficiencies.effective ??
                        previewCharacter.proficiencies
                      ).map((p) => PROFICIENCY_LABELS[p]),
                      ...(previewSheetMods?.proficiencies.customWeapons ?? []).map(
                        (cw) => `${cw.label} (${cw.sourceName})`
                      ),
                    ].join(', ')}
                  </div>
                  {previewCharacter.skills.length > 0 && (
                    <div className="text-[10px] text-zinc-400">
                      <strong>Skills ({previewCharacter.skills.length}):</strong>{' '}
                      {previewCharacter.skills
                        .map((s) => `${s.name}${s.level === 'inability' ? ' (Inability)' : ''}`)
                        .join(', ')}
                    </div>
                  )}
                  <div className="space-y-1.5 pt-1 border-t border-zinc-800">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                      Abilities You&apos;ll Get ({previewCharacter.abilities.length})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {previewCharacter.abilities.map((ab) => {
                        const abBadges = previewSheetMods?.abilityBadges[ab.id] ?? [];
                        return (
                          <div
                            key={ab.id}
                            className={`p-2 rounded border space-y-0.5 ${
                              ab.sourcePack === 'csrd_2015'
                                ? 'bg-amber-950/25 border-amber-800/70'
                                : 'bg-zinc-950 border-zinc-700'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                              <span className="font-bold text-zinc-100">
                                {ab.name}
                                {ab.grantedBy && (
                                  <span className="ml-1.5 text-[9px] font-normal uppercase text-zinc-500">
                                    {ab.grantedBy}
                                  </span>
                                )}
                              </span>
                              <span className="text-[9px] text-zinc-400">
                                {ab.cost && ab.cost.amount > 0
                                  ? `${ab.cost.amount}${ab.cost.scalable ? '+' : ''} ${ab.cost.stat.slice(0, 3).toUpperCase()} · `
                                  : 'Passive / 0 · '}
                                {formatActionTimingLabel(ab.actionTiming)}
                              </span>
                            </div>
                            {abBadges.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {abBadges.map((b) => (
                                  <span
                                    key={b}
                                    className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/50 border border-sky-700/60 text-sky-200"
                                  >
                                    Sheet · {b}
                                  </span>
                                ))}
                              </div>
                            )}
                            <p className="text-[10px] leading-relaxed text-zinc-400">
                              {ab.description}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {previewConversionNotes.length > 0 && (
                    <div className="text-[10px] text-amber-200 bg-amber-950/30 border border-amber-800/70 rounded p-2 space-y-0.5">
                      <div className="font-bold uppercase tracking-wider text-amber-300">
                        Converted → 2026 Summary ({previewConversionNotes.length})
                      </div>
                      {previewConversionNotes.map((n, i) => (
                        <div key={i}>• {n}</div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Navigation Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setStep((prev) => (prev > 1 ? ((prev - 1) as WizardStep) : prev))}
          disabled={step === 1}
          className="px-3 py-1.5 rounded-md border border-zinc-700 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          ← Back
        </button>

        <div className="text-[10px] text-zinc-600 text-center">
          SRD data under Cypher Open License via OG-CRD (v{crdPack.version})
          {csrdPack ? ` & OG-CSRD (v${csrdPack.version})` : ''}
        </div>

        {step < 6 ? (
          <button
            type="button"
            onClick={() => setStep((prev) => ((prev + 1) as WizardStep))}
            disabled={!canProceed(step)}
            className="px-4 py-1.5 rounded-md bg-violet-600 hover:bg-violet-500 text-white font-bold disabled:opacity-40"
          >
            Next →
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!previewCharacter}
            className="px-4 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-40"
          >
            Create Character
          </button>
        )}
      </div>
    </div>
  );
}
