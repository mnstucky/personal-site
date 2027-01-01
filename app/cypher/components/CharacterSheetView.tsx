'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CharacterAbility,
  CoopAction,
  CypherCharacter,
  CypherItem,
  DefenseKind,
  DiceRollLogEntry,
  DiceRollPreset,
  GmTask,
  RecoveryDuration,
  RecoveryRollSlot,
  StatName,
  WoundSeverity,
} from '../../types/cypher';
import {
  ADVANCEMENT_LABELS,
  ATTACK_TARGET_LABELS,
  DEFENSE_LABELS,
  PROFICIENCY_LABELS,
  RALLY_SPECS,
  RECOVERY_DURATION_LABELS,
  RECOVERY_LINKED_LABELS,
  RECOVERY_WOUND_NOTES,
  SHIELD_MAX_WOUNDS,
  SKILL_LEVEL_LABELS,
  TREATMENT_SPECS,
  applyWound,
  applyWoundToShield,
  buildGmTaskPreset,
  canRallyWoundInGenre,
  deriveShieldStatus,
  ensureUnarmedWeapon,
  expireActiveEffectsForRecovery,
  getArmorModifiers,
  getDefenseModifiers,
  getEffectivePoolCost,
  getFollowerAssetGrant,
  getFollowerDefaultDamage,
  getFollowerDefaultHealth,
  getShieldMaxWounds,
  getShieldWounds,
  getSkillSteps,
  getSkillTierWarning,
  getWeaponActionReminder,
  getWeaponAttackMode,
  getWeaponAttackModifiers,
  isCharacterDead,
  isSkillRelevantToTask,
  makeId,
  removeWound,
  removeWoundFromShield,
  rollArtifactDepletion,
  rollD6,
  taskTypeToDefenseKind,
} from '../../lib/cypherRules';
import {
  catalogArtifactToArtifactItem,
  catalogCypherToCypherItem,
  collectCharacterConversionNotes,
  findSkillByName,
  formatActionTimingLabel,
} from '../../lib/cypherCatalog';
import {
  canAdvanceToNextTier,
  getCurrentTierRecord,
  undoAdvancementChoice,
} from '../../lib/cypherProgression';
import {
  extractArtifactRollModifier,
  extractEnablerRollModifiers,
  getInitiativeSummary,
  isAbilityRelevantToInitiative,
} from '../../lib/enablerModifiers';
import {
  EffectiveRecoverySlot,
  computeCharacterSheetModifiers,
} from '../../lib/sheetModifiers';
import {
  classifyAbilityInteraction,
  getDefenseKindFromSkill,
  getMatchingSkillsForRoll,
  getSkillRollRole,
  inferSkillStat,
} from '../../lib/skillAndAbilityRules';
import { useCypherCatalog, useOgCrdReference } from '../hooks/useCypherCatalog';
import { AdvancementModal } from './AdvancementModal';
import { FocusTreeModal } from './FocusTreeModal';
import { PendingGmTasksPanel } from './sheet/PendingGmTasksPanel';
import { CatalogPickerModal } from './CatalogPickerModal';
import type { CypherKind, CypherPowerTier } from '../../types/cypher';

interface CharacterSheetViewProps {
  character: CypherCharacter;
  onUpdate: (updated: CypherCharacter) => void;
  onOpenRoller: (preset: DiceRollPreset) => void;
  onLogRoll: (entry: DiceRollLogEntry) => void;
  pendingTasks?: GmTask[];
  allCharacters?: CypherCharacter[];
  onAddCoopAction?: (taskId: string, action: CoopAction) => void;
  onCancelTask?: (taskId: string) => void;
}

const STAT_CONFIG: Record<
  StatName,
  { label: string; color: string; bar: string; border: string }
> = {
  might: {
    label: 'Might',
    color: 'text-orange-400',
    bar: 'bg-orange-400',
    border: 'border-orange-500/40',
  },
  speed: {
    label: 'Speed',
    color: 'text-emerald-400',
    bar: 'bg-emerald-400',
    border: 'border-emerald-500/40',
  },
  intellect: {
    label: 'Intellect',
    color: 'text-sky-400',
    bar: 'bg-sky-400',
    border: 'border-sky-500/40',
  },
};

const DEFENSE_KINDS: DefenseKind[] = [
  'block',
  'dodge',
  'might_endure',
  'intellect_resist',
];

export function CharacterSheetView({
  character,
  onUpdate,
  onOpenRoller,
  onLogRoll,
  pendingTasks = [],
  allCharacters = [],
  onAddCoopAction,
  onCancelTask,
}: CharacterSheetViewProps) {
  const [showFocusTreeModal, setShowFocusTreeModal] = useState(false);
  const [advanceModalMode, setAdvanceModalMode] = useState<'advance' | 'tier_up' | null>(null);
  const needsLegacyCatalog =
    character.sentence.focus.sourcePack === 'csrd_2015' ||
    character.sentence.type.sourcePack === 'csrd_2015' ||
    character.sentence.descriptor.sourcePack === 'csrd_2015' ||
    character.sentence.secondaryDescriptor?.sourcePack === 'csrd_2015' ||
    Boolean(character.sentence.flavor) ||
    ((showFocusTreeModal || advanceModalMode !== null) &&
      !character.sentence.focus.id?.startsWith('crd_'));
  const { crdPack, csrdPack, isLoadingCrd, isLoadingCsrd } = useCypherCatalog(needsLegacyCatalog);
  const [pendingRecovery, setPendingRecovery] = useState<{
    slotId: string;
    duration: RecoveryDuration;
    label: string;
    rolledDie: number;
    total: number;
    remaining: number;
    expiredNames: string[];
    woundSummary?: string;
    needsOneHourChoice?: boolean;
    needsTenHourChoice?: boolean;
    preTenHourWounds?: CypherCharacter['wounds'];
    majorTaskOffered?: boolean;
    perStatBonusNotes?: string[];
    bonusParts?: string[];
    asLastAction?: boolean;
  } | null>(null);
  const [oneActionAsLast, setOneActionAsLast] = useState(false);
  const [currencyDelta, setCurrencyDelta] = useState('');
  const [lastDepletionRoll, setLastDepletionRoll] = useState<{
    artifactId: string;
    artifactName: string;
    depletion: string;
    roll: number;
    dieLabel: string;
    depleted: boolean;
    summary: string;
  } | null>(null);
  const [showPlayerIntrusionForm, setShowPlayerIntrusionForm] = useState(false);
  const [playerIntrusionNote, setPlayerIntrusionNote] = useState('');
  const crdRefPack = useOgCrdReference(showPlayerIntrusionForm);

  const [statusNotice, setStatusNotice] = useState<{ id: number; message: string } | null>(
    null
  );
  const noticeIdRef = useRef(0);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);

  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [showCypherPicker, setShowCypherPicker] = useState(false);
  const [showCustomCypher, setShowCustomCypher] = useState(false);
  const [customCypher, setCustomCypher] = useState<{
    name: string;
    kind: CypherKind;
    powerTier: '' | CypherPowerTier;
    level: number;
    form: string;
    effect: string;
  }>({ name: '', kind: 'subtle', powerTier: '', level: 1, form: '', effect: '' });
  const [showArtifactPicker, setShowArtifactPicker] = useState(false);
  const [showCustomArtifact, setShowCustomArtifact] = useState(false);
  const [customArtifact, setCustomArtifact] = useState<{
    name: string;
    level: number;
    depletion: string;
    form: string;
    effect: string;
    quirk: string;
  }>({ name: '', level: 1, depletion: '1 in 1d20', form: '', effect: '', quirk: '' });

  const focusedTask =
    pendingTasks.find((t) => t.id === focusedTaskId) ?? pendingTasks[0] ?? null;
  const focusedDefenseKind = focusedTask ? taskTypeToDefenseKind(focusedTask.taskType) : undefined;
  const isAttackTaskFocused =
    focusedTask?.taskType === 'attack' || focusedTask?.taskType === 'object_damage';
  const isInitiativeTaskFocused = focusedTask?.taskType === 'initiative';

  const sheetMods = computeCharacterSheetModifiers(character, { crdPack, csrdPack });
  const armorMods = getArmorModifiers(character, sheetMods);
  const weaponsWithUnarmed = ensureUnarmedWeapon(character.inventory.weapons);
  const defenseModifiersByKind = {
    block: getDefenseModifiers(character, 'block', sheetMods),
    dodge: getDefenseModifiers(character, 'dodge', sheetMods),
    might_endure: getDefenseModifiers(character, 'might_endure', sheetMods),
    intellect_resist: getDefenseModifiers(character, 'intellect_resist', sheetMods),
  };
  const initiativeSummary = getInitiativeSummary(character, sheetMods);

  const dead = isCharacterDead(sheetMods.wounds.effectiveTrack);

  const flashNotice = (message: string) => {
    noticeIdRef.current += 1;
    setStatusNotice({ id: noticeIdRef.current, message });
  };

  // --- Stat Pool Adjusters ---
  const adjustPool = (stat: StatName, delta: number) => {
    const block = character.stats[stat];
    const effectiveMax = sheetMods.stats[stat].effectiveMaxPool;
    const nextVal = Math.max(0, Math.min(effectiveMax, block.currentPool + delta));
    onUpdate({
      ...character,
      stats: {
        ...character.stats,
        [stat]: { ...block, currentPool: nextVal },
      },
    });
  };

  // --- Wounds & Direct Pool Damage ---
  const handleAddWound = (severity: WoundSeverity) => {
    // Overflow & death checks use effective max (including ability bonus slots),
    // while persisted character.wounds retains stored base max values cleanly.
    const res = applyWound(sheetMods.wounds.effectiveTrack, severity);
    onUpdate({
      ...character,
      wounds: {
        ...character.wounds,
        minor: { ...character.wounds.minor, current: res.wounds.minor.current },
        moderate: { ...character.wounds.moderate, current: res.wounds.moderate.current },
        major: { ...character.wounds.major, current: res.wounds.major.current },
      },
    });
    if (res.died) {
      flashNotice(`DEAD — Last Major wound slot filled!`);
    } else if (res.appliedChain.length > 0 && res.appliedChain[0] !== severity) {
      flashNotice(
        `${severity.toUpperCase()} bucket full — overflowed to ${res.appliedChain[0].toUpperCase()} wound.`
      );
    }
  };

  const handleRemoveWound = (severity: WoundSeverity, tradeModerateForAllMinor = false) => {
    const next = removeWound(character.wounds, severity, tradeModerateForAllMinor);
    onUpdate({ ...character, wounds: next });
    if (tradeModerateForAllMinor) {
      flashNotice('Traded 1 Moderate treatment to clear all Minor wounds.');
    }
  };

  const handleRallyWound = (severity: WoundSeverity) => {
    const spec = RALLY_SPECS[severity];
    if (!spec || !canRallyWoundInGenre(severity, character.genre)) return;
    const slot = character.wounds[severity];
    if (slot.current <= 0) return;
    const effectiveCost = Math.max(
      0,
      spec.mightCost - sheetMods.wounds.rallyMightCostReduction
    );
    if (character.stats.might.currentPool < effectiveCost) {
      flashNotice(
        `Need ${effectiveCost} Might to rally a ${severity} wound (Edge does not reduce this cost).`
      );
      return;
    }
    const nextWounds = removeWound(character.wounds, severity);
    onUpdate({
      ...character,
      wounds: nextWounds,
      stats: {
        ...character.stats,
        might: {
          ...character.stats.might,
          currentPool: character.stats.might.currentPool - effectiveCost,
        },
      },
    });
    const sevLabel = severity.charAt(0).toUpperCase() + severity.slice(1);
    const reductionSuffix =
      sheetMods.wounds.rallyMightCostReduction > 0
        ? ` (${sheetMods.wounds.rallyReductionSources.map((s) => s.sourceName).join(', ')})`
        : '';
    flashNotice(
      `Rallied ${sevLabel} wound (−${effectiveCost} Might, Edge ignored${reductionSuffix}).`
    );
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'rally',
      label: `Rally ${sevLabel} Wound`,
      stat: 'might',
      poolSpent: effectiveCost,
      succeeded: true,
      summary: `Removed 1 ${severity} wound for ${effectiveCost} Might (Edge does not apply${reductionSuffix})`,
    });
  };

  const handleTreatRoll = (severity: WoundSeverity) => {
    const spec = TREATMENT_SPECS[severity];
    const treatLabel = `Treat ${severity.charAt(0).toUpperCase() + severity.slice(1)} Wound (${spec.time})`;
    const matched = getMatchingSkillsForRoll(character, {
      kind: 'treatment',
      stat: 'intellect',
      label: treatLabel,
      isAttack: false,
    });
    onOpenRoller({
      label: treatLabel,
      kind: 'treatment',
      stat: 'intellect',
      baseDifficulty: spec.difficulty,
      skillSteps: matched.autoSkillSteps,
      treatmentSeverity: severity,
      situationalNotes: [
        spec.note,
        `Time: ${spec.time}`,
        ...sheetMods.wounds.treatmentNotes.map((n) => n.label),
      ],
    });
  };

  // --- Use Non-Rollable Action Ability (Spend Pool & Log) ---
  const handleUseAbility = (ability: CharacterAbility, chosenStat?: StatName) => {
    const costStat = chosenStat ?? ability.cost?.stat;
    const rawCost = ability.cost?.amount ?? 0;
    const minorWoundCost = ability.cost?.minorWoundCost ?? 0;
    const effectiveEdge = costStat ? sheetMods.stats[costStat].effectiveEdge : 0;
    const netCost =
      costStat && rawCost > 0
        ? getEffectivePoolCost(rawCost, 0, effectiveEdge)
        : 0;

    if (costStat && netCost > 0) {
      const block = character.stats[costStat];
      if (block.currentPool < netCost) {
        flashNotice(
          `Need ${netCost} ${STAT_CONFIG[costStat].label} to use ${ability.name} (current: ${block.currentPool}).`
        );
        return;
      }
    }

    let nextWounds = character.wounds;
    if (minorWoundCost > 0) {
      for (let i = 0; i < minorWoundCost; i++) {
        nextWounds = applyWound(
          {
            ...sheetMods.wounds.effectiveTrack,
            minor: { ...sheetMods.wounds.effectiveTrack.minor, current: nextWounds.minor.current },
            moderate: {
              ...sheetMods.wounds.effectiveTrack.moderate,
              current: nextWounds.moderate.current,
            },
            major: { ...sheetMods.wounds.effectiveTrack.major, current: nextWounds.major.current },
          },
          'minor'
        ).wounds;
      }
    }

    if ((costStat && netCost > 0) || minorWoundCost > 0) {
      onUpdate({
        ...character,
        ...(costStat && netCost > 0
          ? {
              stats: {
                ...character.stats,
                [costStat]: {
                  ...character.stats[costStat],
                  currentPool: character.stats[costStat].currentPool - netCost,
                },
              },
            }
          : {}),
        ...(minorWoundCost > 0
          ? {
              wounds: {
                ...character.wounds,
                minor: { ...character.wounds.minor, current: nextWounds.minor.current },
                moderate: { ...character.wounds.moderate, current: nextWounds.moderate.current },
                major: { ...character.wounds.major, current: nextWounds.major.current },
              },
            }
          : {}),
      });
    }

    const costParts: string[] = [];
    if (costStat && rawCost > 0) {
      costParts.push(
        `−${netCost} ${STAT_CONFIG[costStat].label}${netCost !== rawCost ? ` (raw ${rawCost}, Edge ${effectiveEdge})` : ''}`
      );
    }
    if (minorWoundCost > 0) {
      costParts.push(`+${minorWoundCost} minor wound${minorWoundCost > 1 ? 's' : ''}`);
    }
    const costSummary = costParts.length > 0 ? costParts.join(', ') : 'No Pool cost';

    flashNotice(`Used ${ability.name} (${costSummary}).`);
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'custom',
      label: ability.name,
      stat: costStat,
      poolSpent: netCost > 0 ? netCost : undefined,
      succeeded: true,
      summary: `Used ability (${costSummary})`,
    });
  };

  // --- Defense Split Quick Rolls ---
  const handleDefenseRoll = (kind: DefenseKind) => {
    const def = defenseModifiersByKind[kind];
    const matchesFocused =
      focusedTask &&
      (focusedDefenseKind === kind ||
        (focusedTask.isConventionalAttack && (kind === 'block' || kind === 'dodge')));
    if (focusedTask && matchesFocused) {
      onOpenRoller(
        buildGmTaskPreset(focusedTask, character, {
          defenseKind: kind,
          label: `Defend: ${DEFENSE_LABELS[kind]} — ${focusedTask.title ?? focusedTask.description.slice(0, 32)}`,
        })
      );
      return;
    }
    onOpenRoller({
      label: `Defend: ${DEFENSE_LABELS[kind]}`,
      kind: 'defense',
      stat: def.stat,
      baseDifficulty: 3,
      skillSteps: def.skillSteps,
      assetSteps: def.assetSteps,
      situationalSteps: def.situationalSteps,
      situationalNotes: def.notes,
      defenseKind: kind,
    });
  };

  // --- Initiative Quick Roll ---
  const handleInitiativeRoll = () => {
    if (isInitiativeTaskFocused && focusedTask) {
      onOpenRoller(buildGmTaskPreset(focusedTask, character));
      return;
    }
    onOpenRoller({
      label: 'Initiative',
      kind: 'task',
      stat: 'speed',
      baseDifficulty: 3,
      isInitiative: true,
    });
  };

  // --- Recovery Rolls ---
  useEffect(() => {
    if (!pendingRecovery) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingRecovery(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingRecovery]);

  const handleUseRecovery = (slot: EffectiveRecoverySlot) => {
    if (slot.used || slot.disabledBySource) return;
    const d6 = rollD6();
    const recBonus = sheetMods.recoveries.effectiveBonus;
    const asLastAction = slot.duration === 'one_action' && oneActionAsLast;
    const lastActionBonus = asLastAction ? 2 : 0;
    const total = d6 + character.tier + recBonus + lastActionBonus;
    const fmtBonusPart = (value: number, sourceName: string) =>
      `${value >= 0 ? `+${value}` : `−${Math.abs(value)}`} from ${sourceName}`;
    const attributedBaseSum = sheetMods.recoveries.baseBreakdown.reduce(
      (sum, s) => sum + s.value,
      0
    );
    const unattributedBaseBonus =
      sheetMods.recoveries.baseBonus - attributedBaseSum;
    const bonusParts: string[] = [
      ...sheetMods.recoveries.baseBreakdown.map((src) =>
        fmtBonusPart(src.value, src.sourceName)
      ),
      ...(unattributedBaseBonus !== 0
        ? [fmtBonusPart(unattributedBaseBonus, 'Sheet / Advancement')]
        : []),
      ...sheetMods.recoveries.bonusSources.map((src) =>
        fmtBonusPart(src.value, src.sourceName)
      ),
      ...(lastActionBonus > 0 ? ['+2 from Last Action'] : []),
    ];
    const { remaining: remainingEffects, expired } = expireActiveEffectsForRecovery(
      character.activeEffects,
      slot.duration
    );

    const hasStoredSlot = character.recoveries.slots.some((s) => s.id === slot.id);
    const nextSlots: RecoveryRollSlot[] = hasStoredSlot
      ? character.recoveries.slots.map((s) =>
          s.id === slot.id ? { ...s, used: true } : s
        )
      : [
          ...character.recoveries.slots,
          { id: slot.id, duration: slot.duration, used: true, label: slot.label },
        ];

    // Apply per-stat automatic recovery extras (Always Mighty/Speedy/Witty, D'nec, Superheroics)
    const nextStats = {
      might: { ...character.stats.might },
      speed: { ...character.stats.speed },
      intellect: { ...character.stats.intellect },
    };
    const perStatBonusNotes: string[] = [];
    for (const st of ['might', 'speed', 'intellect'] as StatName[]) {
      const extra = sheetMods.recoveries.perStatExtra[st];
      if (extra.amount > 0) {
        const effMax = sheetMods.stats[st].effectiveMaxPool;
        const missing = Math.max(0, effMax - nextStats[st].currentPool);
        const restored = Math.min(missing, extra.amount);
        nextStats[st].currentPool += restored;
        const names = extra.sources.map((s) => s.sourceName).join(', ');
        perStatBonusNotes.push(
          `+${restored}/${extra.amount} ${STAT_CONFIG[st].label} (${names})`
        );
      }
    }

    let nextWounds = character.wounds;
    let woundSummary: string | undefined;
    let needsOneHourChoice = false;
    let needsTenHourChoice = false;
    let preTenHourWounds: CypherCharacter['wounds'] | undefined;
    let majorTaskOffered = false;

    if (slot.duration === 'ten_minute' && character.wounds.minor.current > 0) {
      const count = character.wounds.minor.current;
      nextWounds = {
        ...character.wounds,
        minor: { ...character.wounds.minor, current: 0 },
      };
      woundSummary = `Removed all minor wounds (${count})`;
    } else if (slot.duration === 'one_hour') {
      if (character.wounds.minor.current > 0 || character.wounds.moderate.current > 0) {
        needsOneHourChoice = true;
      }
    } else if (slot.duration === 'ten_hour') {
      const minorCount = character.wounds.minor.current;
      const modCount = character.wounds.moderate.current;
      if (minorCount > 0 && modCount > 0) {
        preTenHourWounds = {
          minor: { ...character.wounds.minor },
          moderate: { ...character.wounds.moderate },
          major: { ...character.wounds.major },
          ...(character.wounds.notes ? { notes: { ...character.wounds.notes } } : {}),
        };
        needsTenHourChoice = true;
      } else if (minorCount > 0 || modCount > 0) {
        nextWounds = {
          ...character.wounds,
          minor: { ...character.wounds.minor, current: 0 },
          moderate: { ...character.wounds.moderate, current: 0 },
        };
        const parts: string[] = [];
        if (minorCount > 0) parts.push(`${minorCount} minor`);
        if (modCount > 0) parts.push(`${modCount} moderate`);
        woundSummary = `Removed all minor & moderate wounds (${parts.join(', ')})`;
      }
      if (character.wounds.major.current > 0) {
        majorTaskOffered = true;
      }
    }

    onUpdate({
      ...character,
      stats: nextStats,
      wounds: nextWounds,
      recoveries: { ...character.recoveries, slots: nextSlots },
      activeEffects: remainingEffects,
    });

    if (asLastAction) {
      setOneActionAsLast(false);
    }

    const slotLabel = slot.label || RECOVERY_DURATION_LABELS[slot.duration];
    setPendingRecovery({
      slotId: slot.id,
      duration: slot.duration,
      label: asLastAction ? `${slotLabel} (Last Action)` : slotLabel,
      rolledDie: d6,
      total,
      remaining: total,
      expiredNames: expired.map((e) => e.name),
      woundSummary,
      needsOneHourChoice,
      needsTenHourChoice,
      preTenHourWounds,
      majorTaskOffered,
      perStatBonusNotes: perStatBonusNotes.length > 0 ? perStatBonusNotes : undefined,
      bonusParts: bonusParts.length > 0 ? bonusParts : undefined,
      asLastAction,
    });

    const bonusDetail =
      bonusParts.length > 0
        ? ` ${bonusParts.map((p) => `(${p})`).join(' ')}`
        : recBonus
          ? ` (${recBonus > 0 ? `+${recBonus}` : `−${Math.abs(recBonus)}`})`
          : '';
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'recovery',
      label: `Recovery Roll (${asLastAction ? `${slotLabel}, Last Action` : slotLabel})`,
      dieLabel: '1d6',
      dieValue: d6,
      summary: `Healed ${total} points (1d6:${d6} + Tier ${character.tier}${bonusDetail})${perStatBonusNotes.length > 0 ? ` · Auto: ${perStatBonusNotes.join(', ')}` : ''}${woundSummary ? ` · ${woundSummary}` : ''}${expired.length > 0 ? ` · Ended: ${expired.map((e) => e.name).join(', ')}` : ''}`,
    });
  };

  const handleOneHourWoundChoice = (choice: 'moderate' | 'minor') => {
    if (!pendingRecovery?.needsOneHourChoice) return;
    let nextWounds = character.wounds;
    let summary = '';
    if (choice === 'moderate' && character.wounds.moderate.current > 0) {
      nextWounds = removeWound(character.wounds, 'moderate');
      summary = 'Removed 1 moderate wound';
    } else if (choice === 'minor' && character.wounds.minor.current > 0) {
      const count = character.wounds.minor.current;
      nextWounds = {
        ...character.wounds,
        minor: { ...character.wounds.minor, current: 0 },
      };
      summary = `Removed all minor wounds (${count})`;
    } else {
      return;
    }
    onUpdate({ ...character, wounds: nextWounds });
    flashNotice(`1-Hour Recovery: ${summary}.`);
    setPendingRecovery((prev) =>
      prev
        ? {
            ...prev,
            needsOneHourChoice: false,
            woundSummary: summary,
          }
        : null
    );
  };

  const handleTenHourWoundChoice = (choice: 'all' | 'swap_moderate_for_minor') => {
    if (!pendingRecovery?.needsTenHourChoice) return;
    const base = pendingRecovery.preTenHourWounds ?? character.wounds;
    let nextWounds = base;
    let summary = '';
    if (choice === 'all') {
      const minorCount = base.minor.current;
      const modCount = base.moderate.current;
      nextWounds = {
        ...base,
        minor: { ...base.minor, current: 0 },
        moderate: { ...base.moderate, current: 0 },
      };
      summary = `Removed all minor (${minorCount}) & moderate (${modCount}) wounds`;
    } else {
      const minorCount = base.minor.current;
      const nextMod = Math.max(0, base.moderate.current - 1);
      nextWounds = {
        ...base,
        minor: { ...base.minor, current: 0 },
        moderate: { ...base.moderate, current: nextMod },
      };
      summary = `Swapped 1 moderate removal for all minor wounds (${minorCount} minor cleared; ${nextMod} moderate remaining)`;
    }
    onUpdate({ ...character, wounds: nextWounds });
    flashNotice(`10-Hour Recovery: ${summary}.`);
    setPendingRecovery((prev) =>
      prev
        ? {
            ...prev,
            needsTenHourChoice: false,
            woundSummary: summary,
          }
        : null
    );
  };

  const handleTenHourMajorTask = () => {
    if (character.wounds.major.current <= 0) return;
    onOpenRoller({
      label: 'Ten-Hour Recovery: Remove Major Wound',
      kind: 'recovery',
      stat: 'might',
      baseDifficulty: 6,
      treatmentSeverity: 'major',
      situationalNotes: ['On a success, remove one major wound.'],
    });
  };

  const allocateRecoveryPoint = (stat: StatName) => {
    if (!pendingRecovery || pendingRecovery.remaining <= 0) return;
    const block = character.stats[stat];
    const effectiveMax = sheetMods.stats[stat].effectiveMaxPool;
    if (block.currentPool >= effectiveMax) return;
    onUpdate({
      ...character,
      stats: {
        ...character.stats,
        [stat]: { ...block, currentPool: block.currentPool + 1 },
      },
    });
    setPendingRecovery((prev) =>
      prev
        ? {
            ...prev,
            remaining: prev.remaining - 1,
          }
        : null
    );
  };

  const handleResetRecoveries = () => {
    onUpdate({
      ...character,
      recoveries: {
        ...character.recoveries,
        slots: character.recoveries.slots
          .filter((s) => !s.id.startsWith('rec_extra_'))
          .map((s) => ({ ...s, used: false })),
      },
    });
    setPendingRecovery(null);
  };

  // --- Recovery Roll XP Reroll (1 XP, keep better result) ---
  const handleRerollRecovery = () => {
    if (!pendingRecovery) return;
    if (character.advancement.xpCurrent < 1) {
      flashNotice('Need at least 1 XP to reroll a recovery roll.');
      return;
    }
    const newDie = rollD6();
    const keptDie = Math.max(pendingRecovery.rolledDie, newDie);
    const delta = keptDie - pendingRecovery.rolledDie;
    const keptNote =
      delta > 0
        ? `Rerolled d6: ${newDie} (beat ${pendingRecovery.rolledDie}, +${delta} pts!)`
        : `Rerolled d6: ${newDie} (kept previous ${pendingRecovery.rolledDie})`;

    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        xpCurrent: Math.max(0, character.advancement.xpCurrent - 1),
      },
    });

    setPendingRecovery({
      ...pendingRecovery,
      rolledDie: keptDie,
      total: pendingRecovery.total + delta,
      remaining: pendingRecovery.remaining + delta,
    });

    flashNotice(`${pendingRecovery.label}: ${keptNote}`);
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'recovery',
      label: `${pendingRecovery.label} (XP Reroll)`,
      dieLabel: 'd6',
      dieValue: newDie,
      succeeded: delta > 0,
      summary: `${keptNote} · Total ${pendingRecovery.total + delta} (−1 XP)`,
    });
  };

  // --- Artifacts Depletion Roll ---
  const handleRollDepletion = (artifactId: string) => {
    const art = character.artifacts.find((a) => a.id === artifactId);
    if (!art) return;
    const res = rollArtifactDepletion(art.depletion);

    setLastDepletionRoll({
      artifactId: art.id,
      artifactName: art.name,
      depletion: art.depletion,
      roll: res.roll,
      dieLabel: res.dieLabel,
      depleted: res.depleted,
      summary: res.summary,
    });

    if (res.depleted) {
      onUpdate({
        ...character,
        artifacts: character.artifacts.map((a) =>
          a.id === artifactId ? { ...a, depleted: true } : a
        ),
      });
      flashNotice(`${art.name} DEPLETED (${res.summary})!`);
    } else if (res.gmIntrusion) {
      flashNotice(`${art.name} GM INTRUSION (${res.summary})`);
    } else {
      flashNotice(`${art.name}: ${res.summary}`);
    }

    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'depletion',
      label: `Depletion: ${art.name}`,
      dieLabel: res.dieLabel,
      dieValue: res.roll,
      succeeded: !res.depleted && !res.gmIntrusion,
      summary: res.summary,
    });
  };

  const handleRerollDepletion = () => {
    if (!lastDepletionRoll) return;
    if (character.advancement.xpCurrent < 1) {
      flashNotice('Need at least 1 XP to reroll artifact depletion.');
      return;
    }
    const art = character.artifacts.find((a) => a.id === lastDepletionRoll.artifactId);
    if (!art) return;

    const res = rollArtifactDepletion(art.depletion);
    const savedFromDepletion = lastDepletionRoll.depleted && !res.depleted;
    const keptDepleted = lastDepletionRoll.depleted && res.depleted;
    const keptRoll = savedFromDepletion || !lastDepletionRoll.depleted ? res.roll : lastDepletionRoll.roll;
    const note = savedFromDepletion
      ? `Saved from depletion! Rolled ${res.roll} on ${res.dieLabel} (beat ${lastDepletionRoll.roll}).`
      : keptDepleted
        ? `Still depleted (rolled ${res.roll} on ${res.dieLabel}; kept worse/same state).`
        : `Safe (rolled ${res.roll} on ${res.dieLabel}).`;

    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        xpCurrent: Math.max(0, character.advancement.xpCurrent - 1),
      },
      artifacts: savedFromDepletion
        ? character.artifacts.map((a) =>
            a.id === art.id ? { ...a, depleted: false } : a
          )
        : character.artifacts,
    });

    setLastDepletionRoll({
      ...lastDepletionRoll,
      roll: keptRoll,
      depleted: keptDepleted,
      summary: note,
    });

    flashNotice(`${art.name}: ${note}`);
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'depletion',
      label: `Depletion Reroll: ${art.name}`,
      dieLabel: res.dieLabel,
      dieValue: res.roll,
      succeeded: !keptDepleted,
      summary: `${note} (−1 XP)`,
    });
  };

  // --- Shield Wound Track Controls ---
  const handleToggleShieldWound = (
    shieldId: string,
    severity: 'minor' | 'moderate' | 'major',
    pipIndex: number
  ) => {
    const maxWounds = getShieldMaxWounds(character);
    onUpdate({
      ...character,
      inventory: {
        ...character.inventory,
        shields: character.inventory.shields.map((s) => {
          if (s.id !== shieldId) return s;
          const current = getShieldWounds(s, maxWounds);
          const filled = pipIndex < current[severity];
          const next = filled
            ? removeWoundFromShield(s, severity, maxWounds)
            : applyWoundToShield(s, severity, maxWounds).shield;
          return next;
        }),
      },
    });
  };

  const handleResetShield = (shieldId: string) => {
    onUpdate({
      ...character,
      inventory: {
        ...character.inventory,
        shields: character.inventory.shields.map((s) =>
          s.id === shieldId
            ? { ...s, wounds: { minor: 0, moderate: 0, major: 0 }, status: 'intact' }
            : s
        ),
      },
    });
  };

  // --- Cypher Use (logged) & Discard (silent) ---
  const handleUseCypher = (cypher: CypherItem) => {
    onUpdate({
      ...character,
      cyphers: character.cyphers.filter((c) => c.id !== cypher.id),
    });
    const meta = [
      cypher.powerTier ? `${cypher.powerTier} · Lvl ${cypher.level}` : `Lvl ${cypher.level}`,
      cypher.isPowerBoost ? 'Power Boost' : cypher.kind,
    ].join(' · ');
    onLogRoll({
      id: makeId('log'),
      timestamp: new Date().toISOString(),
      entryType: 'cypher_used',
      characterId: character.id,
      characterName: character.name,
      kind: 'custom',
      label: cypher.name,
      summary: `[${meta}] ${cypher.effect}`,
    });
    flashNotice(`Used cypher: ${cypher.name}`);
  };

  const removeCypher = (cypherId: string) => {
    onUpdate({
      ...character,
      cyphers: character.cyphers.filter((c) => c.id !== cypherId),
    });
  };

  // --- Player Intrusion (1 XP) ---
  const handlePlayerIntrusion = () => {
    if (character.advancement.xpCurrent < 1) {
      flashNotice('Need at least 1 XP for a Player Intrusion.');
      return;
    }
    const reason = playerIntrusionNote.trim() || 'Player altered circumstances (no action required)';
    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        xpCurrent: Math.max(0, character.advancement.xpCurrent - 1),
      },
    });
    onLogRoll({
      id: makeId('log'),
      timestamp: new Date().toISOString(),
      entryType: 'player_intrusion',
      characterId: character.id,
      characterName: character.name,
      kind: 'custom',
      label: 'Player Intrusion',
      summary: reason,
    });
    setPlayerIntrusionNote('');
    setShowPlayerIntrusionForm(false);
    flashNotice('Player Intrusion triggered (−1 XP)');
  };

  const removeArtifact = (artifactId: string) => {
    onUpdate({
      ...character,
      artifacts: character.artifacts.filter((a) => a.id !== artifactId),
    });
  };

  const removeGear = (gearId: string) => {
    onUpdate({
      ...character,
      inventory: {
        ...character.inventory,
        gear: character.inventory.gear.filter((g) => g.id !== gearId),
      },
    });
  };

  const removeActiveEffect = (effectId: string) => {
    onUpdate({
      ...character,
      activeEffects: (character.activeEffects ?? []).filter((e) => e.id !== effectId),
    });
  };

  // --- XP & Resource Points Adjusters ---
  const adjustXp = (delta: number) => {
    const nextCurrent = Math.max(0, character.advancement.xpCurrent + delta);
    const nextTotal =
      delta > 0
        ? character.advancement.xpTotalEarned + delta
        : character.advancement.xpTotalEarned;
    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        xpCurrent: nextCurrent,
        xpTotalEarned: nextTotal,
      },
    });
  };

  const adjustResourcePoints = (delta: number) => {
    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        resourcePoints: Math.max(0, character.advancement.resourcePoints + delta),
      },
    });
  };

  const adjustCurrency = (delta: number) => {
    const prev = character.inventory.currency.amount || 0;
    const next = Math.max(0, prev + delta);
    if (next === prev) return;
    onUpdate({
      ...character,
      inventory: {
        ...character.inventory,
        currency: {
          ...character.inventory.currency,
          amount: next,
        },
      },
    });
    const unit = character.inventory.currency.unitName || 'Currency';
    const applied = next - prev;
    flashNotice(
      `${applied > 0 ? `+${applied}` : `−${Math.abs(applied)}`} ${unit} (now ${next}).`
    );
  };

  const currentTierRecord = getCurrentTierRecord(character);
  const readyForTierUp = canAdvanceToNextTier(character);

  const handleProgressionUpdate = (updated: CypherCharacter, notice?: string) => {
    onUpdate(updated);
    if (notice) flashNotice(notice);
  };

  const handleUndoAdvancement = (choiceIndex: number) => {
    const result = undoAdvancementChoice(character, choiceIndex);
    if (result.error) {
      flashNotice(result.error);
      return;
    }
    onUpdate(result.character);
    flashNotice(result.summary);
  };

  return (
    <>
      {statusNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[min(calc(100%-2rem),32rem)] px-4 py-2.5 rounded-lg bg-violet-950/90 border border-violet-500/70 text-violet-100 text-xs shadow-lg shadow-black/50 backdrop-blur-sm flex items-center justify-between gap-3"
        >
          <span>{statusNotice.message}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-violet-300 hover:text-white shrink-0"
            aria-label="Dismiss notification"
          >
            &times;
          </button>
        </div>
      )}
      <div className="space-y-4">
        {/* Status / Death Banners */}
        {dead && (
          <div className="px-3 py-2 rounded-lg bg-red-950/70 border border-red-600 text-red-200 text-xs font-bold flex items-center justify-between">
            <span>CHARACTER DEAD — Last Major wound slot is filled.</span>
          </div>
        )}

      {/* Pending GM Task Alerts */}
      <PendingGmTasksPanel
        character={character}
        sheetMods={sheetMods}
        pendingTasks={pendingTasks}
        focusedTask={focusedTask}
        statConfig={STAT_CONFIG}
        allCharacters={allCharacters}
        onAddCoopAction={onAddCoopAction}
        onSelectFocusedTask={setFocusedTaskId}
        onOpenRoller={onOpenRoller}
        onCancelTask={onCancelTask}
      />

      {/* Top Grid: Stats & Wounds / Defense & Recoveries */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Column 1: Stats & Core Counters */}
        <div className="space-y-4">
          {/* Stats & Pools */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
              <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Stats, Pools & Edge
              </h3>
              {(character.wounds.major.current > 0 ||
                sheetMods.wounds.lastModerateWoundPenalty > 0) && (
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
                  {sheetMods.wounds.lastModerateWoundPenalty > 0 && (
                    <span
                      className="text-amber-400"
                      title="OG-CRD: When your last Moderate wound box is filled, all tasks are hindered by 1 step"
                    >
                      Last Moderate Wound: −1 step
                    </span>
                  )}
                  <span
                    className={
                      sheetMods.wounds.effectiveTotalWoundPenalty > 0
                        ? 'text-red-400'
                        : 'text-emerald-400'
                    }
                    title={
                      sheetMods.wounds.ignoredHindranceSources.length > 0
                        ? `Total raw hindrance: ${character.wounds.major.current + sheetMods.wounds.lastModerateWoundPenalty}. Reduced by: ${sheetMods.wounds.ignoredHindranceSources.map((s) => s.label).join(', ')}`
                        : undefined
                    }
                  >
                    Wound Penalty:{' '}
                    {sheetMods.wounds.effectiveTotalWoundPenalty > 0
                      ? `−${sheetMods.wounds.effectiveTotalWoundPenalty} step${sheetMods.wounds.effectiveTotalWoundPenalty > 1 ? 's' : ''}`
                      : '0 penalty'}
                    {sheetMods.wounds.ignoredMajorWoundHindrance > 0 && (
                      <span className="text-emerald-300 font-normal ml-1">
                        ({Math.min(
                          character.wounds.major.current + sheetMods.wounds.lastModerateWoundPenalty,
                          sheetMods.wounds.ignoredMajorWoundHindrance
                        )} ignored ·{' '}
                        {sheetMods.wounds.ignoredHindranceSources.map((s) => s.sourceName).join(', ')})
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>
            <div className="space-y-2.5">
              {(['might', 'speed', 'intellect'] as StatName[]).map((stat) => {
                const cfg = STAT_CONFIG[stat];
                const block = character.stats[stat];
                const effStat = sheetMods.stats[stat];
                const pct =
                  effStat.effectiveMaxPool > 0
                    ? Math.min(100, (block.currentPool / effStat.effectiveMaxPool) * 100)
                    : 0;
                const speedArmorPen =
                  stat === 'speed' && armorMods.unproficientSpeedPenalty > 0;
                const isStatHighlighted = focusedTask?.stat === stat;

                return (
                  <div
                    key={stat}
                    className={`p-2.5 rounded-lg bg-zinc-950/60 border transition-all ${
                      isStatHighlighted
                        ? 'border-amber-400 ring-2 ring-amber-500/40 shadow-[0_0_16px_rgba(245,158,11,0.18)]'
                        : cfg.border
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-zinc-100">{cfg.label}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded ${
                            effStat.edgeBonus > 0
                              ? 'bg-violet-950/70 border border-violet-700/70 text-violet-200 font-semibold'
                              : 'bg-zinc-800 text-zinc-300'
                          }`}
                          title={
                            effStat.edgeSources.length > 0
                              ? `Base Edge ${effStat.baseEdge} + ${effStat.edgeSources.map((s) => `${s.label}${s.qualifier ? ` (${s.qualifier})` : ''}`).join(', ')}`
                              : undefined
                          }
                        >
                          Edge {effStat.effectiveEdge}
                        </span>
                        {isStatHighlighted && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/60 text-amber-200 font-bold uppercase tracking-wider">
                            GM Task
                          </span>
                        )}
                        {speedArmorPen && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-800/60 text-amber-300">
                            −{armorMods.unproficientSpeedPenalty} Armor
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => adjustPool(stat, -1)}
                          className="w-6 h-6 rounded bg-zinc-800 hover:bg-zinc-700 text-xs font-bold"
                          title={`Spend 1 ${cfg.label}`}
                        >
                          −
                        </button>
                        <span
                          className={`min-w-[3.5rem] text-center text-base font-bold ${cfg.color}`}
                          title={
                            effStat.poolSources.length > 0
                              ? `Base max ${effStat.baseMaxPool} + ${effStat.poolSources.map((s) => s.label).join(', ')}`
                              : undefined
                          }
                        >
                          {block.currentPool}
                          <span
                            className={`text-xs ${
                              effStat.poolBonus > 0 ? 'text-violet-300' : 'text-zinc-600'
                            }`}
                          >
                            /{effStat.effectiveMaxPool}
                          </span>
                        </span>
                        <button
                          onClick={() => adjustPool(stat, 1)}
                          className="w-6 h-6 rounded bg-zinc-800 hover:bg-zinc-700 text-xs font-bold"
                          title={`Restore 1 ${cfg.label}`}
                        >
                          +
                        </button>
                        <button
                          onClick={() =>
                            isStatHighlighted && focusedTask
                              ? onOpenRoller(
                                  buildGmTaskPreset(focusedTask, character, { stat })
                                )
                              : onOpenRoller({
                                  label: `${cfg.label} Task`,
                                  kind: 'task',
                                  stat,
                                  baseDifficulty: 3,
                                })
                          }
                          className={`ml-1 px-2.5 py-1 rounded text-white text-[10px] font-bold ${
                            isStatHighlighted
                              ? 'bg-amber-600 hover:bg-amber-500'
                              : 'bg-violet-600/80 hover:bg-violet-500'
                          }`}
                        >
                          Roll
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${cfg.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {(effStat.poolSources.length > 0 || effStat.edgeSources.length > 0) && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {effStat.poolSources.map((src, idx) => (
                          <span
                            key={`pool-${src.sourceId}-${idx}`}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/50 border border-violet-800/60 text-violet-200"
                            title={`Pool max bonus from ${src.sourceKind}: ${src.sourceName}`}
                          >
                            +{src.value} Pool · {src.sourceName}
                            {src.sourceKind === 'artifact' ? ' (Artifact)' : ''}
                          </span>
                        ))}
                        {effStat.edgeSources.map((src, idx) => (
                          <span
                            key={`edge-${src.sourceId}-${idx}`}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/50 border border-sky-800/60 text-sky-200"
                            title={`Edge bonus from ${src.sourceKind}: ${src.sourceName}`}
                          >
                            +{src.value} Edge · {src.sourceName}
                            {src.qualifier ? ` (${src.qualifier})` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Core Counters */}
          <div className="grid grid-cols-4 gap-2">
            <CounterBox label="Tier" value={character.tier} />
            <CounterBox
              label="Max Effort"
              value={character.maxEffort}
              sublabel={
                sheetMods.effortBonuses.length > 0
                  ? sheetMods.effortBonuses.map((e) => e.label).join('; ')
                  : undefined
              }
            />
            <div className="bg-zinc-950/60 border border-zinc-800 p-2 rounded-lg text-center">
              <p className="text-[9px] text-zinc-500 uppercase tracking-wider">XP</p>
              <div className="flex items-center justify-center gap-1.5 mt-0.5">
                <button
                  onClick={() => adjustXp(-1)}
                  className="text-xs px-1.5 rounded bg-zinc-800 hover:bg-zinc-700"
                >
                  −
                </button>
                <span className="text-base font-bold text-violet-300">
                  {character.advancement.xpCurrent}
                </span>
                <button
                  onClick={() => adjustXp(1)}
                  className="text-xs px-1.5 rounded bg-zinc-800 hover:bg-zinc-700"
                >
                  +
                </button>
              </div>
            </div>
            <div className="bg-zinc-950/60 border border-zinc-800 p-2 rounded-lg text-center">
              <p className="text-[9px] text-zinc-500 uppercase tracking-wider">Resources</p>
              <div className="flex items-center justify-center gap-1.5 mt-0.5">
                <button
                  onClick={() => adjustResourcePoints(-1)}
                  className="text-xs px-1.5 rounded bg-zinc-800 hover:bg-zinc-700"
                >
                  −
                </button>
                <span className="text-base font-bold text-amber-300">
                  {character.advancement.resourcePoints}
                </span>
                <button
                  onClick={() => adjustResourcePoints(1)}
                  className="text-xs px-1.5 rounded bg-zinc-800 hover:bg-zinc-700"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {character.genre === 'superheroes' && character.superheroRank !== undefined && (
            <div className="px-3 py-1.5 rounded bg-zinc-950/60 border border-zinc-800 text-xs flex justify-between">
              <span className="text-zinc-400">Superhero Campaign Rank</span>
              <span className="font-bold text-amber-300">Rank {character.superheroRank} / 5</span>
            </div>
          )}

          {sheetMods.unconfiguredChoices.length > 0 && (
            <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/25 border border-amber-800/50 text-[10px] text-amber-200/90 space-y-0.5">
              <div className="font-bold text-amber-300">Ability Choices Needed (Edit Sheet)</div>
              {sheetMods.unconfiguredChoices.map((c) => (
                <div key={c.sourceId}>• {c.label}</div>
              ))}
            </div>
          )}

        </div>

        {/* Column 2: Wounds Track, Defense Split & Recoveries */}
        <div className="space-y-4">
          {/* Wounds Track (2026) */}
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Wounds (Overflow: Minor → Moderate → Major)
              </h3>
              {sheetMods.wounds.freeRallySources.length > 0 && (
                <span
                  className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 font-semibold"
                  title={sheetMods.wounds.freeRallySources.map((s) => s.label).join('; ')}
                >
                  {sheetMods.wounds.freeRallySources[0].label}
                </span>
              )}
            </div>

            {(['minor', 'moderate', 'major'] as WoundSeverity[]).map((sev) => {
              const slot = character.wounds[sev];
              const effWound = sheetMods.wounds[sev];
              const spec = TREATMENT_SPECS[sev];
              const rally = RALLY_SPECS[sev];
              const effectiveRallyCost = rally
                ? Math.max(0, rally.mightCost - sheetMods.wounds.rallyMightCostReduction)
                : 0;
              const hasWound = slot.current > 0;
              const canAffordRally = rally
                ? character.stats.might.currentPool >= effectiveRallyCost
                : false;
              const pipActive =
                sev === 'minor'
                  ? 'bg-amber-400 border-amber-300'
                  : sev === 'moderate'
                    ? 'bg-orange-500 border-orange-400'
                    : 'bg-red-600 border-red-400';

              // Map each bonus slot index (>= effWound.baseMax) to the ability/source granting it
              const bonusSlotOwners: string[] = [];
              for (const src of effWound.bonusSources) {
                for (let k = 0; k < src.value; k++) {
                  bonusSlotOwners.push(src.sourceName);
                }
              }

              const showIgnoredMinor =
                sev === 'minor' && sheetMods.wounds.ignoresMinorWounds.length > 0;
              const hasAttribution =
                effWound.bonusSources.length > 0 ||
                effWound.baseBreakdown.length > 0 ||
                showIgnoredMinor;

              return (
                <div key={sev} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-16 font-bold capitalize text-zinc-200">{sev}</span>
                      <div className="flex flex-wrap gap-1">
                        {Array.from({ length: effWound.effectiveMax }).map((_, i) => {
                          const isBonusSlot = i >= effWound.baseMax;
                          const ownerName = isBonusSlot
                            ? bonusSlotOwners[i - effWound.baseMax]
                            : undefined;
                          return (
                            <button
                              key={i}
                              onClick={() =>
                                i < slot.current ? handleRemoveWound(sev) : handleAddWound(sev)
                              }
                              className={`w-4 h-4 rounded-sm border transition-colors ${
                                i < slot.current
                                  ? pipActive
                                  : isBonusSlot
                                    ? 'bg-violet-950/40 border-violet-500/80 hover:border-violet-300'
                                    : 'bg-zinc-900 border-zinc-700 hover:border-zinc-500'
                              }`}
                              title={
                                isBonusSlot && ownerName
                                  ? `Bonus ${sev} wound slot ${i + 1} (from ${ownerName})`
                                  : `${sev} wound slot ${i + 1}`
                              }
                            />
                          );
                        })}
                      </div>
                      <span
                        className={`text-[10px] tabular-nums ${
                          effWound.bonusMax > 0 ? 'text-violet-300 font-semibold' : 'text-zinc-500'
                        }`}
                        title={
                          effWound.bonusMax > 0
                            ? `Base ${effWound.baseMax} + ${effWound.bonusSources.map((s) => s.label).join(', ')}`
                            : undefined
                        }
                      >
                        {slot.current}/{effWound.effectiveMax}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {canRallyWoundInGenre(sev, character.genre) && (
                        <button
                          onClick={() => handleRallyWound(sev)}
                          disabled={!hasWound || !canAffordRally}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                            sheetMods.wounds.rallyMightCostReduction > 0
                              ? 'bg-emerald-950/60 border border-emerald-700/60 hover:bg-emerald-900/60 text-emerald-300'
                              : 'bg-zinc-800 hover:bg-orange-700/60 text-orange-300'
                          }`}
                          title={`Rally: ${effectiveRallyCost} Might (Edge ignored · ${rally.time})${
                            rally.genreRestricted ? ' · Genre-restricted (Superheroes)' : ''
                          }${
                            sheetMods.wounds.rallyMightCostReduction > 0
                              ? ` · Reduced by ${sheetMods.wounds.rallyMightCostReduction} (${sheetMods.wounds.rallyReductionSources.map((s) => s.sourceName).join(', ')})`
                              : ''
                          }`}
                        >
                          Rally {effectiveRallyCost}M{rally.genreRestricted ? '⚡' : ''}
                        </button>
                      )}
                      <button
                        onClick={() => handleTreatRoll(sev)}
                        disabled={!hasWound}
                        className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-violet-700/60 text-[10px] font-medium text-violet-300 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={`Treat: Diff ${spec.difficulty} Intellect · ${spec.time}${
                          sheetMods.wounds.treatmentNotes.length > 0
                            ? ` · ${sheetMods.wounds.treatmentNotes.map((n) => n.label).join('; ')}`
                            : ''
                        }`}
                      >
                        Treat D{spec.difficulty}
                      </button>
                    </div>
                  </div>
                  {hasAttribution && (
                    <div className="pl-[4.5rem] flex flex-wrap gap-1">
                      {effWound.baseBreakdown.map((src, idx) => (
                        <span
                          key={`base-${src.sourceId}-${idx}`}
                          className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700/80 text-zinc-400"
                          title={`Included in base ${sev} wounds`}
                        >
                          {src.label}
                        </span>
                      ))}
                      {effWound.bonusSources.map((src, idx) => (
                        <span
                          key={`bonus-${src.sourceId}-${idx}`}
                          className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/60 border border-violet-700/70 text-violet-200 font-medium"
                          title={`Added ${sev} wound slot(s) from ${src.sourceKind}: ${src.sourceName}`}
                        >
                          +{src.value} {src.sourceName}
                        </span>
                      ))}
                      {showIgnoredMinor &&
                        sheetMods.wounds.ignoresMinorWounds.map((note) => (
                          <span
                            key={note.sourceId}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/70 text-emerald-300 font-semibold"
                          >
                            {note.label}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}

            {sheetMods.wounds.rallyReductionSources.length > 0 && (
              <div className="pt-1 border-t border-zinc-800/70 flex flex-wrap gap-1">
                {sheetMods.wounds.rallyReductionSources.map((s) => (
                  <span
                    key={s.sourceId}
                    className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950/40 border border-emerald-800/60 text-emerald-300"
                  >
                    {s.label}
                  </span>
                ))}
              </div>
            )}

          </div>

          {/* Initiative & PC Intrusion */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleInitiativeRoll}
                title={
                  initiativeSummary.sources.length > 0 ||
                  initiativeSummary.optionalSources.length > 0
                    ? [
                        ...initiativeSummary.sources.map((s) => s.label),
                        ...initiativeSummary.optionalSources.map(
                          (s) => `${s.label} (optional)`
                        ),
                      ].join(' · ')
                    : 'Roll Speed Initiative'
                }
                className={`w-full px-3 py-2 rounded-lg text-center text-xs font-bold transition-all border ${
                  isInitiativeTaskFocused
                    ? 'bg-sky-950/40 border-sky-400 text-sky-100 ring-2 ring-sky-500/40 shadow-[0_0_14px_rgba(56,189,248,0.22)]'
                    : 'bg-zinc-950/60 border-zinc-800 text-zinc-100 hover:border-sky-500/70'
                }`}
              >
                Roll Initiative
              </button>
              <button
                type="button"
                onClick={() => setShowPlayerIntrusionForm((v) => !v)}
                disabled={character.advancement.xpCurrent < 1}
                className="w-full px-3 py-2 rounded-lg border border-amber-700/70 bg-amber-950/50 hover:bg-amber-900/60 disabled:opacity-35 disabled:cursor-not-allowed text-center text-xs font-bold text-amber-200 transition-colors"
                title="OG-CRD: Spend 1 XP for a Player Intrusion (no action required)"
              >
                PC Intrusion
              </button>
            </div>

            {showPlayerIntrusionForm && (
              <div className="p-2.5 rounded-lg bg-amber-950/30 border border-amber-700/70 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Player Intrusion (−1 XP)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPlayerIntrusionForm(false)}
                    className="text-[10px] text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
                {crdRefPack && crdRefPack.playerIntrusions.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {crdRefPack.playerIntrusions.map((pi) => (
                      <button
                        key={pi.name}
                        type="button"
                        onClick={() => setPlayerIntrusionNote(`${pi.name}: ${pi.description}`)}
                        title={pi.description}
                        className="px-1.5 py-0.5 rounded bg-zinc-950/80 border border-amber-800/60 hover:border-amber-400 text-[10px] text-amber-200 transition-colors"
                      >
                        {pi.name}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  type="text"
                  value={playerIntrusionNote}
                  onChange={(e) => setPlayerIntrusionNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handlePlayerIntrusion();
                    }
                  }}
                  placeholder="How are you altering the scene? (optional)"
                  className="w-full bg-zinc-950 border border-zinc-700 focus:border-amber-500 rounded px-2.5 py-1 text-xs text-zinc-100 focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handlePlayerIntrusion}
                    disabled={character.advancement.xpCurrent < 1}
                    className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-[11px] font-bold"
                  >
                    Spend 1 XP &amp; Log Intrusion
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Defense Split Quick-Roll Strip */}
          <div className="space-y-2">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
              Defense Rolls
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {DEFENSE_KINDS.map((kind) => {
                const def = defenseModifiersByKind[kind];
                const totalMod = def.skillSteps + def.situationalSteps + def.assetSteps;
                const isHighlighted = focusedDefenseKind === kind;
                const nonArmorSources = def.sources.filter(
                  (s) => s.sourceId !== 'equipped_armor'
                );
                const noGmiSources = sheetMods.noGmiOnNaturalOne.filter(
                  (r) => r.defenseKind === kind
                );
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => handleDefenseRoll(kind)}
                    title={
                      [...def.notes, ...noGmiSources.map((r) => r.label)].length > 0
                        ? [...def.notes, ...noGmiSources.map((r) => r.label)].join(' · ')
                        : undefined
                    }
                    className={`p-2 rounded-lg text-left transition-all border ${
                      isHighlighted
                        ? 'bg-amber-950/40 border-amber-400 ring-2 ring-amber-500/40 shadow-[0_0_14px_rgba(245,158,11,0.2)]'
                        : 'bg-zinc-950/60 border-zinc-800 hover:border-violet-500/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-zinc-200 leading-tight">
                        {kind === 'block'
                          ? 'Block'
                          : kind === 'dodge'
                            ? 'Dodge'
                            : kind === 'might_endure'
                              ? 'Endure'
                              : 'Resist'}
                      </span>
                      {isHighlighted && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      )}
                    </div>
                    <div className="text-[9px] text-zinc-500 uppercase">
                      {def.stat}{' '}
                      <span
                        className={
                          totalMod > 0
                            ? 'text-emerald-400 font-semibold'
                            : totalMod < 0
                              ? 'text-red-400 font-semibold'
                              : 'text-zinc-400'
                        }
                      >
                        {totalMod > 0 ? `+${totalMod}` : totalMod === 0 ? '±0' : totalMod}
                      </span>
                    </div>
                    {nonArmorSources.length > 0 && (
                      <div className="mt-1 text-[8px] leading-tight text-violet-300/90 truncate">
                        {nonArmorSources.map((s) => s.sourceName).join(', ')}
                      </div>
                    )}
                    {noGmiSources.length > 0 && (
                      <div
                        className="mt-0.5 text-[8px] leading-tight text-amber-300/90 truncate"
                        title={noGmiSources.map((r) => r.label).join('; ')}
                      >
                        No GMI on 1 · {noGmiSources.map((r) => r.sourceName).join(', ')}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            {sheetMods.resistances.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {sheetMods.resistances.map((res, idx) => (
                  <span
                    key={`${res.sourceId}-${idx}`}
                    className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/40 border border-sky-800/60 text-sky-200"
                    title={`From ${res.sourceKind}: ${res.sourceName}`}
                  >
                    {res.label}
                    {res.detail ? ` · ${res.detail}` : ''}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Recoveries (any order, 1d6 + Tier + bonus) */}
          {(() => {
            const effRecBonus = sheetMods.recoveries.effectiveBonus;
            const totalRecMod = character.tier + effRecBonus;
            const recFormula =
              totalRecMod > 0
                ? `1d6 + ${totalRecMod}`
                : totalRecMod < 0
                  ? `1d6 − ${Math.abs(totalRecMod)}`
                  : '1d6';

            return (
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                  Recoveries (
                  <span className={effRecBonus > 0 ? 'text-emerald-300' : 'text-zinc-300'}>
                    {recFormula}
                  </span>
                  , Any Order)
                </h3>
                {effRecBonus !== 0 && (
                  <span className="text-[9px] text-zinc-400">
                    Tier {character.tier}{' '}
                    {effRecBonus > 0 ? `+ ${effRecBonus}` : `− ${Math.abs(effRecBonus)}`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {sheetMods.recoveries.slots.some(
                  (s) => s.duration === 'one_action' && !s.used && !s.disabledBySource
                ) && (
                  <label
                    className="flex items-center gap-1 text-[10px] text-emerald-300/90 cursor-pointer select-none"
                    title="OG-CRD: If used as a Last action, add +2 to the 1-Action recovery roll."
                  >
                    <input
                      type="checkbox"
                      checked={oneActionAsLast}
                      onChange={(e) => setOneActionAsLast(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>1-Act Last (+2)</span>
                  </label>
                )}
                <button
                  onClick={handleResetRecoveries}
                  className="text-[10px] text-zinc-500 hover:text-emerald-400 shrink-0"
                >
                  Reset All
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {sheetMods.recoveries.slots.map((slot) => {
                const label = slot.label || RECOVERY_DURATION_LABELS[slot.duration];
                const woundNote = RECOVERY_WOUND_NOTES[slot.duration];
                const isDisabled = slot.used || Boolean(slot.disabledBySource);
                const showsLastBonus =
                  slot.duration === 'one_action' && oneActionAsLast && !isDisabled;
                return (
                  <button
                    key={slot.id}
                    onClick={() => handleUseRecovery(slot)}
                    disabled={isDisabled}
                    title={
                      slot.sourceNote
                        ? `${slot.sourceNote} · ${woundNote}`
                        : woundNote
                    }
                    className={`p-2 rounded-lg border text-center text-xs transition-all ${
                      slot.disabledBySource
                        ? 'bg-zinc-900/40 border-red-900/50 text-zinc-600 line-through cursor-not-allowed'
                        : slot.used
                          ? 'bg-zinc-900/50 border-zinc-800 text-zinc-600 line-through cursor-not-allowed'
                          : showsLastBonus
                            ? 'bg-emerald-950/60 border-emerald-400 text-emerald-100 hover:bg-emerald-900/60 font-bold'
                            : slot.sourceName
                              ? 'bg-zinc-900 border-violet-600/70 text-emerald-200 hover:bg-violet-950/40 font-bold'
                              : 'bg-zinc-900 border-emerald-700/50 text-emerald-300 hover:bg-emerald-950/40 font-bold'
                    }`}
                  >
                    <div>
                      {label}
                      {showsLastBonus && <span className="ml-1 text-[10px] text-emerald-300">+2</span>}
                    </div>
                    {slot.disabledBySource ? (
                      <div className="text-[8px] font-normal text-red-400/90 truncate">
                        {slot.disabledBySource}
                      </div>
                    ) : slot.used ? (
                      <div className="text-[9px] font-normal text-zinc-500">
                        Used
                      </div>
                    ) : slot.sourceName ? (
                      <div className="text-[8px] font-normal text-violet-300 truncate">
                        {slot.sourceName}
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
            );
          })()}
        </div>
      </div>

      {/* Weapons, Armor, Shields */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Weapons */}
        <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
            Weapons (Click Attack to Roll)
          </h3>
          <div className="space-y-1.5">
            {weaponsWithUnarmed.map((w) => {
              const mod = getWeaponAttackModifiers(character, w, sheetMods);
              const attackMode = getWeaponAttackMode(w);
              const actionReminder = getWeaponActionReminder(w.weight);
              const weightLabel = w.weight === 'unarmed' ? 'Light' : w.weight;
              return (
                <div
                  key={w.id}
                  className={`flex items-center justify-between gap-2 p-2 rounded border transition-all ${
                    isAttackTaskFocused
                      ? 'bg-amber-950/30 border-amber-400 ring-1 ring-amber-500/40'
                      : 'bg-zinc-900/70 border-zinc-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-bold text-zinc-100">{w.name}</span>
                      {isAttackTaskFocused && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 font-bold uppercase">
                          Suggested
                        </span>
                      )}
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 capitalize">
                        {weightLabel}
                      </span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800/80 text-zinc-400 capitalize">
                        {attackMode}
                      </span>
                      {mod.isExplosive && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-700/60 text-amber-300 font-semibold">
                          Explosive · Area
                        </span>
                      )}
                      <span
                        className="text-[10px] text-orange-300 font-bold"
                        title={
                          mod.damageBonusSources.length > 0
                            ? `Includes ${mod.damageBonusSources.map((s) => `+${s.value} from ${s.sourceName}`).join(', ')}`
                            : undefined
                        }
                      >
                        {mod.totalBaseDamage} dmg
                      </span>
                      {mod.damageBonusSources.map((src) => (
                        <span
                          key={src.sourceId}
                          className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/50 border border-violet-800/60 text-violet-200"
                        >
                          +{src.value} {src.sourceName}
                        </span>
                      ))}
                      {actionReminder && (
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded border font-semibold ${
                            actionReminder === 'First Action'
                              ? 'bg-emerald-950/50 text-emerald-300 border-emerald-900/60'
                              : 'bg-amber-950/50 text-amber-300 border-amber-900/60'
                          }`}
                        >
                          {actionReminder}
                        </span>
                      )}
                      {!mod.proficient && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-red-950/50 text-red-300 border border-red-900/60">
                          Unproficient (−1)
                        </span>
                      )}
                    </div>
                    {w.notes && (
                      <div className="text-[10px] text-zinc-500">{w.notes}</div>
                    )}
                  </div>
                  <button
                    onClick={() =>
                      isAttackTaskFocused && focusedTask
                        ? onOpenRoller(
                            buildGmTaskPreset(focusedTask, character, {
                              label: `Attack: ${w.name} — ${focusedTask.title ?? focusedTask.description.slice(0, 32)}`,
                              stat: mod.stat,
                              skillSteps: mod.skillSteps,
                              situationalSteps: mod.steps,
                              situationalNotes: mod.notes,
                              weaponId: w.id,
                              weaponBaseDamage: mod.totalBaseDamage,
                              weaponTraits: w.traits,
                              isAreaAttack: mod.isExplosive || focusedTask.isAreaAttack,
                            })
                          )
                        : onOpenRoller({
                            label: `Attack: ${w.name}`,
                            kind: 'attack',
                            stat: mod.stat,
                            baseDifficulty: 3,
                            skillSteps: mod.skillSteps,
                            situationalSteps: mod.steps,
                            situationalNotes: mod.notes,
                            weaponId: w.id,
                            weaponBaseDamage: mod.totalBaseDamage,
                            weaponTraits: w.traits,
                            isAreaAttack: mod.isExplosive,
                            isAttack: true,
                          })
                    }
                    className={`px-2.5 py-1 rounded text-white text-[10px] font-bold shrink-0 ${
                      isAttackTaskFocused
                        ? 'bg-amber-600 hover:bg-amber-500'
                        : 'bg-orange-600/80 hover:bg-orange-500'
                    }`}
                  >
                    Attack
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Armor & Shields */}
        <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
            Armor & Shields
          </h3>
          {character.inventory.armor.length === 0 && character.inventory.shields.length === 0 ? (
            <p className="text-xs italic text-zinc-600">No armor or shields listed.</p>
          ) : (
            <div className="space-y-1.5">
              {character.inventory.armor.map((a) => (
                <div
                  key={a.id}
                  className="p-2 rounded bg-zinc-900/70 border border-zinc-800 text-xs flex justify-between items-center gap-2"
                >
                  <div>
                    <div className="font-bold text-zinc-100">
                      {a.name}{' '}
                      <span className="text-[10px] font-normal text-zinc-400 capitalize">
                        ({a.weight})
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Block {a.blockModifier >= 0 ? `+${a.blockModifier}` : a.blockModifier} · Dodge{' '}
                      −{Math.abs(a.dodgePenalty)}
                      {a.reducesWoundSeverity ? ' · Reduces wound severity' : ''}
                    </div>
                  </div>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded border ${
                      a.equipped
                        ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                        : 'bg-zinc-800 border-zinc-700 text-zinc-500'
                    }`}
                  >
                    {a.equipped ? 'Equipped' : 'Stowed'}
                  </span>
                </div>
              ))}
              {character.inventory.shields.map((s) => {
                const maxShieldWounds = getShieldMaxWounds(character);
                const wounds = getShieldWounds(s, maxShieldWounds);
                const status = deriveShieldStatus(wounds, maxShieldWounds);
                const hasAnyWound = wounds.minor > 0 || wounds.moderate > 0 || wounds.major > 0;
                return (
                  <div
                    key={s.id}
                    className="p-2 rounded bg-zinc-900/70 border border-zinc-800 text-xs space-y-1.5"
                  >
                    <div className="flex justify-between items-center gap-2">
                      <div>
                        <div className="font-bold text-zinc-100">{s.name}</div>
                        {s.notes && <div className="text-[10px] text-zinc-500">{s.notes}</div>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {hasAnyWound && (
                          <button
                            type="button"
                            onClick={() => handleResetShield(s.id)}
                            className="text-[10px] px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                            title="Repair all wounds on this shield"
                          >
                            Reset
                          </button>
                        )}
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded border font-bold capitalize ${
                            status === 'intact'
                              ? 'bg-emerald-950/40 border-emerald-700 text-emerald-300'
                              : status === 'damaged'
                                ? 'bg-amber-950/40 border-amber-700 text-amber-300'
                                : 'bg-red-950/50 border-red-700 text-red-300'
                          }`}
                        >
                          {status}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[10px] text-zinc-400">
                      {(['minor', 'moderate', 'major'] as const).map((sev) => (
                        <div key={sev} className="flex items-center gap-1">
                          <span className="capitalize">{sev}</span>
                          {Array.from({ length: maxShieldWounds[sev] }).map((_, idx) => {
                            const filled = idx < wounds[sev];
                            const isBonusPip = idx >= SHIELD_MAX_WOUNDS[sev];
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleToggleShieldWound(s.id, sev, idx)}
                                className={`w-3 h-3 rounded-sm border transition-colors ${
                                  filled
                                    ? sev === 'major'
                                      ? 'bg-red-500 border-red-400'
                                      : sev === 'moderate'
                                        ? 'bg-amber-500 border-amber-400'
                                        : 'bg-sky-500 border-sky-400'
                                    : isBonusPip
                                      ? 'bg-violet-950/40 border-violet-500/80 hover:border-violet-300'
                                      : 'bg-zinc-800 border-zinc-600 hover:border-zinc-400'
                                }`}
                                title={`Click to ${filled ? 'remove' : 'add'} ${sev} wound on ${s.name}${isBonusPip ? ' (Shield Master)' : ''}`}
                                aria-label={`Shield ${s.name} ${sev} wound ${idx + 1}`}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Skills & Special Abilities */}
      <div className="columns-1 lg:columns-2 gap-4">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5 break-after-avoid">
              Skills
            </h3>
              {character.skills.map((s) => {
                const warning = getSkillTierWarning(s, character.tier);
                const steps = getSkillSteps(s.level);
                const stat: StatName = inferSkillStat(s);
                const role = getSkillRollRole(s);
                const defKind = getDefenseKindFromSkill(s);
                const isRelevant = focusedTask ? isSkillRelevantToTask(s, focusedTask) : false;
                const catalogSkill = findSkillByName(s.name, crdPack);

                return (
                  <div
                    key={s.id}
                    className={`break-inside-avoid mb-1.5 px-2.5 py-2 rounded border transition-all space-y-1 ${
                      isRelevant
                        ? 'bg-amber-950/30 border-amber-400 ring-1 ring-amber-500/40'
                        : 'bg-zinc-950/50 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-bold text-zinc-100">{s.name}</span>
                          {isRelevant && (
                            <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 font-bold uppercase">
                              Suggested
                            </span>
                          )}
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border ${
                              s.level === 'inability'
                                ? 'bg-red-950/50 border-red-800/60 text-red-300'
                                : s.level === 'expert'
                                  ? 'bg-amber-950/50 border-amber-700/60 text-amber-300'
                                  : 'bg-violet-950/50 border-violet-700/60 text-violet-300'
                            }`}
                          >
                            {SKILL_LEVEL_LABELS[s.level]}
                          </span>
                          {s.specialization?.kind === 'attack' && (
                            <span className="text-[9px] text-zinc-400">
                              [{ATTACK_TARGET_LABELS[s.specialization.target]}
                              {s.specialization.label ? `: ${s.specialization.label}` : ''}]
                            </span>
                          )}
                          {s.specialization?.kind === 'defense' && (
                            <span className="text-[9px] text-zinc-400">
                              [{DEFENSE_LABELS[s.specialization.target]}]
                            </span>
                          )}
                          {s.specialization?.kind === 'subskill' && (
                            <span className="text-[9px] text-zinc-400">
                              [{s.specialization.label}]
                            </span>
                          )}
                        </div>
                        {warning && (
                          <div className="text-[9px] text-amber-400 mt-0.5">⚠ {warning}</div>
                        )}
                      </div>
                      {role !== 'rollable' && !(isRelevant && focusedTask) ? (
                        <span
                          className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 font-semibold shrink-0"
                          title={
                            role === 'defense_modifier'
                              ? 'Automatically modifies matching Defense rolls'
                              : 'Automatically modifies matching Weapon / Attack rolls'
                          }
                        >
                          {role === 'defense_modifier' ? 'Modifies Defense' : 'Modifies Attacks'}
                        </span>
                      ) : (
                        <button
                          onClick={() =>
                            isRelevant && focusedTask
                              ? onOpenRoller(
                                  buildGmTaskPreset(focusedTask, character, {
                                    label: `${s.name} — ${focusedTask.title ?? focusedTask.description.slice(0, 32)}`,
                                    stat,
                                    skillSteps: steps,
                                    ...(defKind ? { defenseKind: defKind } : {}),
                                  })
                                )
                              : onOpenRoller({
                                  label: s.name,
                                  kind: s.specialization?.kind === 'attack' ? 'attack' : 'task',
                                  stat,
                                  baseDifficulty: 3,
                                  skillSteps: steps,
                                  isAttack: s.specialization?.kind === 'attack',
                                  isInitiative: /\binitiative\b/i.test(s.name),
                                })
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            isRelevant
                              ? 'bg-amber-600 hover:bg-amber-500 text-white'
                              : 'bg-zinc-800 hover:bg-violet-600 text-zinc-200 hover:text-white'
                          }`}
                        >
                          Roll
                        </button>
                      )}
                    </div>
                    {catalogSkill?.description && (
                      <p className="text-xs leading-relaxed text-zinc-400">
                        {catalogSkill.description}
                      </p>
                    )}
                    {catalogSkill?.sidebar && (
                      <details className="text-[11px] text-zinc-500">
                        <summary className="cursor-pointer hover:text-zinc-300 select-none">
                          Rules note
                        </summary>
                        <p className="mt-1 leading-relaxed text-zinc-400">
                          {catalogSkill.sidebar}
                        </p>
                      </details>
                    )}
                  </div>
                );
              })}
              {character.skills.length === 0 && (
                <p className="text-zinc-600 italic text-xs mb-2 break-inside-avoid">No skills listed.</p>
              )}

          <div className="flex items-center justify-between gap-2 mt-3 mb-1.5 break-after-avoid">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
              Special Abilities
            </h3>
            {character.sentence.focus.name && (
              <button
                type="button"
                onClick={() => setShowFocusTreeModal(true)}
                className="px-2 py-0.5 rounded bg-violet-950/60 hover:bg-violet-900/70 border border-violet-600/60 text-violet-200 text-[10px] font-bold transition-colors"
              >
                Focus Tree
              </button>
            )}
          </div>
            {character.abilities.map((a) => {
              const effectiveCost = a.cost
                ? getEffectivePoolCost(
                    a.cost.amount,
                    0,
                    sheetMods.stats[a.cost.stat].effectiveEdge
                  )
                : 0;
              const interaction = classifyAbilityInteraction(a);
              const enablerMods = extractEnablerRollModifiers(a);
              const isInitRelevant =
                isInitiativeTaskFocused && isAbilityRelevantToInitiative(a);
              const sheetBadges = sheetMods.abilityBadges[a.id] ?? [];
              return (
                <div
                  key={a.id}
                  className={`break-inside-avoid mb-2 p-2.5 rounded-lg space-y-1 border transition-all ${
                    isInitRelevant
                      ? 'bg-sky-950/30 border-sky-400 ring-1 ring-sky-500/40'
                      : 'bg-zinc-950/50 border-zinc-800'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="font-bold text-xs text-zinc-100">{a.name}</h4>
                      {isInitRelevant && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-sky-500/20 border border-sky-400/60 text-sky-200 font-bold uppercase">
                          Initiative
                        </span>
                      )}
                      {a.tier && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-zinc-800 text-zinc-400">
                          T{a.tier}
                        </span>
                      )}
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded capitalize ${
                          a.actionTiming === 'first_action'
                            ? 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-300'
                            : a.actionTiming === 'last_action'
                              ? 'bg-orange-950/60 border border-orange-800/60 text-orange-300'
                              : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {a.actionTiming
                          ? formatActionTimingLabel(a.actionTiming)
                          : a.actionType.replace(/_/g, ' ')}
                      </span>
                      {a.sourcePack === 'csrd_2015' && (
                        <span
                          className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/50 border border-amber-800/70 text-amber-300"
                          title={a.rawSourceText || 'Imported from OG-CSRD (2015–2025)'}
                        >
                          Legacy
                        </span>
                      )}
                      {a.conversionNotes && a.conversionNotes.length > 0 && (
                        <span
                          className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/40 border border-amber-700/70 text-amber-200 cursor-help"
                          title={a.conversionNotes.join('\n')}
                        >
                          Converted → 2026
                        </span>
                      )}
                      {a.duration && a.duration !== 'instant' && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/50 border border-sky-800/50 text-sky-300">
                          {RECOVERY_LINKED_LABELS[a.duration]}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {a.cost && a.cost.amount > 0 && (
                        <span className="text-[10px] bg-zinc-800 border border-zinc-700 px-1.5 py-0.5 rounded text-zinc-300">
                          {a.cost.amount}
                          {a.cost.scalable ? '+' : ''} {a.cost.stat.slice(0, 3).toUpperCase()}
                          {effectiveCost !== a.cost.amount && ` (net ${effectiveCost})`}
                        </span>
                      )}
                      {a.isTrained && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded border font-semibold bg-emerald-950/60 border-emerald-700/70 text-emerald-300"
                          title="Trained via Skill Training advancement (+1 step ease on rolls)"
                        >
                          Trained (+1)
                        </span>
                      )}
                      {sheetBadges.map((badge) => (
                        <span
                          key={badge}
                          className="text-[10px] px-1.5 py-0.5 rounded border font-semibold bg-sky-950/50 border-sky-700/60 text-sky-200"
                          title="Automatically reflected on your character sheet"
                        >
                          Sheet · {badge}
                        </span>
                      ))}
                      {enablerMods.map((enablerMod) => (
                        <span
                          key={enablerMod.abilityId}
                          className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${
                            enablerMod.isAutomatic
                              ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
                              : 'bg-violet-950/50 border-violet-700/60 text-violet-300'
                          }`}
                          title={
                            enablerMod.isAutomatic
                              ? `Auto-applied in Dice Roller${enablerMod.conditionLabel ? ` (${enablerMod.conditionLabel})` : ''}`
                              : `Optional modifier in Dice Roller${enablerMod.conditionLabel ? ` (${enablerMod.conditionLabel})` : ''}`
                          }
                        >
                          {enablerMod.isAutomatic ? 'Auto' : 'Roll Mod'} · {enablerMod.bonusLabel}
                        </span>
                      ))}
                      {interaction.mode === 'use_only' && (
                        a.cost?.altStats && a.cost.altStats.length > 0 ? (
                          <div className="flex items-center gap-1">
                            {[a.cost.stat, ...a.cost.altStats].map((st) => (
                              <button
                                key={st}
                                onClick={() => handleUseAbility(a, st)}
                                className="px-1.5 py-0.5 rounded bg-sky-700/80 hover:bg-sky-600 text-[10px] font-bold text-white"
                                title={`Use ${a.name} paying from ${STAT_CONFIG[st].label}${a.cost?.minorWoundCost ? ` (+${a.cost.minorWoundCost} minor wound)` : ''}`}
                              >
                                Use ({STAT_CONFIG[st].label})
                              </button>
                            ))}
                          </div>
                        ) : (
                          <button
                            onClick={() => handleUseAbility(a)}
                            className="px-2 py-0.5 rounded bg-sky-700/80 hover:bg-sky-600 text-[10px] font-bold text-white"
                            title={`Use this ability (no d20 roll required${a.cost?.scalable ? '; scalable + cost' : ''}${a.cost?.minorWoundCost ? `; +${a.cost.minorWoundCost} minor wound` : ''})`}
                          >
                            Use
                          </button>
                        )
                      )}
                      {interaction.mode === 'roll_attack' && (
                        <button
                          onClick={() =>
                            isAttackTaskFocused && focusedTask
                              ? onOpenRoller({
                                  ...buildGmTaskPreset(focusedTask, character, {
                                    label: `${a.name} — ${focusedTask.title ?? focusedTask.description.slice(0, 32)}`,
                                    stat: interaction.stat,
                                    abilityCost: a.cost?.amount ?? 0,
                                    abilityId: a.id,
                                    abilityTrained: a.isTrained,
                                    weaponBaseDamage: interaction.baseDamage ?? 0,
                                  }),
                                  abilityAltStats: a.cost?.altStats,
                                  abilityScalable: a.cost?.scalable,
                                  abilityMinorWoundCost: a.cost?.minorWoundCost,
                                  gmIntrusionMax: a.gmIntrusionMax,
                                })
                              : onOpenRoller({
                                  label: a.name,
                                  kind: 'attack',
                                  stat: interaction.stat,
                                  baseDifficulty: 3,
                                  abilityCost: a.cost?.amount ?? 0,
                                  abilityId: a.id,
                                  abilityAltStats: a.cost?.altStats,
                                  abilityScalable: a.cost?.scalable,
                                  abilityMinorWoundCost: a.cost?.minorWoundCost,
                                  gmIntrusionMax: a.gmIntrusionMax,
                                  abilityTrained: a.isTrained,
                                  weaponBaseDamage: interaction.baseDamage ?? 0,
                                  isAttack: true,
                                })
                          }
                          className="px-2 py-0.5 rounded bg-orange-600/80 hover:bg-orange-500 text-[10px] font-bold text-white"
                        >
                          Attack{interaction.baseDamage ? ` (${interaction.baseDamage})` : ''}
                        </button>
                      )}
                      {interaction.mode === 'roll_task' && (
                        <button
                          onClick={() =>
                            onOpenRoller({
                              label: a.name,
                              kind: 'task',
                              stat: interaction.stat,
                              baseDifficulty: 3,
                              abilityCost: a.cost?.amount ?? 0,
                              abilityId: a.id,
                              abilityAltStats: a.cost?.altStats,
                              abilityScalable: a.cost?.scalable,
                              abilityMinorWoundCost: a.cost?.minorWoundCost,
                              gmIntrusionMax: a.gmIntrusionMax,
                              abilityTrained: a.isTrained,
                            })
                          }
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-violet-600 text-[10px] font-bold text-zinc-200 hover:text-white"
                        >
                          Roll
                        </button>
                      )}
                    </div>
                  </div>
                  {a.selectedChoice && (
                    <div className="text-[10px] text-amber-300 bg-amber-950/30 border border-amber-900/40 rounded px-2 py-0.5">
                      Choice: {a.selectedChoice}
                    </div>
                  )}
                  <p className="text-xs text-zinc-400">{a.description}</p>
                  {a.range && (
                    <div className="text-[10px] text-zinc-500">Range: {a.range}</div>
                  )}
                </div>
              );
            })}
            {character.abilities.length === 0 && (
              <p className="text-zinc-600 italic text-xs break-inside-avoid">No special abilities listed.</p>
            )}
      </div>

      {/* Cyphers & Artifacts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <div className="space-y-1 mb-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                  Cyphers ({character.cyphers.length} / {sheetMods.cypherLimit.effectiveLimit}
                  {sheetMods.cypherLimit.conditionalExtra > 0
                    ? ` + ${sheetMods.cypherLimit.conditionalExtra}`
                    : ''}
                  )
                </h3>
                {character.cyphers.length > sheetMods.cypherLimit.totalWithConditional && (
                  <span className="text-[9px] text-red-400 font-bold">Over Limit!</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCypherPicker(true)}
                  className="text-[10px] text-emerald-400 hover:text-emerald-300"
                >
                  Browse SRD
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomCypher((v) => !v)}
                  className="text-[10px] text-violet-400 hover:text-violet-300"
                >
                  {showCustomCypher ? 'Cancel' : '+ Custom'}
                </button>
              </div>
            </div>
            {(sheetMods.cypherLimit.unconditionalSources.length > 0 ||
              sheetMods.cypherLimit.conditionalSources.length > 0) && (
              <div className="flex flex-wrap gap-1">
                {sheetMods.cypherLimit.unconditionalSources.map((src, idx) => (
                  <span
                    key={`cyp-u-${src.sourceId}-${idx}`}
                    className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/50 border border-violet-800/60 text-violet-200"
                  >
                    {src.label}
                  </span>
                ))}
                {sheetMods.cypherLimit.conditionalSources.map((src, idx) => (
                  <span
                    key={`cyp-c-${src.sourceId}-${idx}`}
                    className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/50 border border-sky-800/60 text-sky-200"
                    title={src.qualifier}
                  >
                    {src.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          {showCustomCypher && (
            <div className="mb-2 p-2.5 bg-zinc-950/70 border border-violet-800/60 rounded-lg space-y-1.5 text-xs">
              <div className="flex flex-wrap gap-1.5">
                <input
                  value={customCypher.name}
                  onChange={(e) =>
                    setCustomCypher((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Cypher name"
                  className="flex-1 min-w-[140px] bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                />
                <select
                  value={customCypher.kind}
                  onChange={(e) =>
                    setCustomCypher((prev) => ({
                      ...prev,
                      kind: e.target.value as CypherKind,
                    }))
                  }
                  className="bg-zinc-900 border border-zinc-700 rounded px-1.5 py-1 text-[10px] text-zinc-200"
                >
                  <option value="subtle">Subtle</option>
                  <option value="manifest">Manifest</option>
                </select>
                <select
                  value={customCypher.powerTier}
                  onChange={(e) =>
                    setCustomCypher((prev) => ({
                      ...prev,
                      powerTier: e.target.value as '' | CypherPowerTier,
                    }))
                  }
                  title="2026 Power Tier (optional)"
                  className="bg-zinc-900 border border-zinc-700 rounded px-1.5 py-1 text-[10px] text-zinc-200"
                >
                  <option value="">Tier —</option>
                  <option value="Low">Low</option>
                  <option value="Med">Med</option>
                  <option value="Adv">Adv</option>
                  <option value="High">High</option>
                  <option value="Ultra">Ultra</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={customCypher.level}
                  onChange={(e) =>
                    setCustomCypher((prev) => ({
                      ...prev,
                      level: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  title="Level"
                  className="w-12 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-1 text-xs text-zinc-100"
                />
              </div>
              <input
                value={customCypher.form}
                onChange={(e) =>
                  setCustomCypher((prev) => ({ ...prev, form: e.target.value }))
                }
                placeholder="Form / item skin (optional)"
                className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <textarea
                value={customCypher.effect}
                onChange={(e) =>
                  setCustomCypher((prev) => ({ ...prev, effect: e.target.value }))
                }
                placeholder="Effect description"
                className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-100 placeholder-zinc-600 h-14 resize-y focus:outline-none focus:border-violet-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!customCypher.name.trim()}
                  onClick={() => {
                    onUpdate({
                      ...character,
                      cyphers: [
                        ...character.cyphers,
                        {
                          id: makeId('cyp'),
                          name: customCypher.name.trim(),
                          kind: customCypher.kind,
                          level: customCypher.level,
                          ...(customCypher.powerTier ? { powerTier: customCypher.powerTier } : {}),
                          ...(customCypher.form.trim() ? { form: customCypher.form.trim() } : {}),
                          effect: customCypher.effect.trim(),
                        },
                      ],
                    });
                    setCustomCypher({
                      name: '',
                      kind: 'subtle',
                      powerTier: '',
                      level: 1,
                      form: '',
                      effect: '',
                    });
                    setShowCustomCypher(false);
                  }}
                  className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-bold text-[11px]"
                >
                  Add Cypher
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {character.cyphers.map((c) => (
              <div
                key={c.id}
                className="p-2.5 bg-zinc-950/50 border border-zinc-800 rounded-lg space-y-1"
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="font-bold text-xs text-zinc-100">{c.name}</h4>
                    <span className="text-[10px] text-zinc-500">
                      {c.powerTier ? `${c.powerTier} · Lvl ${c.level}` : `Lvl ${c.level}`}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 capitalize">
                      {c.isPowerBoost ? 'Power Boost' : c.kind}
                    </span>
                    {c.isFantastic && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/60 text-violet-300 border border-violet-800">
                        Fantastic
                      </span>
                    )}
                    {c.sourcePack === 'csrd_2015' && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/50 border border-amber-800 text-amber-300">
                        Legacy{c.genrePack ? ` · ${c.genrePack}` : ''}
                      </span>
                    )}
                    {c.nonstandard && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800/80 border border-zinc-700 text-zinc-400">
                        Nonstandard
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleUseCypher(c)}
                      className="text-[10px] bg-violet-950/70 hover:bg-violet-800/80 border border-violet-700/70 px-1.5 py-0.5 rounded text-violet-200 font-bold"
                      title="Use this cypher (logs to Game Log and removes it)"
                    >
                      Use
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCypher(c.id)}
                      className="text-[10px] bg-zinc-800 hover:bg-red-950/60 px-1.5 py-0.5 rounded text-zinc-400 hover:text-red-300"
                      title="Discard cypher without logging usage"
                    >
                      Discard
                    </button>
                  </div>
                </div>
                {c.form && <div className="text-[10px] text-zinc-500">Form: {c.form}</div>}
                <p className="text-xs text-zinc-400">{c.effect}</p>
                {c.explanation && (
                  <p className="text-[10px] text-zinc-500 italic">Prompts: {c.explanation}</p>
                )}
                {c.notes && (
                  <p className="text-[10px] text-zinc-500">Note: {c.notes}</p>
                )}
              </div>
            ))}
            {character.cyphers.length === 0 && (
              <p className="text-zinc-600 italic text-xs">No cyphers carried.</p>
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
              Artifacts ({character.artifacts.length})
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowArtifactPicker(true)}
                className="text-[10px] text-emerald-400 hover:text-emerald-300"
              >
                Browse SRD
              </button>
              <button
                type="button"
                onClick={() => setShowCustomArtifact((v) => !v)}
                className="text-[10px] text-violet-400 hover:text-violet-300"
              >
                {showCustomArtifact ? 'Cancel' : '+ Custom'}
              </button>
            </div>
          </div>

          {showCustomArtifact && (
            <div className="mb-2 p-2.5 bg-zinc-950/70 border border-violet-800/60 rounded-lg space-y-1.5 text-xs">
              <div className="flex flex-wrap gap-1.5">
                <input
                  value={customArtifact.name}
                  onChange={(e) =>
                    setCustomArtifact((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Artifact name"
                  className="flex-1 min-w-[140px] bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                />
                <input
                  type="number"
                  min={1}
                  value={customArtifact.level}
                  onChange={(e) =>
                    setCustomArtifact((prev) => ({
                      ...prev,
                      level: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  title="Level"
                  className="w-12 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-1 text-xs text-zinc-100"
                />
                <input
                  value={customArtifact.depletion}
                  onChange={(e) =>
                    setCustomArtifact((prev) => ({ ...prev, depletion: e.target.value }))
                  }
                  placeholder="1 in 1d20"
                  title="Depletion"
                  className="w-28 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-1 text-[10px] text-zinc-200 focus:outline-none focus:border-violet-500"
                />
              </div>
              <input
                value={customArtifact.form}
                onChange={(e) =>
                  setCustomArtifact((prev) => ({ ...prev, form: e.target.value }))
                }
                placeholder="Form / appearance (optional)"
                className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <textarea
                value={customArtifact.effect}
                onChange={(e) =>
                  setCustomArtifact((prev) => ({ ...prev, effect: e.target.value }))
                }
                placeholder="Effect description"
                className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-100 placeholder-zinc-600 h-14 resize-y focus:outline-none focus:border-violet-500"
              />
              <input
                value={customArtifact.quirk}
                onChange={(e) =>
                  setCustomArtifact((prev) => ({ ...prev, quirk: e.target.value }))
                }
                placeholder="Quirk (optional)"
                className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[10px] text-amber-200 placeholder-zinc-600 focus:outline-none focus:border-amber-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!customArtifact.name.trim()}
                  onClick={() => {
                    onUpdate({
                      ...character,
                      artifacts: [
                        ...character.artifacts,
                        {
                          id: makeId('art'),
                          name: customArtifact.name.trim(),
                          level: customArtifact.level,
                          depletion: customArtifact.depletion.trim() || '—',
                          form: customArtifact.form.trim(),
                          effect: customArtifact.effect.trim(),
                          depleted: false,
                          ...(customArtifact.quirk.trim()
                            ? { quirk: customArtifact.quirk.trim() }
                            : {}),
                        },
                      ],
                    });
                    setCustomArtifact({
                      name: '',
                      level: 1,
                      depletion: '1 in 1d20',
                      form: '',
                      effect: '',
                      quirk: '',
                    });
                    setShowCustomArtifact(false);
                  }}
                  className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-bold text-[11px]"
                >
                  Add Artifact
                </button>
              </div>
            </div>
          )}

          {lastDepletionRoll && (
            <div
              className={`mb-2 p-2 rounded-lg border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                lastDepletionRoll.depleted
                  ? 'bg-red-950/45 border-red-700/80 text-red-200'
                  : 'bg-emerald-950/35 border-emerald-700/70 text-emerald-200'
              }`}
            >
              <span>
                <strong>{lastDepletionRoll.artifactName}:</strong> {lastDepletionRoll.summary}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleRerollDepletion}
                  disabled={character.advancement.xpCurrent < 1}
                  className="px-2 py-0.5 rounded border border-amber-700/70 bg-amber-950/70 hover:bg-amber-900/70 disabled:opacity-35 disabled:cursor-not-allowed text-[10px] font-bold text-amber-200"
                  title="Spend 1 XP to reroll artifact depletion (keep the better result)"
                >
                  Reroll (1 XP)
                </button>
                <button
                  type="button"
                  onClick={() => setLastDepletionRoll(null)}
                  className="text-[10px] text-zinc-400 hover:text-white px-1"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {character.artifacts.map((art) => {
              const artSheetBadges = sheetMods.artifactBadges[art.id] ?? [];
              const artRollMod = extractArtifactRollModifier(art);
              return (
              <div
                key={art.id}
                className={`p-2.5 bg-zinc-950/50 border rounded-lg space-y-1 ${
                  art.depleted ? 'border-red-900/60 opacity-60' : 'border-zinc-800'
                }`}
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="font-bold text-xs text-zinc-100">{art.name}</h4>
                    <span className="text-[10px] text-zinc-500">Lvl {art.level}</span>
                    {art.sourcePack === 'csrd_2015' && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/50 border border-amber-800 text-amber-300">
                        Legacy{art.genrePack ? ` · ${art.genrePack}` : ''}
                      </span>
                    )}
                    {art.subcategory && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800/80 border border-zinc-700 text-zinc-400">
                        {art.subcategory}
                      </span>
                    )}
                    {art.depleted && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-950 text-red-300 font-bold">
                        DEPLETED
                      </span>
                    )}
                    {!art.depleted &&
                      artSheetBadges.map((badge) => (
                        <span
                          key={badge}
                          className="text-[9px] px-1.5 py-0.5 rounded border font-semibold bg-sky-950/50 border-sky-700/60 text-sky-200"
                          title="Automatically reflected on your character sheet while not depleted"
                        >
                          Sheet · {badge}
                        </span>
                      ))}
                    {!art.depleted && artRollMod && (
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded border font-semibold ${
                          artRollMod.isAutomatic
                            ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
                            : 'bg-violet-950/50 border-violet-700/60 text-violet-300'
                        }`}
                        title={
                          artRollMod.isAutomatic
                            ? `Auto-applied in Dice Roller${artRollMod.conditionLabel ? ` (${artRollMod.conditionLabel})` : ''}`
                            : `Optional modifier in Dice Roller${artRollMod.conditionLabel ? ` (${artRollMod.conditionLabel})` : ''}`
                        }
                      >
                        {artRollMod.isAutomatic ? 'Auto' : 'Roll Mod'} · {artRollMod.bonusLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {art.depleted ? (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate({
                            ...character,
                            artifacts: character.artifacts.map((a) =>
                              a.id === art.id ? { ...a, depleted: false } : a
                            ),
                          })
                        }
                        className="text-[10px] bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-800/60 px-1.5 py-0.5 rounded text-emerald-300"
                      >
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRollDepletion(art.id)}
                        className="text-[10px] bg-amber-950/50 hover:bg-amber-900/60 border border-amber-800/60 px-1.5 py-0.5 rounded text-amber-300"
                      >
                        Roll Depletion
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeArtifact(art.id)}
                      className="text-[10px] bg-zinc-800 hover:bg-red-950/60 px-1.5 py-0.5 rounded text-zinc-400 hover:text-red-300"
                    >
                      Remove
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-[10px]">
                  <span className="text-red-400">Depletion: {art.depletion || '—'}</span>
                  {art.form && <span className="text-zinc-500">Form: {art.form}</span>}
                </div>
                <p className="text-xs text-zinc-400">{art.effect}</p>
                {art.quirk && (
                  <p className="text-[10px] text-amber-300/90 italic">Quirk: {art.quirk}</p>
                )}
                {art.notes && (
                  <p className="text-[10px] text-zinc-500">Note: {art.notes}</p>
                )}
              </div>
              );
            })}
            {character.artifacts.length === 0 && (
              <p className="text-zinc-600 italic text-xs">No artifacts listed.</p>
            )}
          </div>
        </div>
      </div>

      {/* Advancement & Active Effects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Tier {character.tier} Advancements
              </h3>
              <p className="text-[10px] text-zinc-400">
                {currentTierRecord.completedChoices.length} / 4 complete (4 XP or GM Advance each)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {character.sentence.focus.name && (
                <button
                  type="button"
                  onClick={() => setShowFocusTreeModal(true)}
                  className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[10px] font-bold transition-colors"
                >
                  View Focus Tree
                </button>
              )}
              {readyForTierUp ? (
                <button
                  type="button"
                  onClick={() => setAdvanceModalMode('tier_up')}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition-colors"
                >
                  Advance to Tier {Math.min(6, character.tier + 1)} →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAdvanceModalMode('advance')}
                  disabled={currentTierRecord.completedChoices.length >= 4}
                  className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-[10px] font-bold transition-colors"
                >
                  + Advance
                </button>
              )}
            </div>
          </div>

          {/* 4-Step Progress Bar */}
          <div className="grid grid-cols-4 gap-1">
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className={`h-1.5 rounded-full transition-colors ${
                  slot < currentTierRecord.completedChoices.length
                    ? 'bg-emerald-500'
                    : 'bg-zinc-800'
                }`}
              />
            ))}
          </div>

          {/* Standard Slot Overview Pills */}
          <div className="flex flex-wrap gap-1 text-[10px]">
            {(
              [
                'increase_capabilities',
                'move_toward_perfection',
                'extra_effort',
                'skill_training',
                'other',
              ] as const
            ).map((type) => {
              const count = currentTierRecord.completedChoices.filter(
                (c) => c.type === type
              ).length;
              const done = count > 0;
              return (
                <span
                  key={type}
                  className={`px-1.5 py-0.5 rounded border ${
                    done
                      ? 'bg-emerald-950/40 border-emerald-700/80 text-emerald-200'
                      : 'bg-zinc-900/80 border-zinc-800 text-zinc-500'
                  }`}
                >
                  {done ? '✓ ' : ''}
                  {ADVANCEMENT_LABELS[type].short}
                  {type === 'other' && count > 1 ? ` ×${count}` : ''}
                </span>
              );
            })}
          </div>

          {/* Completed Choices List with Undo */}
          {currentTierRecord.completedChoices.length > 0 ? (
            <div className="space-y-1">
              {currentTierRecord.completedChoices.map((choice, idx) => (
                <div
                  key={choice.id ?? `${choice.type}-${idx}`}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-zinc-900/90 border border-zinc-800 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="text-zinc-200 font-medium truncate">{choice.detail}</div>
                    <div className="text-[9px] text-zinc-500">
                      {choice.xpCost > 0 ? `${choice.xpCost} XP` : 'GM Advance'}
                      {(() => {
                        const rp =
                          choice.appliedDelta?.grantedResourcePoints ??
                          choice.grantedResourcePoints ??
                          (choice.grantedResourcePoint ? 1 : 0);
                        return rp > 0 ? ` · +${rp} RP` : '';
                      })()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUndoAdvancement(idx)}
                    className="shrink-0 px-1.5 py-0.5 rounded bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-400 hover:text-zinc-200 transition-colors"
                    title="Undo advancement and refund XP/RP"
                  >
                    Undo
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-zinc-500">
              No advancements taken in Tier {character.tier} yet. Click{' '}
              <strong className="text-zinc-300">+ Advance</strong> to spend 4 XP (or take a GM
              Advance) and apply Pools, Edge, Effort, Skills, or Focus Tree abilities automatically.
            </p>
          )}

          {/* Previous Tiers History */}
          {character.advancement.tierHistory.some(
            (t) => t.tier < character.tier && t.completedChoices.length > 0
          ) && (
            <details className="pt-1 border-t border-zinc-800/80 text-[10px] text-zinc-400">
              <summary className="cursor-pointer hover:text-zinc-200 select-none font-bold">
                Previous Tier History
              </summary>
              <div className="mt-1.5 space-y-1.5">
                {character.advancement.tierHistory
                  .filter((t) => t.tier < character.tier && t.completedChoices.length > 0)
                  .sort((a, b) => b.tier - a.tier)
                  .map((rec) => (
                    <div key={rec.tier} className="space-y-0.5">
                      <div className="font-bold text-zinc-300">Tier {rec.tier}</div>
                      <ul className="list-disc list-inside text-zinc-400">
                        {rec.completedChoices.map((c, i) => (
                          <li key={c.id ?? i}>{c.detail}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            </details>
          )}
        </div>

        <div className="space-y-4">
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
              Active Effects & Gear
            </h3>
            {(character.activeEffects ?? []).length > 0 && (
              <div className="space-y-1">
                {character.activeEffects?.map((eff) => (
                  <div
                    key={eff.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-violet-950/30 border border-violet-800/50 text-xs"
                  >
                    <div>
                      <span className="font-bold text-violet-200">{eff.name}</span>
                      {eff.stepModifier !== undefined && eff.stepModifier !== 0 && (
                        <span className="ml-1.5 text-[10px] text-violet-300">
                          ({eff.stepModifier > 0 ? `+${eff.stepModifier}` : eff.stepModifier} step)
                        </span>
                      )}
                      {eff.duration && (
                        <span className="ml-1.5 text-[9px] text-zinc-400">
                          {RECOVERY_LINKED_LABELS[eff.duration]}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => removeActiveEffect(eff.id)}
                      className="text-zinc-500 hover:text-red-400 text-sm leading-none"
                    >
                      &times;
                    </button>
                  </div>
                ))}
              </div>
            )}
  
            <div className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-[11px] text-zinc-400">
                  Currency:{' '}
                  <strong className="text-amber-300 tabular-nums">
                    {character.inventory.currency.amount} {character.inventory.currency.unitName}
                  </strong>
                </div>
                <div className="flex items-center gap-1">
                  {[-10, -1, 1, 10].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => adjustCurrency(d)}
                      disabled={d < 0 && character.inventory.currency.amount <= 0}
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold tabular-nums transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                        d < 0
                          ? 'bg-zinc-950 border-red-900/60 hover:bg-red-950/60 text-red-300'
                          : 'bg-zinc-950 border-emerald-900/60 hover:bg-emerald-950/60 text-emerald-300'
                      }`}
                    >
                      {d > 0 ? `+${d}` : `−${Math.abs(d)}`}
                    </button>
                  ))}
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const amt = parseInt(currencyDelta, 10);
                  if (!Number.isFinite(amt) || amt <= 0) return;
                  adjustCurrency(amt);
                  setCurrencyDelta('');
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={currencyDelta}
                  onChange={(e) => setCurrencyDelta(e.target.value)}
                  placeholder="Amount…"
                  className="w-24 bg-zinc-950 border border-zinc-700 rounded px-2 py-0.5 text-[11px] text-zinc-100 tabular-nums focus:outline-none focus:border-amber-500"
                  aria-label="Currency amount to gain or spend"
                />
                <button
                  type="submit"
                  disabled={!currencyDelta || parseInt(currencyDelta, 10) <= 0}
                  className="px-2 py-0.5 rounded border border-emerald-700/60 bg-emerald-950/60 hover:bg-emerald-900/60 text-[10px] font-bold text-emerald-200 disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  Gain
                </button>
                <button
                  type="button"
                  disabled={
                    !currencyDelta ||
                    parseInt(currencyDelta, 10) <= 0 ||
                    character.inventory.currency.amount <= 0
                  }
                  onClick={() => {
                    const amt = parseInt(currencyDelta, 10);
                    if (!Number.isFinite(amt) || amt <= 0) return;
                    adjustCurrency(-amt);
                    setCurrencyDelta('');
                  }}
                  className="px-2 py-0.5 rounded border border-red-800/60 bg-red-950/60 hover:bg-red-900/60 text-[10px] font-bold text-red-200 disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  Spend
                </button>
              </form>
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {character.inventory.gear.map((item) => (
                <div
                  key={item.id}
                  className="flex justify-between items-center px-2 py-1 bg-zinc-900/60 border border-zinc-800 rounded text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-zinc-200">
                      {item.name}
                      {item.quantity > 1 && ` ×${item.quantity}`}
                    </span>
                    {item.description && (
                      <span className="text-[10px] text-zinc-500 ml-2">{item.description}</span>
                    )}
                  </div>
                  <button
                    onClick={() => removeGear(item.id)}
                    className="text-[10px] text-zinc-500 hover:text-red-400 ml-2"
                  >
                    &times;
                  </button>
                </div>
              ))}
              {character.inventory.gear.length === 0 &&
                (character.activeEffects?.length ?? 0) === 0 && (
                  <p className="text-xs italic text-zinc-600">No gear or active effects.</p>
                )}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
              Proficiencies (&ldquo;Freely Use&rdquo;)
            </h3>
            <div className="flex flex-wrap gap-1">
              {sheetMods.proficiencies.effective.map((p) => {
                const grantedBy = sheetMods.proficiencies.addedBySource[p];
                const isDerivedOnly = !character.proficiencies.includes(p);
                return (
                  <span
                    key={p}
                    className={`px-2 py-0.5 rounded border text-[10px] ${
                      isDerivedOnly
                        ? 'bg-violet-950/50 border-violet-700/60 text-violet-200'
                        : 'bg-emerald-950/40 border-emerald-800/50 text-emerald-300'
                    }`}
                    title={
                      grantedBy?.length
                        ? `Granted by: ${grantedBy.map((g) => g.sourceName).join(', ')}`
                        : undefined
                    }
                  >
                    {PROFICIENCY_LABELS[p] ?? p}
                    {isDerivedOnly && grantedBy?.[0] && (
                      <span className="ml-1 text-[9px] text-violet-300/80">
                        · {grantedBy[0].sourceName}
                      </span>
                    )}
                  </span>
                );
              })}
              {sheetMods.proficiencies.customWeapons.map((cw) => (
                <span
                  key={`${cw.sourceId}-${cw.label}`}
                  className="px-2 py-0.5 rounded bg-violet-950/50 border border-violet-700/60 text-[10px] text-violet-200"
                  title={`Weapon group proficiency from ${cw.sourceKind}: ${cw.sourceName}`}
                >
                  {cw.label}
                  <span className="ml-1 text-[9px] text-violet-300/80">· {cw.sourceName}</span>
                </span>
              ))}
              {sheetMods.proficiencies.effective.length === 0 &&
                sheetMods.proficiencies.customWeapons.length === 0 && (
                  <span className="text-xs italic text-zinc-600">None listed.</span>
                )}
            </div>
          </div>
        </div>
      </div>

      {/* Followers & Notes */}
      {(character.followers.length > 0 ||
        character.background ||
        character.appearance ||
        character.notes) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {character.followers.length > 0 && (
            <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                  Followers
                </h3>
                <span className="text-[9px] text-zinc-500">
                  +1 Lvl every 2 tiers after acquiring
                </span>
              </div>
              {character.followers.map((f) => {
                const defaultHealth = getFollowerDefaultHealth(f.level);
                const defaultDmg = getFollowerDefaultDamage(f.level);
                const assetGrant = getFollowerAssetGrant(f);
                return (
                  <div
                    key={f.id}
                    className="p-2.5 rounded bg-zinc-900/70 border border-zinc-800 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-zinc-100">
                        {f.name}{' '}
                        <span className="text-zinc-400 font-normal">
                          Lvl {f.level} · {f.role}
                        </span>
                      </div>
                      <span
                        className="px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-700/60 text-[10px] font-bold text-emerald-300"
                        title="OG-CRD: Followers grant +1 asset, or +2 assets if level or relevant modification is 5+."
                      >
                        +{assetGrant} Asset{assetGrant > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-300">
                      <span>
                        <span className="text-zinc-500">Health:</span>{' '}
                        {f.healthOrWounds?.trim() || `${defaultHealth} (Lvl×3)`}
                      </span>
                      <span>
                        <span className="text-zinc-500">Damage:</span>{' '}
                        {f.damage ?? defaultDmg}
                      </span>
                    </div>
                    {f.modifications && f.modifications.length > 0 && (
                      <div className="text-[10px] text-sky-300">
                        <span className="text-zinc-500">Modifications:</span>{' '}
                        {f.modifications.join(', ')}
                      </div>
                    )}
                    {f.abilities && f.abilities.length > 0 && (
                      <div className="text-[10px] text-violet-300">
                        <span className="text-zinc-500">Abilities:</span>{' '}
                        {f.abilities.join(', ')}
                      </div>
                    )}
                    {f.notes && <div className="text-[10px] text-zinc-400">{f.notes}</div>}
                  </div>
                );
              })}
            </div>
          )}
          {(character.background || character.appearance || character.notes) && (
            <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-1.5 text-xs">
              <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Background & Notes
              </h3>
              {character.appearance && (
                <p className="text-zinc-400">
                  <strong className="text-zinc-300">Appearance:</strong> {character.appearance}
                </p>
              )}
              {character.background && (
                <p className="text-zinc-400">
                  <strong className="text-zinc-300">Background:</strong> {character.background}
                </p>
              )}
              {character.notes && (
                <p className="text-zinc-400 whitespace-pre-wrap">
                  <strong className="text-zinc-300">Notes:</strong> {character.notes}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Legacy Conversion Summary (only shown when imported 2015–2025 options have notes) */}
      {(() => {
        const conversionNotes = collectCharacterConversionNotes(character);
        if (conversionNotes.length === 0) return null;
        return (
          <details className="px-3 py-1.5 rounded-lg bg-amber-950/25 border border-amber-800/60 text-[11px] text-amber-200">
            <summary className="cursor-pointer font-bold text-amber-300 select-none">
              Legacy (2015–2025) → 2026 Conversion Summary ({conversionNotes.length})
            </summary>
            <ul className="mt-1.5 space-y-0.5 text-[10px] text-amber-200/90 list-disc list-inside">
              {conversionNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </details>
        );
      })()}
      </div>

      {showFocusTreeModal && (
        <FocusTreeModal
          character={character}
          crdPack={crdPack}
          csrdPack={csrdPack}
          isLoadingCatalog={isLoadingCrd || isLoadingCsrd}
          onClose={() => setShowFocusTreeModal(false)}
          onOpenAdvance={() => setAdvanceModalMode(readyForTierUp ? 'tier_up' : 'advance')}
        />
      )}

      {advanceModalMode && (
        <AdvancementModal
          character={character}
          initialView={advanceModalMode}
          crdPack={crdPack}
          csrdPack={csrdPack}
          isLoadingCatalog={isLoadingCrd || isLoadingCsrd}
          onUpdate={handleProgressionUpdate}
          onClose={() => setAdvanceModalMode(null)}
        />
      )}

      {showCypherPicker && (
        <CatalogPickerModal
          kind="cypher"
          characterGenre={character.genre}
          onClose={() => setShowCypherPicker(false)}
          onSelectCypher={(cyp, { rollLevel }) => {
            onUpdate({
              ...character,
              cyphers: [
                ...character.cyphers,
                catalogCypherToCypherItem(cyp, { genre: character.genre, rollLevel }),
              ],
            });
            flashNotice(`Added cypher: ${cyp.name}`);
          }}
        />
      )}

      {showArtifactPicker && (
        <CatalogPickerModal
          kind="artifact"
          characterGenre={character.genre}
          onClose={() => setShowArtifactPicker(false)}
          onSelectArtifact={(art, { rollLevel, quirk }) => {
            onUpdate({
              ...character,
              artifacts: [
                ...character.artifacts,
                catalogArtifactToArtifactItem(art, { rollLevel, quirk }),
              ],
            });
            flashNotice(`Added artifact: ${art.name}`);
          }}
        />
      )}

      {pendingRecovery && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3"
          role="dialog"
          aria-modal="true"
          aria-label={`${pendingRecovery.label} recovery roll result`}
          onClick={() => setPendingRecovery(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-zinc-900 border border-emerald-700/70 shadow-2xl p-4 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest">
                  {pendingRecovery.label}
                </p>
                <h2 className="text-lg font-bold text-emerald-100 leading-tight mt-0.5">
                  Rolled {pendingRecovery.total}
                </h2>
                <p className="text-[11px] text-emerald-300/90 mt-1">
                  1d6: {pendingRecovery.rolledDie} + Tier {character.tier}
                  {pendingRecovery.bonusParts && pendingRecovery.bonusParts.length > 0
                    ? ` ${pendingRecovery.bonusParts.map((part) => `(${part})`).join(' ')}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingRecovery(null)}
                aria-label="Close"
                className="text-zinc-400 hover:text-white text-lg leading-none px-1"
              >
                ×
              </button>
            </div>

            {sheetMods.recoveries.conditionalNotes.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {sheetMods.recoveries.conditionalNotes.map((note, idx) => (
                  <span
                    key={`rec-cond-${note.sourceId}-${idx}`}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-950/70 border border-zinc-700/80 text-zinc-300"
                  >
                    {note.label}
                  </span>
                ))}
              </div>
            )}

            {pendingRecovery.perStatBonusNotes && pendingRecovery.perStatBonusNotes.length > 0 && (
              <div className="text-[11px] text-violet-300 font-medium">
                Auto-restored: {pendingRecovery.perStatBonusNotes.join(' · ')}
              </div>
            )}

            {pendingRecovery.woundSummary && (
              <div className="text-[11px] text-emerald-300 font-medium">
                Wounds: {pendingRecovery.woundSummary}
              </div>
            )}

            {pendingRecovery.needsOneHourChoice && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-zinc-300">Wound removal choice:</span>
                <button
                  onClick={() => handleOneHourWoundChoice('moderate')}
                  disabled={character.wounds.moderate.current <= 0}
                  className="px-2 py-1 rounded bg-zinc-950 border border-orange-700/60 hover:bg-orange-950/60 text-orange-300 disabled:opacity-40 text-[10px] font-bold"
                >
                  −1 Moderate ({character.wounds.moderate.current})
                </button>
                <button
                  onClick={() => handleOneHourWoundChoice('minor')}
                  disabled={character.wounds.minor.current <= 0}
                  className="px-2 py-1 rounded bg-zinc-950 border border-amber-700/60 hover:bg-amber-950/60 text-amber-300 disabled:opacity-40 text-[10px] font-bold"
                >
                  −All Minor ({character.wounds.minor.current})
                </button>
              </div>
            )}

            {pendingRecovery.needsTenHourChoice && (
              <div className="space-y-1 pt-0.5">
                <div className="text-[11px] text-zinc-300">
                  10-hour wound removal (OG-CRD):
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => handleTenHourWoundChoice('all')}
                    className="px-2 py-1 rounded bg-zinc-950 border border-emerald-700/60 hover:bg-emerald-950/60 text-emerald-300 text-[10px] font-bold"
                  >
                    Remove All Minor &amp; Mod
                  </button>
                  <button
                    onClick={() => handleTenHourWoundChoice('swap_moderate_for_minor')}
                    className="px-2 py-1 rounded bg-zinc-950 border border-amber-700/60 hover:bg-amber-950/60 text-amber-300 text-[10px] font-bold"
                    title="Exchange removing one moderate wound for removing all minor wounds instead"
                  >
                    Swap: Keep 1 Mod, Clear All Minor
                  </button>
                </div>
              </div>
            )}

            {pendingRecovery.majorTaskOffered && character.wounds.major.current > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-zinc-300">Major wound:</span>
                <button
                  onClick={handleTenHourMajorTask}
                  className="px-2 py-1 rounded bg-zinc-950 border border-red-700/60 hover:bg-red-950/60 text-red-300 text-[10px] font-bold"
                >
                  Roll D6 Might (−1 Major)
                </button>
              </div>
            )}

            {pendingRecovery.duration === 'ten_hour' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={handleResetRecoveries}
                  className="px-2 py-1 rounded bg-zinc-950 border border-sky-700/60 hover:bg-sky-950/60 text-sky-300 text-[10px] font-bold"
                  title="Ten-hour recovery usually begins a new day and refreshes all 4 recovery rolls."
                >
                  Start New Day (Reset All Recoveries)
                </button>
              </div>
            )}

            {pendingRecovery.expiredNames.length > 0 && (
              <div className="text-[11px] text-amber-300">
                Ended effects: {pendingRecovery.expiredNames.join(', ')}
              </div>
            )}

            <div className="pt-2 border-t border-zinc-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">
                  Points left: <strong className="text-emerald-200">{pendingRecovery.remaining}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleRerollRecovery}
                  disabled={character.advancement.xpCurrent < 1}
                  className="px-2.5 py-1 rounded border border-amber-700/70 bg-amber-950/60 hover:bg-amber-900/60 disabled:opacity-35 disabled:cursor-not-allowed text-[10px] font-bold text-amber-200"
                  title="Spend 1 XP to reroll 1d6 and keep the higher result"
                >
                  Reroll (1 XP)
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['might', 'speed', 'intellect'] as StatName[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => allocateRecoveryPoint(s)}
                    disabled={
                      pendingRecovery.remaining <= 0 ||
                      character.stats[s].currentPool >= sheetMods.stats[s].effectiveMaxPool
                    }
                    className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-emerald-500 disabled:opacity-40 text-[10px] font-bold text-zinc-100"
                  >
                    <div>+1 {STAT_CONFIG[s].label}</div>
                    <div className="text-[9px] font-normal text-zinc-400">
                      {character.stats[s].currentPool}/{sheetMods.stats[s].effectiveMaxPool}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function CounterBox({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
}) {
  return (
    <div
      className="bg-zinc-950/60 border border-zinc-800 p-2 rounded-lg text-center"
      title={sublabel}
    >
      <p className="text-[9px] text-zinc-500 uppercase tracking-wider">{label}</p>
      <p className="text-base font-bold text-zinc-100 mt-0.5">{value}</p>
      {sublabel && (
        <p className="text-[8px] text-violet-300 truncate mt-0.5">{sublabel}</p>
      )}
    </div>
  );
}
