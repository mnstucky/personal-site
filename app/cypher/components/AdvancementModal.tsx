'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  AdvancementChoiceType,
  CypherCharacter,
  OtherAdvancementKind,
  StatName,
  Tier,
} from '../../types/cypher';
import type { CypherCatalogPack } from '../../types/cypherCatalog';
import {
  ADVANCEMENT_LABELS,
  PROFICIENCY_LABELS,
  SKILL_LEVEL_LABELS,
  clampTier,
  getAdvancementResourcePoints,
} from '../../lib/cypherRules';
import {
  findAbilityByName,
  findSkillByName,
  formatAbilityCost,
  formatActionTimingLabel,
  getGenreAbilitySuggestions,
  getGenreTierRewardNote,
} from '../../lib/cypherCatalog';
import {
  AdvancementPayload,
  applyAdvancementChoice,
  applyTierUp,
  canAdvanceToNextTier,
  extractTierScalingNotes,
  getCharacterFocusOwnership,
  getCurrentTierRecord,
  getLegacyTypeAbilityPool,
  getRecommendedLegacyTypePicks,
  normalizeAbilityKey,
  resolveCatalogFlavor,
  resolveCatalogFocus,
  resolveCatalogType,
  stripAbilityVersionSuffix,
} from '../../lib/cypherProgression';
import { classifyAbilityInteraction, inferSkillStat } from '../../lib/skillAndAbilityRules';
import { computeCharacterSheetModifiers } from '../../lib/sheetModifiers';
import { useOgCrdReference } from '../hooks/useCypherCatalog';
import { FocusSkillTree } from './FocusSkillTree';

interface AdvancementModalProps {
  character: CypherCharacter;
  initialView?: 'advance' | 'tier_up';
  crdPack?: CypherCatalogPack | null;
  csrdPack?: CypherCatalogPack | null;
  isLoadingCatalog?: boolean;
  onUpdate: (updated: CypherCharacter, notice?: string) => void;
  onClose: () => void;
}

const STAT_LIST: Array<{ key: StatName; label: string; accent: string }> = [
  { key: 'might', label: 'Might', accent: 'text-orange-400' },
  { key: 'speed', label: 'Speed', accent: 'text-emerald-400' },
  { key: 'intellect', label: 'Intellect', accent: 'text-sky-400' },
];

const OTHER_OPTIONS: Array<{
  kind: OtherAdvancementKind;
  title: string;
  subtitle: string;
}> = [
  {
    kind: 'focus_ability',
    title: 'Focus Ability',
    subtitle: 'Pick a connected node from your Focus skill tree',
  },
  {
    kind: 'genre_ability',
    title: 'Genre Ability (Tier 3+)',
    subtitle: 'Choose a genre ability (OG-CRD Tier 3 or higher)',
  },
  {
    kind: 'recovery_bonus',
    title: '+2 Recovery Rolls',
    subtitle: 'Permanently add +2 to all recovery rolls',
  },
  {
    kind: 'armor_proficiency',
    title: 'Armor Proficiency',
    subtitle: 'Freely use Light, Medium & Heavy armor',
  },
  {
    kind: 'weapon_proficiency',
    title: 'Weapon Proficiency',
    subtitle: 'Freely use Light, Medium & Heavy weapons',
  },
  {
    kind: 'type_ability',
    title: 'Type / Flavor Ability',
    subtitle: 'Add a Type, Flavor, or extra special ability',
  },
  {
    kind: 'custom',
    title: 'Custom / Legacy Other',
    subtitle: 'Record any house-rule or classic CSRD option',
  },
];

export function AdvancementModal({
  character,
  initialView = 'advance',
  crdPack,
  csrdPack,
  isLoadingCatalog = false,
  onUpdate,
  onClose,
}: AdvancementModalProps) {
  const sheetMods = useMemo(
    () => computeCharacterSheetModifiers(character, { crdPack, csrdPack }),
    [character, crdPack, csrdPack]
  );
  const currentRecord = getCurrentTierRecord(character);
  const completedCount = currentRecord.completedChoices.length;
  const readyForTierUp = canAdvanceToNextTier(character);

  const [view, setView] = useState<'advance' | 'tier_up'>(
    initialView === 'tier_up' || readyForTierUp ? 'tier_up' : 'advance'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Payment & 2026 RP toggle
  const [paymentMode, setPaymentMode] = useState<'xp' | 'gm_advance'>(
    character.advancement.xpCurrent >= 4 ? 'xp' : 'gm_advance'
  );
  const tierResourcePoints = getAdvancementResourcePoints(character.tier);
  const [grantResourcePoint, setGrantResourcePoint] = useState(true);
  const [gmOverrideOtherLimit, setGmOverrideOtherLimit] = useState(false);
  const [gmOverrideGenreTier, setGmOverrideGenreTier] = useState(false);
  const crdRefPack = useOgCrdReference(true);

  // Step 1: Selected Advancement Choice
  const standardChoicesTaken = useMemo(
    () => new Set(currentRecord.completedChoices.map((c) => c.type)),
    [currentRecord.completedChoices]
  );
  const otherTakenThisTier = standardChoicesTaken.has('other');

  const firstAvailableChoice = useMemo<AdvancementChoiceType>(() => {
    const order: AdvancementChoiceType[] = [
      'increase_capabilities',
      'move_toward_perfection',
      'extra_effort',
      'skill_training',
      'other',
    ];
    for (const c of order) {
      if (c === 'extra_effort' && character.maxEffort >= 6) continue;
      if (!standardChoicesTaken.has(c)) return c;
    }
    return 'other';
  }, [standardChoicesTaken, character.maxEffort]);

  const [selectedChoice, setSelectedChoice] =
    useState<AdvancementChoiceType>(firstAvailableChoice);

  // Config state: Increasing Capabilities (+4 Pools)
  const [poolAlloc, setPoolAlloc] = useState<Record<StatName, number>>({
    might: 2,
    speed: 1,
    intellect: 1,
  });

  // Config state: Moving Toward Perfection (+1 Edge)
  const [edgeStat, setEdgeStat] = useState<StatName>('might');

  // Config state: Skill Training
  const [skillMode, setSkillMode] = useState<
    'new_skill' | 'upgrade_skill' | 'cancel_inability' | 'train_ability'
  >('new_skill');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillStatOverride, setNewSkillStatOverride] = useState<StatName | ''>('');
  const [bypassTierRestriction, setBypassTierRestriction] = useState(false);
  const [targetSkillId, setTargetSkillId] = useState('');
  const [targetAbilityId, setTargetAbilityId] = useState('');

  // Config state: Other
  const [otherKind, setOtherKind] = useState<OtherAdvancementKind>('focus_ability');
  const [otherFocusAbility, setOtherFocusAbility] = useState('');
  const [otherAllowOverride, setOtherAllowOverride] = useState(false);
  const [otherGenreAbility, setOtherGenreAbility] = useState('');
  const [otherTypeAbility, setOtherTypeAbility] = useState('');
  const [otherTypeSource, setOtherTypeSource] = useState<'type' | 'flavor'>('type');
  const [otherCustomDetail, setOtherCustomDetail] = useState('');

  // Config state: Tier-Up
  const newTier: Tier = clampTier(character.tier + 1);
  const [tierUpFocusChoice, setTierUpFocusChoice] = useState('');
  const [tierUpAllowOverride, setTierUpAllowOverride] = useState(false);
  const [tierUpSkipFocus, setTierUpSkipFocus] = useState(false);
  const [tierUpCustomFocusName, setTierUpCustomFocusName] = useState('');
  const [legacyFocusAltChoices, setLegacyFocusAltChoices] = useState<Record<string, string>>({});
  const [tierUpTypePicks, setTierUpTypePicks] = useState<
    Array<{ name: string; source: 'type' | 'flavor' }>
  >([]);
  const [tierUpTypeSearch, setTierUpTypeSearch] = useState('');
  const [showLegacyRoadmap, setShowLegacyRoadmap] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const catalogFocus = useMemo(
    () => resolveCatalogFocus(character.sentence.focus, crdPack, csrdPack),
    [character.sentence.focus, crdPack, csrdPack]
  );
  const catalogType = useMemo(
    () => resolveCatalogType(character.sentence.type, crdPack, csrdPack),
    [character.sentence.type, crdPack, csrdPack]
  );
  const catalogFlavor = useMemo(
    () => resolveCatalogFlavor(character.sentence.flavor, csrdPack),
    [character.sentence.flavor, csrdPack]
  );

  const { ownedFocusAbilityNames, typeGrantedAbilityNames } = useMemo(
    () => getCharacterFocusOwnership(character),
    [character]
  );

  const upgradableSkills = useMemo(
    () => character.skills.filter((s) => s.level === 'trained' || s.level === 'specialized'),
    [character.skills]
  );
  const inabilities = useMemo(
    () => character.skills.filter((s) => s.level === 'inability'),
    [character.skills]
  );
  const trainableAbilities = useMemo(
    () =>
      character.abilities.filter((a) => {
        if (a.isTrained) return false;
        const mode = classifyAbilityInteraction(a).mode;
        return mode === 'roll_attack' || mode === 'roll_task';
      }),
    [character.abilities]
  );

  const matchedCatalogSkill = useMemo(
    () => (newSkillName.trim() ? findSkillByName(newSkillName, crdPack) : undefined),
    [newSkillName, crdPack]
  );
  const effectiveNewSkillStat: StatName =
    newSkillStatOverride ||
    (newSkillName.trim()
      ? inferSkillStat({
          id: '',
          name: newSkillName.trim(),
          level: 'trained',
          isTierRestricted: matchedCatalogSkill?.tierRestricted ?? false,
          isCombatSkill: matchedCatalogSkill?.combat ?? false,
        })
      : 'intellect');

  const legacyTypePoolCurrent = useMemo(
    () =>
      getLegacyTypeAbilityPool(
        catalogType,
        catalogFlavor,
        character.tier,
        character.abilities,
        crdPack,
        csrdPack
      ),
    [catalogType, catalogFlavor, character.tier, character.abilities, crdPack, csrdPack]
  );

  const legacyTypePoolNext = useMemo(
    () =>
      getLegacyTypeAbilityPool(
        catalogType,
        catalogFlavor,
        newTier,
        character.abilities,
        crdPack,
        csrdPack
      ),
    [catalogType, catalogFlavor, newTier, character.abilities, crdPack, csrdPack]
  );

  const tierScalingNotes = useMemo(
    () => extractTierScalingNotes(character.abilities, newTier),
    [character.abilities, newTier]
  );

  const legacyFocusTierEntries = useMemo(() => {
    if (!catalogFocus || catalogFocus.progressionMode !== 'linear_grant') return [];
    return catalogFocus.tiers.find((t) => t.tier === newTier)?.abilities ?? [];
  }, [catalogFocus, newTier]);

  // Pool allocator helper
  const poolTotal = poolAlloc.might + poolAlloc.speed + poolAlloc.intellect;
  const poolRemaining = 4 - poolTotal;
  const adjustPool = (stat: StatName, delta: number) => {
    setPoolAlloc((prev) => {
      const nextVal = prev[stat] + delta;
      if (nextVal < 0 || nextVal > 4) return prev;
      const nextSum = prev.might + prev.speed + prev.intellect + delta;
      if (nextSum > 4) return prev;
      return { ...prev, [stat]: nextVal };
    });
  };

  const handleApplyAdvancement = () => {
    setErrorMsg(null);
    let payload: AdvancementPayload;

    switch (selectedChoice) {
      case 'increase_capabilities':
        payload = { type: 'increase_capabilities', allocation: poolAlloc };
        break;
      case 'move_toward_perfection':
        payload = { type: 'move_toward_perfection', stat: edgeStat };
        break;
      case 'extra_effort':
        payload = { type: 'extra_effort' };
        break;
      case 'skill_training':
        payload = {
          type: 'skill_training',
          mode: skillMode,
          newSkillName,
          newSkillStat: effectiveNewSkillStat,
          bypassTierRestriction,
          targetSkillId:
            targetSkillId ||
            (skillMode === 'cancel_inability' ? inabilities[0]?.id : upgradableSkills[0]?.id),
          targetAbilityId: targetAbilityId || trainableAbilities[0]?.id,
        };
        break;
      case 'other':
        payload = {
          type: 'other',
          otherKind,
          focusAbilityName: otherFocusAbility,
          focusSourcePack: catalogFocus?.sourcePack ?? character.sentence.focus.sourcePack,
          genreAbilityName: otherGenreAbility,
          typeAbilityName: otherTypeAbility,
          typeAbilitySource: otherTypeSource,
          typeAbilitySourcePack:
            otherTypeSource === 'flavor'
              ? 'csrd_2015'
              : catalogType?.sourcePack ?? character.sentence.type.sourcePack,
          customDetail: otherCustomDetail,
        };
        break;
    }

    const result = applyAdvancementChoice(character, payload, {
      paymentMode,
      grantResourcePoint,
      gmOverrideOtherLimit,
      gmOverrideGenreTier,
      crdPack,
      csrdPack,
    });

    if (result.error) {
      setErrorMsg(result.error);
      return;
    }

    onUpdate(result.character, result.summary);

    // If this was the 4th advancement of the tier and tier < 6, seamlessly transition to Tier-Up!
    if (canAdvanceToNextTier(result.character)) {
      setView('tier_up');
      setErrorMsg(null);
    } else {
      onClose();
    }
  };

  const handleCompleteTierUp = () => {
    setErrorMsg(null);

    let chosenFocusAbilityNames: string[] = [];
    if (!tierUpSkipFocus) {
      if (catalogFocus?.progressionMode === 'tree_choice') {
        if (!tierUpFocusChoice) {
          setErrorMsg(
            'Pick 1 free Focus ability from the tree below (or check "Skip Focus pick" to decide later).'
          );
          return;
        }
        chosenFocusAbilityNames = [tierUpFocusChoice];
      } else if (catalogFocus?.progressionMode === 'linear_grant') {
        chosenFocusAbilityNames = legacyFocusTierEntries.map((entry) => {
          if (entry.alternatives && entry.alternatives.length > 0) {
            return legacyFocusAltChoices[entry.name] || entry.name;
          }
          return entry.name;
        });
      } else if (tierUpCustomFocusName.trim()) {
        chosenFocusAbilityNames = [tierUpCustomFocusName.trim()];
      }
    }

    const result = applyTierUp(
      character,
      {
        chosenFocusAbilityNames,
        focusSourcePack: catalogFocus?.sourcePack ?? character.sentence.focus.sourcePack,
        chosenTypeAbilities: tierUpTypePicks.map((p) => ({
          name: p.name,
          source: p.source,
          sourcePack:
            p.source === 'flavor'
              ? 'csrd_2015'
              : catalogType?.sourcePack ?? character.sentence.type.sourcePack,
        })),
      },
      { crdPack, csrdPack }
    );

    if (result.error) {
      setErrorMsg(result.error);
      return;
    }

    onUpdate(result.character, result.summary);
    onClose();
  };

  const toggleLegacyTypePick = (name: string, source: 'type' | 'flavor') => {
    setTierUpTypePicks((prev) => {
      const exists = prev.some(
        (p) => normalizeAbilityKey(p.name) === normalizeAbilityKey(name) && p.source === source
      );
      if (exists) {
        return prev.filter(
          (p) => !(normalizeAbilityKey(p.name) === normalizeAbilityKey(name) && p.source === source)
        );
      }
      return [...prev, { name, source }];
    });
  };

  const filteredLegacyTypePoolNext = useMemo(() => {
    const q = tierUpTypeSearch.trim().toLowerCase();
    if (!q) return legacyTypePoolNext;
    return legacyTypePoolNext.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.ability?.summary.toLowerCase().includes(q) ?? false)
    );
  }, [legacyTypePoolNext, tierUpTypeSearch]);

  const missingArmorProfs = (['light_armor', 'medium_armor', 'heavy_armor'] as const).filter(
    (p) => !character.proficiencies.includes(p)
  );
  const missingWeaponProfs = (['light_weapon', 'medium_weapon', 'heavy_weapon'] as const).filter(
    (p) => !character.proficiencies.includes(p)
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Character Advancement"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl bg-zinc-900 border border-zinc-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-zinc-800/90 border-b border-zinc-700 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-zinc-100">
                {view === 'tier_up'
                  ? `Advance to Tier ${newTier}`
                  : `Tier ${character.tier} Advancement (${completedCount} / 4)`}
              </h2>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-950/70 border border-violet-600/70 text-violet-200 font-bold">
                {character.advancement.xpCurrent} XP
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-700/70 text-amber-200 font-bold">
                {character.advancement.resourcePoints} RP
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {view === 'tier_up'
                ? 'Choose your new-tier Focus & Type progression to complete leveling up.'
                : 'Pick an advancement to apply automatically to your character sheet.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {readyForTierUp && view === 'advance' && (
              <button
                type="button"
                onClick={() => setView('tier_up')}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
              >
                Go to Tier {newTier} →
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-200 text-xs font-bold transition-colors"
            >
              Close
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-4">
          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-700 text-red-200 text-xs">
              {errorMsg}
            </div>
          )}

          {view === 'advance' ? (
            <>
              {/* Payment & Resource Point Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-lg bg-zinc-950/70 border border-zinc-800 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold mr-1">
                    Cost:
                  </span>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('xp')}
                    className={`px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${
                      paymentMode === 'xp'
                        ? 'bg-violet-600/30 border-violet-500 text-violet-100'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Spend 4 XP
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('gm_advance')}
                    className={`px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${
                      paymentMode === 'gm_advance'
                        ? 'bg-emerald-600/25 border-emerald-500 text-emerald-100'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    GM Advance (0 XP)
                  </button>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={grantResourcePoint}
                    onChange={(e) => setGrantResourcePoint(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>
                    Award{' '}
                    <strong className="text-amber-300">
                      +{tierResourcePoints} Resource Point{tierResourcePoints === 1 ? '' : 's'}
                    </strong>{' '}
                    <span className="text-zinc-500">(OG-CRD T{character.tier})</span>
                  </span>
                </label>
              </div>

              {/* 5 Advancement Option Cards */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    1. Choose Advancement Type
                  </div>
                  {(otherTakenThisTier || character.tier < 3) && (
                    <label className="flex items-center gap-1.5 text-[10px] text-amber-300/90 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={gmOverrideOtherLimit}
                        onChange={(e) => setGmOverrideOtherLimit(e.target.checked)}
                        className="accent-amber-500"
                      />
                      <span>GM Override (allow extra Other / early Genre Ability)</span>
                    </label>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      'increase_capabilities',
                      'move_toward_perfection',
                      'extra_effort',
                      'skill_training',
                      'other',
                    ] as AdvancementChoiceType[]
                  ).map((choice) => {
                    const taken = standardChoicesTaken.has(choice);
                    const otherBlocked = choice === 'other' && otherTakenThisTier && !gmOverrideOtherLimit;
                    const effortMaxed = choice === 'extra_effort' && character.maxEffort >= 6;
                    const disabled = (choice !== 'other' && taken) || otherBlocked || effortMaxed;
                    const active = selectedChoice === choice && !disabled;
                    return (
                      <button
                        key={choice}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setSelectedChoice(choice);
                          setErrorMsg(null);
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          disabled
                            ? 'bg-zinc-950/50 border-zinc-800/70 text-zinc-600 cursor-not-allowed'
                            : active
                              ? 'bg-violet-950/55 border-violet-500 text-zinc-100'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                        }`}
                      >
                        <div className="text-xs font-bold flex items-center justify-between gap-1">
                          <span>{ADVANCEMENT_LABELS[choice].short}</span>
                          {taken && <span className="text-emerald-400 text-[10px]">✓</span>}
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-0.5 leading-tight">
                          {effortMaxed
                            ? 'Already at max (6)'
                            : otherBlocked
                              ? 'Taken this tier (once/tier)'
                              : ADVANCEMENT_LABELS[choice].title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Configure the Chosen Advancement */}
              <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-zinc-800 space-y-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                  2. Configure {ADVANCEMENT_LABELS[selectedChoice].title}
                </div>

                {/* Increasing Capabilities (+4 Pools) */}
                {selectedChoice === 'increase_capabilities' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">
                        Distribute <strong>4 points</strong> across your Stat Pools (increases both
                        Max and Current Pool):
                      </span>
                      <span
                        className={`font-bold ${
                          poolRemaining === 0 ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {poolRemaining} remaining
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {STAT_LIST.map(({ key, label, accent }) => {
                        const baseMax = character.stats[key].maxPool;
                        const added = poolAlloc[key];
                        return (
                          <div
                            key={key}
                            className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-between"
                          >
                            <div>
                              <div className={`text-xs font-bold ${accent}`}>{label}</div>
                              <div className="text-[11px] text-zinc-400 mt-0.5">
                                {baseMax} →{' '}
                                <strong className="text-zinc-100">{baseMax + added}</strong>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => adjustPool(key, -1)}
                                disabled={added <= 0}
                                className="w-7 h-7 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-100 font-bold"
                              >
                                −
                              </button>
                              <span className="w-6 text-center text-sm font-bold text-zinc-100">
                                +{added}
                              </span>
                              <button
                                type="button"
                                onClick={() => adjustPool(key, 1)}
                                disabled={poolRemaining <= 0}
                                className="w-7 h-7 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-100 font-bold"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Moving Toward Perfection (+1 Edge) */}
                {selectedChoice === 'move_toward_perfection' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {STAT_LIST.map(({ key, label, accent }) => {
                      const active = edgeStat === key;
                      const currEdge = character.stats[key].edge;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setEdgeStat(key)}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            active
                              ? 'bg-violet-950/55 border-violet-500'
                              : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                          }`}
                        >
                          <div className={`text-xs font-bold ${accent}`}>{label} Edge</div>
                          <div className="text-sm font-bold text-zinc-100 mt-1">
                            {currEdge} → {currEdge + 1}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Extra Effort (+1 Max Effort) */}
                {selectedChoice === 'extra_effort' && (
                  <div className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-300">
                    Increases your <strong className="text-zinc-100">Max Effort</strong> from{' '}
                    <strong className="text-violet-300">{character.maxEffort}</strong> to{' '}
                    <strong className="text-emerald-300">
                      {Math.min(6, character.maxEffort + 1)}
                    </strong>{' '}
                    (hard cap: 6).
                  </div>
                )}

                {/* Skill Training */}
                {selectedChoice === 'skill_training' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSkillMode('new_skill')}
                        className={`px-2.5 py-1 rounded border text-[11px] font-bold ${
                          skillMode === 'new_skill'
                            ? 'bg-violet-600/30 border-violet-500 text-violet-100'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        Train New Skill
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSkillMode('upgrade_skill');
                          if (!targetSkillId && upgradableSkills[0]) {
                            setTargetSkillId(upgradableSkills[0].id);
                          }
                        }}
                        disabled={upgradableSkills.length === 0}
                        className={`px-2.5 py-1 rounded border text-[11px] font-bold disabled:opacity-40 ${
                          skillMode === 'upgrade_skill'
                            ? 'bg-violet-600/30 border-violet-500 text-violet-100'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        Specialize / Upgrade ({upgradableSkills.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSkillMode('cancel_inability');
                          if (!targetSkillId && inabilities[0]) {
                            setTargetSkillId(inabilities[0].id);
                          }
                        }}
                        disabled={inabilities.length === 0}
                        className={`px-2.5 py-1 rounded border text-[11px] font-bold disabled:opacity-40 ${
                          skillMode === 'cancel_inability'
                            ? 'bg-violet-600/30 border-violet-500 text-violet-100'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        Cancel Inability ({inabilities.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSkillMode('train_ability');
                          if (!targetAbilityId && trainableAbilities[0]) {
                            setTargetAbilityId(trainableAbilities[0].id);
                          }
                        }}
                        disabled={trainableAbilities.length === 0}
                        className={`px-2.5 py-1 rounded border text-[11px] font-bold disabled:opacity-40 ${
                          skillMode === 'train_ability'
                            ? 'bg-violet-600/30 border-violet-500 text-violet-100'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                        title="OG-CRD: Train in one of your abilities that requires a roll (+1 step ease)"
                      >
                        Train Ability ({trainableAbilities.length})
                      </button>
                    </div>

                    {skillMode === 'new_skill' && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] text-zinc-400 mb-1">
                              Skill Name (2026 SRD or custom)
                            </label>
                            <input
                              value={newSkillName}
                              onChange={(e) => setNewSkillName(e.target.value)}
                              list="adv-srd-skills-list"
                              placeholder="e.g. Stealth, Persuasion, Attacking (Blades)…"
                              className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                            />
                            <datalist id="adv-srd-skills-list">
                              {(crdPack?.skills ?? []).map((s) => (
                                <option key={s.id} value={s.name} />
                              ))}
                            </datalist>
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-1">
                              Default Stat
                            </label>
                            <select
                              value={effectiveNewSkillStat}
                              onChange={(e) => setNewSkillStatOverride(e.target.value as StatName)}
                              className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-100"
                            >
                              <option value="might">Might</option>
                              <option value="speed">Speed</option>
                              <option value="intellect">Intellect</option>
                            </select>
                          </div>
                        </div>

                        {matchedCatalogSkill && (
                          <div className="p-2 rounded bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <strong className="text-zinc-100">{matchedCatalogSkill.name}</strong>
                              {matchedCatalogSkill.tierRestricted && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-700 text-amber-300 font-bold">
                                  Tier-Restricted (Tier 2+ Trained)
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-zinc-400">
                              {matchedCatalogSkill.description}
                            </p>
                            {matchedCatalogSkill.tierRestricted && character.tier < 2 && (
                              <label className="flex items-center gap-1.5 text-[10px] text-amber-300 pt-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={bypassTierRestriction}
                                  onChange={(e) => setBypassTierRestriction(e.target.checked)}
                                  className="accent-amber-500"
                                />
                                <span>
                                  Mark as GM / Legacy bypass (suppresses Tier 2 restriction warning)
                                </span>
                              </label>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {skillMode === 'upgrade_skill' && (
                      <div className="space-y-2">
                        {character.tier < 2 && (
                          <p className="text-[10px] text-amber-300/90">
                            Note: Under 2026 rules, specializing a skill typically begins at Tier 2+
                            (and combat skills at Tier 4+), though legacy/house rules allow it
                            earlier.
                          </p>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                          {upgradableSkills.map((sk) => {
                            const selected = (targetSkillId || upgradableSkills[0]?.id) === sk.id;
                            const nextLvl = sk.level === 'trained' ? 'Specialized' : 'Expert';
                            return (
                              <button
                                key={sk.id}
                                type="button"
                                onClick={() => setTargetSkillId(sk.id)}
                                className={`p-2 rounded border text-left text-xs transition-colors ${
                                  selected
                                    ? 'bg-violet-950/55 border-violet-500 text-zinc-100'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                                }`}
                              >
                                <div className="font-bold">{sk.name}</div>
                                <div className="text-[10px] text-zinc-400">
                                  {SKILL_LEVEL_LABELS[sk.level]} →{' '}
                                  <span className="text-emerald-300 font-bold">{nextLvl}</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {skillMode === 'cancel_inability' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {inabilities.map((sk) => {
                          const selected = (targetSkillId || inabilities[0]?.id) === sk.id;
                          return (
                            <button
                              key={sk.id}
                              type="button"
                              onClick={() => setTargetSkillId(sk.id)}
                              className={`p-2 rounded border text-left text-xs transition-colors ${
                                selected
                                  ? 'bg-violet-950/55 border-violet-500 text-zinc-100'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                              }`}
                            >
                              <div className="font-bold">{sk.name}</div>
                              <div className="text-[10px] text-amber-300">
                                Removes Inability (−1 step penalty)
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {skillMode === 'train_ability' && (
                      <div className="space-y-2">
                        <p className="text-[10px] text-zinc-400">
                          OG-CRD allows spending Skill Training to become trained in an ability that
                          requires a roll (+1 step ease when using it).
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                          {trainableAbilities.map((ab) => {
                            const selected = (targetAbilityId || trainableAbilities[0]?.id) === ab.id;
                            return (
                              <button
                                key={ab.id}
                                type="button"
                                onClick={() => setTargetAbilityId(ab.id)}
                                className={`p-2 rounded border text-left text-xs transition-colors ${
                                  selected
                                    ? 'bg-violet-950/55 border-violet-500 text-zinc-100'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                                }`}
                              >
                                <div className="font-bold">{ab.name}</div>
                                <div className="text-[10px] text-emerald-300">
                                  Grants +1 step ease on rolls with this ability
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Other Options */}
                {selectedChoice === 'other' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {OTHER_OPTIONS.map((opt) => (
                        <button
                          key={opt.kind}
                          type="button"
                          onClick={() => {
                            setOtherKind(opt.kind);
                            setErrorMsg(null);
                          }}
                          className={`p-2 rounded-lg border text-left transition-colors ${
                            otherKind === opt.kind
                              ? 'bg-violet-950/55 border-violet-500 text-zinc-100'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.title}</div>
                          <div className="text-[10px] text-zinc-500 leading-tight mt-0.5">
                            {opt.subtitle}
                          </div>
                        </button>
                      ))}
                    </div>

                    {otherKind === 'focus_ability' && (
                      <div className="space-y-2">
                        {isLoadingCatalog ? (
                          <div className="text-xs text-zinc-400 py-4 text-center">
                            Loading Focus skill tree…
                          </div>
                        ) : catalogFocus ? (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="text-zinc-300">
                                Pick an eligible ability at <strong>Tier {character.tier}</strong>{' '}
                                or lower from{' '}
                                <strong className="text-violet-300">{catalogFocus.name}</strong>:
                              </span>
                              <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={otherAllowOverride}
                                  onChange={(e) => setOtherAllowOverride(e.target.checked)}
                                  className="accent-violet-500"
                                />
                                <span>GM override (ignore prereqs/tier)</span>
                              </label>
                            </div>
                            <FocusSkillTree
                              focus={catalogFocus}
                              ownedFocusAbilityNames={ownedFocusAbilityNames}
                              typeGrantedAbilityNames={typeGrantedAbilityNames}
                              maxSelectableTier={character.tier}
                              crdPack={crdPack}
                              csrdPack={csrdPack}
                              mode="pick_single"
                              selectedNames={otherFocusAbility ? [otherFocusAbility] : []}
                              onToggleSelect={(name) =>
                                setOtherFocusAbility((prev) => (prev === name ? '' : name))
                              }
                              allowPrereqOverride={otherAllowOverride}
                              compact
                            />
                          </>
                        ) : (
                          <div className="space-y-1.5">
                            <p className="text-[11px] text-zinc-400">
                              Custom Focus &ldquo;{character.sentence.focus.name}&rdquo; is not in
                              the SRD catalog. Enter an ability name to add:
                            </p>
                            <input
                              value={otherFocusAbility}
                              onChange={(e) => setOtherFocusAbility(e.target.value)}
                              placeholder="Focus ability name…"
                              className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {otherKind === 'genre_ability' && (() => {
                      const suggestions = getGenreAbilitySuggestions(
                        character.genre,
                        character.tier,
                        crdRefPack
                      );
                      return (
                        <div className="space-y-2">
                          {character.tier < 3 && (
                            <div className="p-2 rounded bg-amber-950/50 border border-amber-700/70 text-[11px] text-amber-200 space-y-1.5">
                              <div>
                                Per OG-CRD, Genre Abilities require <strong>Tier 3+</strong>.
                              </div>
                              <label className="flex items-center gap-1.5 cursor-pointer text-[10px]">
                                <input
                                  type="checkbox"
                                  checked={gmOverrideGenreTier}
                                  onChange={(e) => setGmOverrideGenreTier(e.target.checked)}
                                  className="accent-amber-500"
                                />
                                <span>GM override: allow Genre ability before Tier 3</span>
                              </label>
                            </div>
                          )}
                          {suggestions.recommendedForTier.length > 0 && (
                            <div className="space-y-1">
                              <p className="text-[10px] uppercase tracking-wider text-violet-300 font-bold">
                                Official {suggestions.recommendedLabel}
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {suggestions.recommendedForTier.map((abName) => (
                                  <button
                                    key={abName}
                                    type="button"
                                    onClick={() => setOtherGenreAbility(abName)}
                                    className={`px-2 py-0.5 rounded border text-[10px] transition-colors ${
                                      otherGenreAbility === abName
                                        ? 'bg-violet-600/40 border-violet-400 text-violet-100 font-bold'
                                        : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-violet-500'
                                    }`}
                                  >
                                    {stripAbilityVersionSuffix(abName)}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          <p className="text-[11px] text-zinc-400">
                            Search or enter a Genre ability from the OG-CRD catalog:
                          </p>
                          <input
                            value={otherGenreAbility}
                            onChange={(e) => setOtherGenreAbility(e.target.value)}
                            list="adv-genre-abilities-list"
                            placeholder="Search or enter genre ability name…"
                            className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                          />
                          <datalist id="adv-genre-abilities-list">
                            {(crdPack?.abilities ?? []).map((a) => (
                              <option key={a.id} value={a.name} />
                            ))}
                          </datalist>
                        </div>
                      );
                    })()}
                    {otherKind === 'genre_ability' && otherGenreAbility.trim() && (() => {
                      const found = crdPack
                        ? findAbilityByName(otherGenreAbility.trim(), 'crd_2026', crdPack, csrdPack)
                        : undefined;
                      if (!found) return null;
                      return (
                        <div className="p-2 rounded bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300 space-y-0.5 mt-2">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-zinc-100">{found.name}</strong>
                            <span className="text-[10px] text-violet-300">
                              {formatAbilityCost(found)} · {formatActionTimingLabel(found.actionType)}
                            </span>
                          </div>
                          <p className="text-[10px] text-zinc-400">{found.summary}</p>
                        </div>
                      );
                    })()}

                    {otherKind === 'recovery_bonus' && (
                      <div className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 space-y-1">
                        <div>
                          Permanently increases Recovery Bonus from{' '}
                          <strong className="text-zinc-100">
                            {sheetMods.recoveries.effectiveBonus >= 0 ? '+' : ''}
                            {sheetMods.recoveries.effectiveBonus}
                          </strong>{' '}
                          to{' '}
                          <strong className="text-emerald-300">
                            {sheetMods.recoveries.effectiveBonus + 2 >= 0 ? '+' : ''}
                            {sheetMods.recoveries.effectiveBonus + 2}
                          </strong>{' '}
                          (1d6 + {character.tier + sheetMods.recoveries.effectiveBonus + 2}).
                        </div>
                        {sheetMods.recoveries.bonusSources.length > 0 && (
                          <div className="text-[10px] text-emerald-300/90">
                            Includes:{' '}
                            {sheetMods.recoveries.bonusSources.map((s) => s.label).join(', ')}
                          </div>
                        )}
                      </div>
                    )}

                    {otherKind === 'armor_proficiency' && (
                      <div className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-300">
                        {missingArmorProfs.length > 0 ? (
                          <>
                            Adds proficiencies:{' '}
                            <strong className="text-emerald-300">
                              {missingArmorProfs.map((p) => PROFICIENCY_LABELS[p]).join(', ')}
                            </strong>
                            .
                          </>
                        ) : (
                          <span className="text-amber-300">
                            You already freely use Light, Medium, and Heavy armor.
                          </span>
                        )}
                      </div>
                    )}

                    {otherKind === 'weapon_proficiency' && (
                      <div className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-300">
                        {missingWeaponProfs.length > 0 ? (
                          <>
                            Adds proficiencies:{' '}
                            <strong className="text-emerald-300">
                              {missingWeaponProfs.map((p) => PROFICIENCY_LABELS[p]).join(', ')}
                            </strong>
                            .
                          </>
                        ) : (
                          <span className="text-amber-300">
                            You already freely use Light, Medium, and Heavy weapons.
                          </span>
                        )}
                      </div>
                    )}

                    {otherKind === 'type_ability' && (
                      <div className="space-y-2">
                        {legacyTypePoolCurrent.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
                            {legacyTypePoolCurrent.map((opt) => {
                              const selected =
                                otherTypeAbility === opt.name && otherTypeSource === opt.source;
                              return (
                                <button
                                  key={`${opt.tier}:${opt.source}:${opt.name}`}
                                  type="button"
                                  disabled={opt.alreadyOwned}
                                  onClick={() => {
                                    setOtherTypeAbility(opt.name);
                                    setOtherTypeSource(opt.source);
                                  }}
                                  className={`p-2 rounded border text-left text-xs transition-colors ${
                                    opt.alreadyOwned
                                      ? 'bg-zinc-950/40 border-zinc-800 text-zinc-600 cursor-not-allowed'
                                      : selected
                                        ? 'bg-violet-950/55 border-violet-500 text-zinc-100'
                                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold">
                                      {stripAbilityVersionSuffix(opt.name)}
                                    </span>
                                    <span className="text-[9px] text-zinc-400">
                                      T{opt.tier} · {opt.source === 'flavor' ? 'Flavor' : 'Type'}
                                      {opt.alreadyOwned ? ' · Owned' : ''}
                                    </span>
                                  </div>
                                  {opt.ability && (
                                    <p className="text-[10px] text-zinc-400 line-clamp-2 mt-0.5">
                                      {opt.ability.summary}
                                    </p>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <p className="text-[11px] text-zinc-400">
                              Enter a Genre, Type, or SRD ability name to add (auto-resolves full
                              text if found in catalog):
                            </p>
                            <input
                              value={otherTypeAbility}
                              onChange={(e) => {
                                setOtherTypeAbility(e.target.value);
                                setOtherTypeSource('type');
                              }}
                              list="adv-srd-abilities-list"
                              placeholder="Search or enter ability name…"
                              className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100"
                            />
                            <datalist id="adv-srd-abilities-list">
                              {(crdPack?.abilities ?? []).map((a) => (
                                <option key={a.id} value={a.name} />
                              ))}
                            </datalist>
                          </div>
                        )}
                      </div>
                    )}

                    {otherKind === 'custom' && (
                      <div className="space-y-1">
                        <label className="block text-[10px] text-zinc-400">
                          Advancement Description
                        </label>
                        <input
                          value={otherCustomDetail}
                          onChange={(e) => setOtherCustomDetail(e.target.value)}
                          placeholder="e.g. Reduce armor Speed cost, Genre Ability, Campaign reward…"
                          className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* ======================== TIER-UP VIEW ======================== */
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-emerald-950/35 border border-emerald-700/70 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm">
                    Tier {character.tier} → Tier {newTier}
                  </div>
                  <div className="text-[11px] text-emerald-200/80">
                    All 4 advancements for Tier {character.tier} are complete. Your Recovery Roll
                    becomes{' '}
                    <strong>1d6 + {newTier + sheetMods.recoveries.effectiveBonus}</strong> (Tier{' '}
                    {newTier}
                    {sheetMods.recoveries.effectiveBonus !== 0
                      ? ` ${sheetMods.recoveries.effectiveBonus > 0 ? `+ ${sheetMods.recoveries.effectiveBonus}` : `− ${Math.abs(sheetMods.recoveries.effectiveBonus)}`} bonus`
                      : ''}
                    ).
                  </div>
                </div>
              </div>

              {/* 2026 Auto-Scale Type Upgrades Callout */}
              {catalogType?.progressionMode === 'auto_scale' && (
                <div className="p-3 rounded-lg bg-sky-950/30 border border-sky-700/60 space-y-1.5 text-xs">
                  <div className="text-[10px] uppercase tracking-wider font-bold text-sky-300">
                    2026 Type Auto-Scaling ({catalogType.name})
                  </div>
                  {tierScalingNotes.length > 0 ? (
                    <ul className="space-y-1 text-[11px] text-sky-100">
                      {tierScalingNotes.map((note, idx) => (
                        <li key={idx}>
                          <strong className="text-sky-300">{note.abilityName}:</strong> {note.text}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-sky-200/80">
                      Your 2026 Type abilities automatically scale with Tier {newTier} (no separate
                      Type ability pick required).
                    </p>
                  )}
                </div>
              )}

              {/* 2026 Genre Advancement Callout (Tier 3 / Tier 6 rewards) */}
              {(() => {
                const rewardNote = getGenreTierRewardNote(character.genre, newTier);
                if (!rewardNote) return null;
                const genreSug = getGenreAbilitySuggestions(character.genre, newTier, crdRefPack);
                return (
                  <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-700/60 space-y-1.5 text-xs">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-amber-300">
                      2026 Genre Reward — Tier {newTier}
                    </div>
                    <p className="text-[11px] text-amber-100">{rewardNote}</p>
                    {genreSug.recommendedForTier.length > 0 && newTier >= 3 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {genreSug.recommendedForTier.map((name) => (
                          <span
                            key={name}
                            className="px-1.5 py-0.5 rounded bg-zinc-950/80 border border-amber-800/60 text-[10px] text-amber-200"
                          >
                            {stripAbilityVersionSuffix(name)}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-[10px] text-amber-200/70">
                      After completing Tier-Up, add the chosen reward via the sheet Editor or an
                      Other → Genre Ability advancement (GM Advance).
                    </p>
                  </div>
                );
              })()}

              {/* Focus Progression (2026 Tree Choice OR Legacy Linear Grant) */}
              <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-violet-300">
                      Focus Progression — {character.sentence.focus.name || 'Focus'}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {catalogFocus?.progressionMode === 'tree_choice'
                        ? `Choose 1 free Focus ability at Tier ${newTier} or lower connected to an ability you already own (or any Tier 1 ability).`
                        : catalogFocus?.progressionMode === 'linear_grant'
                          ? `Legacy Linear Focus: review your Tier ${newTier} Focus ability grant${
                              legacyFocusTierEntries.some((e) => e.alternatives?.length)
                                ? ' and pick your choice option'
                                : ''
                            }.`
                          : 'Optionally add a Tier-Up Focus ability for your custom Focus.'}
                    </p>
                  </div>
                  <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tierUpSkipFocus}
                      onChange={(e) => setTierUpSkipFocus(e.target.checked)}
                      className="accent-zinc-500"
                    />
                    <span>Skip Focus pick</span>
                  </label>
                </div>

                {!tierUpSkipFocus && (
                  <>
                    {isLoadingCatalog ? (
                      <div className="py-6 text-center text-xs text-zinc-400">
                        Loading Focus skill tree…
                      </div>
                    ) : catalogFocus?.progressionMode === 'tree_choice' ? (
                      <div className="space-y-2">
                        <div className="flex justify-end">
                          <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={tierUpAllowOverride}
                              onChange={(e) => setTierUpAllowOverride(e.target.checked)}
                              className="accent-violet-500"
                            />
                            <span>GM override (ignore prereqs/tier)</span>
                          </label>
                        </div>
                        <FocusSkillTree
                          focus={catalogFocus}
                          ownedFocusAbilityNames={ownedFocusAbilityNames}
                          typeGrantedAbilityNames={typeGrantedAbilityNames}
                          maxSelectableTier={newTier}
                          crdPack={crdPack}
                          csrdPack={csrdPack}
                          mode="pick_single"
                          selectedNames={tierUpFocusChoice ? [tierUpFocusChoice] : []}
                          onToggleSelect={(name) =>
                            setTierUpFocusChoice((prev) => (prev === name ? '' : name))
                          }
                          allowPrereqOverride={tierUpAllowOverride}
                          compact
                        />
                      </div>
                    ) : catalogFocus?.progressionMode === 'linear_grant' ? (
                      <div className="space-y-2.5">
                        {legacyFocusTierEntries.map((entry) => {
                          const hasAlts = Boolean(entry.alternatives && entry.alternatives.length > 0);
                          const allChoices = hasAlts
                            ? [entry.name, ...(entry.alternatives ?? [])]
                            : [entry.name];
                          const picked = legacyFocusAltChoices[entry.name] || entry.name;

                          return (
                            <div
                              key={entry.name}
                              className="p-2.5 rounded-lg bg-zinc-900 border border-amber-800/60 space-y-2"
                            >
                              <div className="text-[10px] uppercase tracking-wider font-bold text-amber-300">
                                {hasAlts
                                  ? `Tier ${newTier} Choice — Pick One:`
                                  : `Tier ${newTier} Auto-Granted:`}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {allChoices.map((choiceName) => {
                                  const ab = crdPack
                                    ? findAbilityByName(choiceName, 'csrd_2015', crdPack, csrdPack)
                                    : undefined;
                                  const active = picked === choiceName;
                                  return (
                                    <button
                                      key={choiceName}
                                      type="button"
                                      disabled={!hasAlts}
                                      onClick={() =>
                                        setLegacyFocusAltChoices((prev) => ({
                                          ...prev,
                                          [entry.name]: choiceName,
                                        }))
                                      }
                                      className={`p-2 rounded border text-left space-y-0.5 transition-colors ${
                                        active
                                          ? 'bg-amber-950/45 border-amber-500 text-amber-100'
                                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-600'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1 text-xs">
                                        <span className="font-bold">
                                          {active ? '✓ ' : ''}
                                          {stripAbilityVersionSuffix(choiceName)}
                                        </span>
                                        {ab && (
                                          <span className="text-[9px] text-amber-300/80">
                                            {formatAbilityCost(ab)} ·{' '}
                                            {formatActionTimingLabel(ab.actionType)}
                                          </span>
                                        )}
                                      </div>
                                      {ab && (
                                        <p className="text-[10px] leading-relaxed text-zinc-300/85">
                                          {ab.summary}
                                        </p>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => setShowLegacyRoadmap((v) => !v)}
                          className="text-[10px] text-amber-300 hover:text-amber-200 underline"
                        >
                          {showLegacyRoadmap
                            ? 'Hide Full Tiers 1–6 Focus Roadmap'
                            : 'View Full Tiers 1–6 Focus Roadmap'}
                        </button>
                        {showLegacyRoadmap && (
                          <FocusSkillTree
                            focus={catalogFocus}
                            ownedFocusAbilityNames={ownedFocusAbilityNames}
                            typeGrantedAbilityNames={typeGrantedAbilityNames}
                            maxSelectableTier={newTier}
                            crdPack={crdPack}
                            csrdPack={csrdPack}
                            mode="view"
                            compact
                          />
                        )}
                      </div>
                    ) : (
                      <input
                        value={tierUpCustomFocusName}
                        onChange={(e) => setTierUpCustomFocusName(e.target.value)}
                        placeholder={`Optional Tier ${newTier} Focus ability name…`}
                        className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                    )}
                  </>
                )}
              </div>

              {/* Legacy pick_per_tier Type / Flavor Abilities */}
              {catalogType?.progressionMode === 'pick_per_tier' && (
                <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-amber-900/60 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                        Legacy Type Progression — {catalogType.name}
                        {catalogFlavor ? ` + ${catalogFlavor.name}` : ''}
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Pick abilities from Tier {newTier} (or lower). Standard CSRD recommendation:{' '}
                        <strong className="text-amber-200">
                          {getRecommendedLegacyTypePicks(catalogType.name, newTier)}
                        </strong>{' '}
                        ({tierUpTypePicks.length} selected).
                      </p>
                    </div>
                    <input
                      value={tierUpTypeSearch}
                      onChange={(e) => setTierUpTypeSearch(e.target.value)}
                      placeholder="Filter abilities…"
                      className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-100 w-40"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-y-auto pr-1">
                    {filteredLegacyTypePoolNext.map((opt) => {
                      const picked = tierUpTypePicks.some(
                        (p) =>
                          normalizeAbilityKey(p.name) === normalizeAbilityKey(opt.name) &&
                          p.source === opt.source
                      );
                      return (
                        <button
                          key={`${opt.tier}:${opt.source}:${opt.name}`}
                          type="button"
                          disabled={opt.alreadyOwned}
                          onClick={() => toggleLegacyTypePick(opt.name, opt.source)}
                          className={`p-2 rounded border text-left text-xs transition-colors ${
                            opt.alreadyOwned
                              ? 'bg-zinc-950/40 border-zinc-800 text-zinc-600 cursor-not-allowed'
                              : picked
                                ? 'bg-amber-950/50 border-amber-500 text-amber-100'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold">
                              {picked ? '✓ ' : ''}
                              {stripAbilityVersionSuffix(opt.name)}
                            </span>
                            <span className="text-[9px] text-zinc-400">
                              T{opt.tier} · {opt.source === 'flavor' ? 'Flavor' : 'Type'}
                              {opt.alreadyOwned ? ' · Owned' : ''}
                            </span>
                          </div>
                          {opt.ability && (
                            <p className="text-[10px] text-zinc-400 line-clamp-2 mt-0.5">
                              {opt.ability.summary}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-zinc-800/80 border-t border-zinc-700 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-zinc-400">
            {view === 'advance' ? (
              completedCount === 3 && character.tier < 6 ? (
                <span>
                  This is your <strong>4th advancement</strong> — next step unlocks{' '}
                  <strong className="text-emerald-300">Tier {newTier}</strong>!
                </span>
              ) : (
                <span>
                  {paymentMode === 'xp' ? 'Costs 4 XP' : 'Free GM Advance (0 XP)'}
                  {grantResourcePoint ? ` · Grants +${tierResourcePoints} RP` : ''}
                </span>
              )
            ) : (
              <span>
                Will advance <strong>{character.name}</strong> from Tier {character.tier} to Tier{' '}
                {newTier}.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-bold"
            >
              Cancel
            </button>
            {view === 'advance' ? (
              <button
                type="button"
                onClick={handleApplyAdvancement}
                className="px-4 py-1.5 rounded bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors"
              >
                {completedCount === 3 && character.tier < 6
                  ? `Apply & Continue to Tier ${newTier} →`
                  : 'Apply Advancement'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCompleteTierUp}
                className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
              >
                Complete Tier {newTier} Advancement
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
