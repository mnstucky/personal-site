'use client';

import { useState } from 'react';
import {
  CypherCharacter,
  DefenseKind,
  DiceRollLogEntry,
  DiceRollPreset,
  GmTaskSubmission,
  NpcTarget,
  StatName,
  calculateTaskRoll,
} from '../../types/cypher';
import {
  GM_TASK_TYPE_META,
  PRESET_GM_MODIFIERS,
  applyMinRollFloor,
  applyWound,
  buildDiegeticDifficultyCue,
  buildGmTaskPreset,
  computeInitiativeTotal,
  ensureUnarmedWeapon,
  evaluateD20Outcome,
  formatDefenseConsequence,
  getArmorModifiers,
  getSkillSteps,
  getWeaponAttackMode,
  isBaseDifficultyLocked,
  isNpcDefeated,
  isRollBetter,
  isWeaponExplosive,
  makeId,
  removeWound,
  rollD20,
} from '../../lib/cypherRules';
import {
  ApplicableEnablerModifier,
  extractMinRollSpec,
  getApplicableEnablerModifiers,
} from '../../lib/enablerModifiers';
import {
  computeCharacterSheetModifiers,
  getMatchingNoGmiRules,
} from '../../lib/sheetModifiers';
import { getMatchingSkillsForRoll } from '../../lib/skillAndAbilityRules';
import { useCypherCatalog } from '../hooks/useCypherCatalog';
import {
  DiceRollOutcomeState,
  DiceRollerResultOverlay,
} from './DiceRollerResultOverlay';

interface DiceRollerModalProps {
  character: CypherCharacter;
  preset: DiceRollPreset | null;
  targets?: NpcTarget[];
  onUpdateTarget?: (updated: NpcTarget) => void;
  onClose: () => void;
  onLogRoll: (entry: DiceRollLogEntry) => void;
  onUpdateCharacter: (updated: CypherCharacter) => void;
  onResolveTask?: (taskId: string, submission: GmTaskSubmission) => void;
}

const STAT_META: Record<StatName, { label: string; color: string; ring: string; bg: string }> = {
  might: {
    label: 'Might',
    color: 'text-orange-400',
    ring: 'border-orange-500/60',
    bg: 'bg-orange-500/10',
  },
  speed: {
    label: 'Speed',
    color: 'text-emerald-400',
    ring: 'border-emerald-500/60',
    bg: 'bg-emerald-500/10',
  },
  intellect: {
    label: 'Intellect',
    color: 'text-sky-400',
    ring: 'border-sky-500/60',
    bg: 'bg-sky-500/10',
  },
};

const STAT_LABELS: Record<StatName, string> = {
  might: STAT_META.might.label,
  speed: STAT_META.speed.label,
  intellect: STAT_META.intellect.label,
};

export function DiceRollerModal({
  character,
  preset,
  targets = [],
  onUpdateTarget,
  onClose,
  onLogRoll,
  onUpdateCharacter,
  onResolveTask,
}: DiceRollerModalProps) {
  const gmTask = preset?.gmTask;
  const isRetry = !!gmTask?.isRetry;
  const gmTaskIsInitiative = gmTask?.taskType === 'initiative';
  const initialIsInitiative =
    gmTaskIsInitiative ||
    !!preset?.isInitiative ||
    (!gmTask && !preset?.isAttack && /\binitiative\b/i.test(preset?.label ?? ''));

  const initialWeapon = preset?.weaponId
    ? ensureUnarmedWeapon(character.inventory?.weapons ?? []).find(
        (w) => w.id === preset.weaponId
      )
    : undefined;
  const initialIsExplosive =
    !!preset?.isAreaAttack ||
    (initialWeapon ? isWeaponExplosive(initialWeapon) : false) ||
    (preset?.weaponTraits?.some((t) => t.toLowerCase() === 'explosive') ?? false);

  const initialSkillMatch = getMatchingSkillsForRoll(character, {
    kind: preset?.kind ?? 'task',
    stat: preset?.stat ?? 'speed',
    label: preset?.label ?? 'Custom Task Roll',
    isAttack: preset?.isAttack ?? false,
    isInitiative: initialIsInitiative,
    defenseKind: preset?.defenseKind,
    weapon: initialWeapon,
    taskType: gmTask?.taskType,
    taskDescription: gmTask?.description,
    isRetry,
    hasGmTask: !!gmTask,
  });

  const [stat, setStat] = useState<StatName>(preset?.stat ?? 'speed');
  const [label, setLabel] = useState<string>(preset?.label ?? 'Custom Task Roll');
  const [baseDifficulty, setBaseDifficulty] = useState<number>(preset?.baseDifficulty ?? 3);
  const [selectedTargetId, setSelectedTargetId] = useState<string>(preset?.targetId ?? 'custom');
  const [targetChosen, setTargetChosen] = useState<boolean>(!!preset?.targetId);
  const [ignoreTargetArmor, setIgnoreTargetArmor] = useState<boolean>(false);
  const [damageApplied, setDamageApplied] = useState<boolean>(false);
  const [skillSteps, setSkillSteps] = useState<number>(
    preset?.skillSteps && preset.skillSteps !== 0
      ? preset.skillSteps
      : initialSkillMatch.autoMatchedSkills.length > 0
        ? initialSkillMatch.autoSkillSteps
        : (preset?.skillSteps ?? 0)
  );
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(
    initialSkillMatch.autoSkill?.id ?? null
  );
  const [assetSteps, setAssetSteps] = useState<number>(preset?.assetSteps ?? 0);
  const [effortLevels, setEffortLevels] = useState<number>(preset?.effortLevels ?? 0);
  const [effortForDamage, setEffortForDamage] = useState<number>(0);
  const [effortForEffect, setEffortForEffect] = useState<number>(0);
  // Stateful base situational steps so switching Dodge <-> Block replaces instead of double-counting!
  const [baseSituationalSteps, setBaseSituationalSteps] = useState<number>(
    preset?.situationalSteps ?? 0
  );
  const [extraSituational, setExtraSituational] = useState<number>(0);
  const [selectedPresetModLabels, setSelectedPresetModLabels] = useState<string[]>([]);
  const [showPresetMods, setShowPresetMods] = useState<boolean>(false);
  const [showCyphersDrawer, setShowCyphersDrawer] = useState<boolean>(false);
  const [abilityCost, setAbilityCost] = useState<number>(preset?.abilityCost ?? 0);
  const [applyMinorWoundCost, setApplyMinorWoundCost] = useState<boolean>(
    (preset?.abilityMinorWoundCost ?? 0) > 0
  );
  const [isAttack, setIsAttack] = useState<boolean>(preset?.isAttack ?? false);
  const [isInitiative, setIsInitiative] = useState<boolean>(initialIsInitiative);
  const [isAreaAttack, setIsAreaAttack] = useState<boolean>(
    !!gmTask?.isAreaAttack || initialIsExplosive
  );
  const [isLuckyShotLocal, setIsLuckyShotLocal] = useState<boolean>(
    !!preset?.isLuckyShot
  );
  const isLuckyShot = !!gmTask?.isLuckyShot || isLuckyShotLocal;
  const [allowUnawareEase, setAllowUnawareEase] = useState<boolean>(false);
  const [weaponBaseDamage, setWeaponBaseDamage] = useState<number>(preset?.weaponBaseDamage ?? 0);
  const [chosenNaturalMode, setChosenNaturalMode] = useState<'damage' | 'effect'>('damage');
  const [autoSpendPool, setAutoSpendPool] = useState<boolean>(true);
  const [applyActiveEffects, setApplyActiveEffects] = useState<boolean>(true);
  const [activeDefenseKind, setActiveDefenseKind] = useState<DefenseKind | undefined>(
    preset?.defenseKind
  );
  const [isGuarding, setIsGuarding] = useState<boolean>(false);
  const [defenseNotes, setDefenseNotes] = useState<string[]>(preset?.situationalNotes ?? []);
  const [consequenceApplied, setConsequenceApplied] = useState<string | null>(null);
  const [lastRoll, setLastRoll] = useState<DiceRollOutcomeState | null>(null);
  const [lastLogEntry, setLastLogEntry] = useState<DiceRollLogEntry | null>(null);
  const [lastSubmission, setLastSubmission] = useState<GmTaskSubmission | null>(null);
  const [enablerOverrides, setEnablerOverrides] = useState<Record<string, boolean>>({});
  const [xpSpentOnTaskLuckyShot, setXpSpentOnTaskLuckyShot] = useState<boolean>(false);

  const usesLegacyCatalog =
    character.sentence.descriptor?.sourcePack === 'csrd_2015' ||
    character.sentence.secondaryDescriptor?.sourcePack === 'csrd_2015' ||
    character.sentence.type?.sourcePack === 'csrd_2015' ||
    character.sentence.focus?.sourcePack === 'csrd_2015' ||
    character.abilities.some((a) => a.sourcePack === 'csrd_2015');
  const { crdPack, csrdPack } = useCypherCatalog(usesLegacyCatalog);

  const isDefenseRoll = preset?.kind === 'defense' || !!activeDefenseKind;
  const isAutoHit = !!gmTask?.defenseAutoHit;
  const unawareNoEaseActive = !!gmTask?.defenseUnawareNoEase && !allowUnawareEase;
  const equippedShield =
    (character.inventory?.shields ?? []).find(
      (s) => s.equipped && s.status !== 'broken'
    ) ?? null;

  const activeWeapon = preset?.weaponId
    ? ensureUnarmedWeapon(character.inventory?.weapons ?? []).find(
        (w) => w.id === preset.weaponId
      )
    : undefined;
  const isMeleeWeapon = !!activeWeapon && getWeaponAttackMode(activeWeapon) === 'melee';
  const activeAbility = preset?.abilityId
    ? character.abilities.find((a) => a.id === preset.abilityId)
    : undefined;
  const abilityTrainedSteps =
    preset?.abilityTrained || activeAbility?.isTrained ? 1 : 0;

  const rollContext = {
    kind: preset?.kind ?? 'task',
    stat,
    label,
    isAttack,
    isInitiative,
    defenseKind: activeDefenseKind,
    weapon: activeWeapon,
    taskType: gmTask?.taskType ?? (isInitiative ? ('initiative' as const) : undefined),
    taskDescription: gmTask?.description,
    isRetry,
    skillSteps,
    hasGmTask: !!gmTask,
  };

  const sheetMods = computeCharacterSheetModifiers(character, { crdPack, csrdPack });
  const matchingNoGmiRules = getMatchingNoGmiRules(sheetMods.noGmiOnNaturalOne, rollContext);
  const matchedSkills = getMatchingSkillsForRoll(character, rollContext);
  const applicableEnablers = getApplicableEnablerModifiers(character, rollContext, sheetMods);

  const isEnablerEnabled = (mod: ApplicableEnablerModifier) =>
    enablerOverrides[mod.abilityId] ?? mod.defaultEnabled;

  const activeEnablers = applicableEnablers.filter(isEnablerEnabled);
  const effectiveEffortEaseInput = unawareNoEaseActive ? 0 : effortLevels;
  const totalAppliedEffort = effectiveEffortEaseInput + effortForDamage + effortForEffect;

  const enablerEaseSteps = unawareNoEaseActive
    ? 0
    : activeEnablers.reduce((sum, m) => sum + m.effect.easeSteps, 0);
  const enablerAssetSteps = unawareNoEaseActive
    ? 0
    : activeEnablers.reduce((sum, m) => sum + m.effect.assetSteps, 0);
  const effectiveAssetCap = activeEnablers.reduce(
    (cap, m) => Math.max(cap, m.effect.assetCapOverride ?? 2),
    2
  );
  const enablerDamageBonus = isAttack
    ? activeEnablers.reduce(
        (sum, m) => sum + (m.damageAlreadyInWeaponBase ? 0 : m.effect.damageBonus),
        0
      )
    : 0;
  const enablerFreeEffort = unawareNoEaseActive
    ? 0
    : activeEnablers.reduce((sum, m) => {
        if (m.effect.requiresEffort && totalAppliedEffort < 1) return sum;
        return sum + m.resolvedFreeEffortLevels;
      }, 0);

  const abilityCostPoolChoices: StatName[] = (() => {
    const baseStat = activeAbility?.cost?.stat ?? preset?.stat;
    const alt = preset?.abilityAltStats ?? activeAbility?.cost?.altStats ?? [];
    if (!baseStat || alt.length === 0) return [];
    return Array.from(new Set([baseStat, ...alt]));
  })();
  const minorWoundCost =
    preset?.abilityMinorWoundCost ?? activeAbility?.cost?.minorWoundCost ?? 0;
  const gmIntrusionMax =
    preset?.gmIntrusionMax ?? activeAbility?.gmIntrusionMax ?? 1;

  const activeAbilityMinRollSpec = activeAbility
    ? extractMinRollSpec(activeAbility.description ?? '')
    : null;
  const resolvedAbilityMinRoll = (() => {
    if (!activeAbilityMinRollSpec?.minRoll) return null;
    const base =
      activeAbilityMinRollSpec.minRollTierScaling &&
      character.tier >= activeAbilityMinRollSpec.minRollTierScaling.minTier
        ? Math.max(
            activeAbilityMinRollSpec.minRoll,
            activeAbilityMinRollSpec.minRollTierScaling.minRoll
          )
        : activeAbilityMinRollSpec.minRoll;
    return {
      floor: base,
      sourceName: activeAbility!.name,
      effortStep: activeAbilityMinRollSpec.minRollEffortStep,
      preventsNat1Gmi: activeAbilityMinRollSpec.preventsNat1Gmi,
    };
  })();

  const baseActiveMinRoll = activeEnablers.reduce<{
    floor: number;
    sourceName: string;
    effortStep?: number;
    preventsNat1Gmi?: boolean;
  } | null>((best, m) => {
    if (!m.resolvedMinRoll) return best;
    if (!best || m.resolvedMinRoll > best.floor) {
      return {
        floor: m.resolvedMinRoll,
        sourceName: m.abilityName,
        effortStep: m.effect.minRollEffortStep,
        preventsNat1Gmi: m.effect.preventsNat1Gmi,
      };
    }
    return best;
  }, resolvedAbilityMinRoll);

  const activeMinRoll = baseActiveMinRoll
    ? {
        ...baseActiveMinRoll,
        floor: Math.min(
          20,
          baseActiveMinRoll.floor +
            (baseActiveMinRoll.effortStep ? effortForEffect * baseActiveMinRoll.effortStep : 0)
        ),
      }
    : null;

  let sameStatEnablerCost = 0;
  const otherStatRawCosts: Partial<Record<StatName, number>> = {};
  for (const mod of activeEnablers) {
    const pc = mod.effect.poolCost;
    if (!pc || pc.amount <= 0) continue;
    if (pc.stat === stat) {
      sameStatEnablerCost += pc.amount;
    } else {
      otherStatRawCosts[pc.stat] = (otherStatRawCosts[pc.stat] ?? 0) + pc.amount;
    }
  }
  const otherStatNetCosts: Array<{ stat: StatName; raw: number; net: number }> = (
    ['might', 'speed', 'intellect'] as StatName[]
  )
    .filter((s) => (otherStatRawCosts[s] ?? 0) > 0)
    .map((s) => {
      const raw = otherStatRawCosts[s] ?? 0;
      return {
        stat: s,
        raw,
        net: Math.max(0, raw - sheetMods.stats[s].effectiveEdge),
      };
    });

  const handleToggleInitiative = (checked: boolean) => {
    setIsInitiative(checked);
    if (checked) {
      setIsAttack(false);
      setEffortForDamage(0);
      setStat('speed');
      const nextSkillMatch = getMatchingSkillsForRoll(character, {
        kind: preset?.kind ?? 'task',
        stat: 'speed',
        label,
        isAttack: false,
        isInitiative: true,
        taskType: 'initiative',
        taskDescription: gmTask?.description,
        isRetry,
        hasGmTask: !!gmTask,
      });
      if (nextSkillMatch.autoMatchedSkills.length > 0) {
        setSkillSteps(nextSkillMatch.autoSkillSteps);
        setSelectedSkillId(nextSkillMatch.autoSkill?.id ?? null);
      }
    }
  };

  const switchConventionalDefense = (nextKind: DefenseKind) => {
    setActiveDefenseKind(nextKind);
    if (!gmTask) return;
    const rebuilt = buildGmTaskPreset(gmTask, character, { defenseKind: nextKind });
    const nextSkillMatch = getMatchingSkillsForRoll(character, {
      kind: 'defense',
      stat: rebuilt.stat,
      label: rebuilt.label,
      isAttack: false,
      defenseKind: nextKind,
      taskType: gmTask.taskType,
      taskDescription: gmTask.description,
      isRetry,
      hasGmTask: true,
    });
    setStat(rebuilt.stat);
    setSkillSteps(
      rebuilt.skillSteps !== 0
        ? rebuilt.skillSteps
        : nextSkillMatch.autoSkill
          ? getSkillSteps(nextSkillMatch.autoSkill.level)
          : 0
    );
    setSelectedSkillId(nextSkillMatch.autoSkill?.id ?? null);
    setAssetSteps(rebuilt.assetSteps);
    setBaseSituationalSteps(rebuilt.situationalSteps);
    setDefenseNotes(rebuilt.situationalNotes);
    setLabel(rebuilt.label);
  };

  const togglePresetModifier = (modLabel: string, modSteps: number) => {
    const has = selectedPresetModLabels.includes(modLabel);
    setSelectedPresetModLabels((prev) =>
      has ? prev.filter((l) => l !== modLabel) : [...prev, modLabel]
    );
    // Note: PRESET_GM_MODIFIERS uses positive steps for hinder, negative for ease;
    // extraSituational uses positive for ease, negative for hinder.
    setExtraSituational((curr) => (has ? curr + modSteps : curr - modSteps));
  };

  const selectedTarget =
    !gmTask && isAttack && targetChosen && selectedTargetId !== 'custom'
      ? targets.find((t) => t.id === selectedTargetId) ?? null
      : null;

  const hideTarget =
    (!!gmTask && !gmTask.revealTarget) ||
    (!!selectedTarget && !selectedTarget.revealTarget);

  const showTargetSelector = !gmTask && isAttack;
  const needsTargetStep = showTargetSelector && !targetChosen;
  const difficultyLocked = isBaseDifficultyLocked({
    kind: preset?.kind ?? 'custom',
    hasGmTask: !!gmTask,
    hasSelectedTarget: !!selectedTarget,
  });
  const showDifficultySlider = !needsTargetStep && !difficultyLocked;

  const armorMods = getArmorModifiers(character, sheetMods);
  const effectiveMajorWoundPenalty = sheetMods.wounds.effectiveMajorWoundPenalty;
  const lastModerateWoundPenalty = sheetMods.wounds.lastModerateWoundPenalty;
  const ignoredWoundReduction = sheetMods.wounds.ignoredMajorWoundHindrance;
  const combinedWoundPenalty = sheetMods.wounds.effectiveTotalWoundPenalty;
  // Pass pre-reduced total penalty through majorWounds and 0 for moderate so ignored-penalty
  // abilities cleanly reduce either major or last-moderate hindrance once.
  const effectiveTotalForCalc = combinedWoundPenalty;
  const majorWounds = effectiveMajorWoundPenalty;

  // Automatic unproficient armor penalty applies to Speed tasks in general (not just Dodge if Dodge is already accounted for)
  const autoArmorSpeedPenalty =
    stat === 'speed' && activeDefenseKind !== 'dodge' && armorMods.unproficientSpeedPenalty > 0
      ? -armorMods.unproficientSpeedPenalty
      : 0;

  const guardingEase = isDefenseRoll && isGuarding && !unawareNoEaseActive ? 1 : 0;
  const targetGuardingPenalty = isAttack && selectedTarget?.guarding ? -1 : 0;
  const localLuckyShotHinder = !gmTask?.isLuckyShot && isLuckyShotLocal ? -4 : 0;

  const activeEffectsSteps = applyActiveEffects
    ? (character.activeEffects ?? []).reduce(
        (sum, eff) => sum + (eff.stepModifier ?? 0),
        0
      )
    : 0;

  const effectiveExtraSituational = unawareNoEaseActive
    ? Math.min(0, extraSituational)
    : extraSituational;
  const effectiveActiveEffectsSteps = unawareNoEaseActive
    ? Math.min(0, activeEffectsSteps)
    : activeEffectsSteps;

  const rawCombinedSituational =
    baseSituationalSteps +
    effectiveExtraSituational +
    autoArmorSpeedPenalty +
    guardingEase +
    targetGuardingPenalty +
    localLuckyShotHinder +
    effectiveActiveEffectsSteps +
    enablerEaseSteps;

  // When unaware & no ease is enforced, positive player modifiers are suppressed above while GM hindrances remain intact.
  const effectiveSkillSteps = unawareNoEaseActive
    ? Math.min(0, skillSteps)
    : skillSteps + abilityTrainedSteps;
  const effectiveAssetSteps = unawareNoEaseActive ? 0 : assetSteps + enablerAssetSteps;
  const combinedSituational = rawCombinedSituational;

  const effectiveAbilityCost = abilityCost + sameStatEnablerCost;
  const effectiveWeaponBaseDamage = weaponBaseDamage + enablerDamageBonus;
  const dmgPerEffort = isAreaAttack ? 2 : 3;
  const effectiveEaseEffort = Math.min(
    Math.max(0, 6 - effortForDamage - effortForEffect),
    effectiveEffortEaseInput + enablerFreeEffort
  );
  const appliedFreeEffort = Math.max(0, effectiveEaseEffort - effectiveEffortEaseInput);

  const statBlock = character.stats[stat];
  const effectiveStatEdge = sheetMods.stats[stat].effectiveEdge;

  const calc = calculateTaskRoll({
    baseDifficulty,
    skillSteps: effectiveSkillSteps,
    assetSteps: effectiveAssetSteps,
    assetCapOverride: effectiveAssetCap,
    effortLevels: effectiveEaseEffort,
    effortForDamageOrOther: effortForDamage + effortForEffect,
    freeEffortLevels: appliedFreeEffort,
    situationalSteps: combinedSituational,
    majorWounds: effectiveTotalForCalc,
    abilityCost: effectiveAbilityCost,
    statEdge: effectiveStatEdge,
  });

  // Clamp damage effort strictly within the remaining combined 6-Effort budget
  const clampedEffortForDamage = Math.min(effortForDamage, calc.clampedOtherEffort);
  const clampedEffortForEffect = Math.min(
    effortForEffect,
    Math.max(0, calc.clampedOtherEffort - clampedEffortForDamage)
  );
  const effortDamageBonus = clampedEffortForDamage * dmgPerEffort;

  const totalEffort = calc.totalEffortLevels;
  const paidEffort = calc.paidEffortLevels;
  const overMaxEffort = paidEffort > character.maxEffort;
  const overHardEffortCap = effectiveEffortEaseInput + effortForDamage + effortForEffect > 6;
  const retryNeedsEffort = isRetry && totalEffort < 1;
  const luckyShotNeedsXp =
    isLuckyShot && !lastRoll && !xpSpentOnTaskLuckyShot && character.advancement.xpCurrent < 1;
  const overPool = calc.poolCostAfterEdge > statBlock.currentPool;
  const overOtherPool = otherStatNetCosts.find(
    (entry) => entry.net > character.stats[entry.stat].currentPool
  );
  const rollDisabled = retryNeedsEffort || luckyShotNeedsXp || needsTargetStep;
  const isRoutineNoRoll = calc.autoSuccess && !hideTarget && !isAttack && !isAutoHit;

  const appliedModifiers: Array<{
    key: string;
    label: string;
    className: string;
    title?: string;
  }> = [];

  if (activeMinRoll) {
    appliedModifiers.push({
      key: 'min-roll',
      label: `Min Roll ${activeMinRoll.floor} (${activeMinRoll.sourceName}${
        activeMinRoll.preventsNat1Gmi ? ', no Nat 1 GMI' : ''
      })`,
      className: 'bg-sky-950/60 border-sky-700/70 text-sky-200',
    });
  }
  if (gmIntrusionMax > 1) {
    appliedModifiers.push({
      key: 'gmi-range',
      label: `GM Intrusion range: 1–${gmIntrusionMax}`,
      className: 'bg-red-950/60 border-red-700/70 text-red-200',
    });
  }
  if (skillSteps !== 0 && (!unawareNoEaseActive || skillSteps < 0)) {
    const selectedSkill = selectedSkillId
      ? matchedSkills.suggestedSkills.find((s) => s.id === selectedSkillId)
      : undefined;
    const skillLevelLabel =
      skillSteps === -1
        ? 'Inability'
        : skillSteps === 1
          ? 'Trained'
          : skillSteps === 2
            ? 'Specialized'
            : skillSteps === 3
              ? 'Expert'
              : 'Skill';
    const skillName = selectedSkill ? selectedSkill.name : skillLevelLabel;
    appliedModifiers.push({
      key: 'skill-step',
      label: `${skillName}: ${skillSteps > 0 ? `+${skillSteps}` : `−${Math.abs(skillSteps)}`}`,
      className:
        skillSteps > 0
          ? 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300'
          : 'bg-red-950/50 border-red-900/60 text-red-300',
    });
  }
  if (abilityTrainedSteps > 0 && !unawareNoEaseActive) {
    appliedModifiers.push({
      key: 'ability-trained',
      label: 'Trained Ability: +1 ease',
      className: 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300',
    });
  }
  if (assetSteps > 0 && !unawareNoEaseActive) {
    appliedModifiers.push({
      key: 'assets',
      label: `Assets: +${assetSteps}`,
      className: 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300',
    });
  }
  if (!unawareNoEaseActive && effectiveAssetSteps > effectiveAssetCap) {
    appliedModifiers.push({
      key: 'asset-cap',
      label: `Asset cap: max +${effectiveAssetCap}`,
      className: 'bg-amber-950/50 border-amber-800/60 text-amber-300',
    });
  }
  if (effectiveEffortEaseInput > 0) {
    appliedModifiers.push({
      key: 'effort-ease',
      label: `Effort (ease): +${effectiveEffortEaseInput}${
        appliedFreeEffort > 0 ? ` (+${appliedFreeEffort} free)` : ''
      }`,
      className: 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300',
    });
  } else if (appliedFreeEffort > 0) {
    appliedModifiers.push({
      key: 'free-effort',
      label: `Free Effort (ease): +${appliedFreeEffort}`,
      className: 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300',
    });
  }
  if (isAttack && clampedEffortForDamage > 0) {
    appliedModifiers.push({
      key: 'effort-damage',
      label: `Effort (damage): +${effortDamageBonus} dmg`,
      className: 'bg-orange-950/50 border-orange-800/60 text-orange-300',
    });
  }
  if (clampedEffortForEffect > 0) {
    appliedModifiers.push({
      key: 'effort-effect',
      label: `Effort (effect): ${clampedEffortForEffect} lvl${
        activeMinRoll?.effortStep
          ? ` (+${clampedEffortForEffect * activeMinRoll.effortStep} min)`
          : ''
      }`,
      className: 'bg-sky-950/60 border-sky-700/70 text-sky-200',
    });
  }
  if (majorWounds > 0) {
    appliedModifiers.push({
      key: 'major-wounds',
      label: `Major Wounds: −${majorWounds}`,
      className: 'bg-red-950/50 border-red-900/60 text-red-300',
    });
  }
  if (lastModerateWoundPenalty > 0) {
    appliedModifiers.push({
      key: 'moderate-wound',
      label: 'Last Moderate Wound: −1',
      className: 'bg-orange-950/50 border-orange-800/60 text-orange-300',
    });
  }
  if (
    ignoredWoundReduction > 0 &&
    character.wounds.major.current + lastModerateWoundPenalty > combinedWoundPenalty
  ) {
    appliedModifiers.push({
      key: 'ignored-wound',
      label: `Ignored ${
        character.wounds.major.current + lastModerateWoundPenalty - combinedWoundPenalty
      } Wound Penalty (${sheetMods.wounds.ignoredHindranceSources
        .map((s) => s.sourceName)
        .join(', ')})`,
      className: 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300',
    });
  }
  if (unawareNoEaseActive) {
    appliedModifiers.push({
      key: 'unaware-no-ease',
      label: 'Unaware: easing blocked',
      className: 'bg-amber-950/60 border-amber-800/60 text-amber-300',
    });
  }
  if (autoArmorSpeedPenalty !== 0) {
    appliedModifiers.push({
      key: 'armor-speed-penalty',
      label: `Unproficient Armor (Speed): ${autoArmorSpeedPenalty}`,
      className: 'bg-amber-950/50 border-amber-900/60 text-amber-300',
    });
  }
  if (guardingEase > 0) {
    appliedModifiers.push({
      key: 'guarding-ease',
      label: 'Guarding: +1 ease',
      className: 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300',
    });
  }
  if (targetGuardingPenalty < 0) {
    appliedModifiers.push({
      key: 'target-guarding',
      label: 'Target guarding: -1 hindered',
      className: 'bg-amber-950/60 border-amber-800/60 text-amber-300',
    });
  }
  if (localLuckyShotHinder < 0) {
    appliedModifiers.push({
      key: 'lucky-shot',
      label: 'Lucky Shot: −4 hinder (1 XP)',
      className: 'bg-violet-950/60 border-violet-700/60 text-violet-300',
    });
  }

  let selectedPresetSteps = 0;
  for (const modLabel of selectedPresetModLabels) {
    const found = PRESET_GM_MODIFIERS.find((m) => m.label === modLabel);
    if (!found) continue;
    const easeSteps = -found.steps;
    selectedPresetSteps += easeSteps;
    if (unawareNoEaseActive && easeSteps > 0) continue;
    appliedModifiers.push({
      key: `preset-${modLabel}`,
      label: `${modLabel}: ${easeSteps > 0 ? `+${easeSteps}` : `−${Math.abs(easeSteps)}`}`,
      className:
        easeSteps > 0
          ? 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300'
          : 'bg-red-950/50 border-red-900/60 text-red-300',
    });
  }
  const manualSituationalSteps = extraSituational - selectedPresetSteps;
  if (manualSituationalSteps !== 0 && (!unawareNoEaseActive || manualSituationalSteps < 0)) {
    appliedModifiers.push({
      key: 'manual-situational',
      label: `Situational / Other: ${
        manualSituationalSteps > 0
          ? `+${manualSituationalSteps}`
          : `−${Math.abs(manualSituationalSteps)}`
      }`,
      className:
        manualSituationalSteps > 0
          ? 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300'
          : 'bg-red-950/50 border-red-900/60 text-red-300',
    });
  }
  if (
    baseSituationalSteps !== 0 &&
    defenseNotes.length === 0 &&
    (!unawareNoEaseActive || baseSituationalSteps < 0)
  ) {
    appliedModifiers.push({
      key: 'base-situational',
      label: `Base Situational: ${
        baseSituationalSteps > 0
          ? `+${baseSituationalSteps}`
          : `−${Math.abs(baseSituationalSteps)}`
      }`,
      className:
        baseSituationalSteps > 0
          ? 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300'
          : 'bg-red-950/50 border-red-900/60 text-red-300',
    });
  }

  for (const mod of activeEnablers) {
    const waitingForEffort = mod.effect.requiresEffort && totalAppliedEffort < 1;
    const hasNonFreeEffortEffect =
      mod.effect.easeSteps !== 0 ||
      mod.effect.assetSteps !== 0 ||
      mod.effect.damageBonus !== 0 ||
      !!mod.resolvedMinRoll;
    if (waitingForEffort && !hasNonFreeEffortEffect) continue;
    const onlyPositiveEase =
      (mod.effect.easeSteps > 0 ||
        mod.effect.assetSteps > 0 ||
        mod.resolvedFreeEffortLevels > 0) &&
      mod.effect.easeSteps >= 0 &&
      mod.effect.damageBonus === 0 &&
      !mod.resolvedMinRoll;
    if (unawareNoEaseActive && onlyPositiveEase) continue;
    appliedModifiers.push({
      key: `pill-${mod.abilityId}`,
      label: `${mod.abilityName}: ${mod.bonusLabel}`,
      className: 'bg-violet-950/50 border-violet-700/60 text-violet-200',
    });
  }
  for (let idx = 0; idx < defenseNotes.length; idx++) {
    const note = defenseNotes[idx];
    appliedModifiers.push({
      key: `note-${idx}-${note}`,
      label: note,
      className: 'bg-zinc-800 border-zinc-700 text-zinc-300',
    });
  }
  for (let idx = 0; idx < matchingNoGmiRules.length; idx++) {
    const rule = matchingNoGmiRules[idx];
    appliedModifiers.push({
      key: `nogmi-${rule.sourceId}-${idx}`,
      label: rule.label,
      title: rule.label,
      className: 'bg-amber-950/40 border-amber-800/60 text-amber-200',
    });
  }
  if (applyActiveEffects) {
    for (const e of character.activeEffects ?? []) {
      const mod = e.stepModifier ?? 0;
      if (mod === 0) continue;
      if (unawareNoEaseActive && mod > 0) continue;
      appliedModifiers.push({
        key: `effect-${e.id}`,
        label: `${e.name}: ${mod > 0 ? `+${mod}` : `−${Math.abs(mod)}`}`,
        className: 'bg-violet-950/50 border-violet-800/60 text-violet-300',
      });
    }
  }

  const executeRoll = (isXpReroll = false) => {
    if (!isXpReroll && rollDisabled) return;

    const resolvedAt = new Date().toISOString();
    setDamageApplied(false);
    setConsequenceApplied(null);
    setChosenNaturalMode('damage');

    const woundSev =
      gmTask?.defenseDamageKind === 'wound' ? gmTask.defenseWoundSeverity : undefined;

    if (isAutoHit && gmTask && !isXpReroll) {
      let autoWoundMsg: string | null = null;
      let autoAppliedWound = false;
      const preRollWounds = character.wounds;

      if (woundSev) {
        const res = applyWound(sheetMods.wounds.effectiveTrack, woundSev);
        onUpdateCharacter({
          ...character,
          wounds: {
            ...character.wounds,
            minor: { ...character.wounds.minor, current: res.wounds.minor.current },
            moderate: { ...character.wounds.moderate, current: res.wounds.moderate.current },
            major: { ...character.wounds.major, current: res.wounds.major.current },
          },
        });
        autoAppliedWound = true;
        const cap = woundSev.charAt(0).toUpperCase() + woundSev.slice(1);
        const overflow =
          res.appliedChain.length > 0 && res.appliedChain[0] !== woundSev
            ? ` (overflowed to ${res.appliedChain[0].toUpperCase()})`
            : '';
        autoWoundMsg = res.died
          ? `Applied ${cap} wound${overflow} — DEAD (last Major slot filled).`
          : `Automatically applied ${cap} wound${overflow}.`;
        setConsequenceApplied(autoWoundMsg);
      }

      setLastRoll({
        d20: 0,
        succeeded: false,
        specialLabel: 'Auto-Hit — Target cannot defend or extreme surprise',
        bonusDamage: 0,
        baseDamagePart: 0,
        effortDamagePart: 0,
        effortForDamageUsed: 0,
        areaAttackUsed: isAreaAttack,
        minorEffect: false,
        majorEffect: false,
        gmIntrusion: false,
        refundPool: false,
        poolSpent: 0,
        poolRefunded: false,
        stat,
        targetNumber: calc.targetNumber,
        finalDifficulty: calc.finalDifficulty,
        netSteps: calc.netSteps,
        autoSuccess: false,
        impossible: false,
        isXpReroll: false,
        isAutoHit: true,
        defenseKind: activeDefenseKind,
        autoAppliedWound,
        preRollWounds,
      });

      if (onResolveTask) {
        onResolveTask(gmTask.id, {
          skillSteps: 0,
          assetSteps: 0,
          effortToEase: 0,
          effortToDamage: 0,
          effortToEffect: 0,
          freeEffortLevels: 0,
          paidEffortLevels: 0,
          poolCostNet: 0,
          poolRefunded: false,
          d20: 0,
          effectiveDifficulty: calc.finalDifficulty,
          targetNumber: calc.targetNumber,
          succeeded: false,
          specialLabel: 'Auto-Hit (no roll)',
          resolvedAt,
        });
      }

      onLogRoll({
        id: makeId('roll'),
        timestamp: resolvedAt,
        entryType: 'roll',
        taskId: gmTask.id,
        characterId: character.id,
        characterName: character.name,
        kind: 'defense',
        taskType: gmTask.taskType,
        label,
        stat,
        baseDifficulty,
        finalDifficulty: calc.finalDifficulty,
        targetNumber: calc.targetNumber,
        revealTarget: gmTask.revealTarget,
        succeeded: false,
        special: 'Auto-Hit (no roll)',
        summary: `AUTO-HIT${formatDefenseConsequence(gmTask) ? ` — ${formatDefenseConsequence(gmTask)}` : ''}${autoAppliedWound ? ' (applied)' : ''}`,
      });
      return;
    }

    // Routine Diff 0 (non-attack, non-hidden): automatic success without rolling d20
    // so a rolled 1 cannot trigger a failure or free GM intrusion per OG-CRD.
    const skipDieRoll = isRoutineNoRoll && !isXpReroll;
    const rawD20 = skipDieRoll ? 0 : rollD20();
    const floorResult = !skipDieRoll
      ? applyMinRollFloor(rawD20, activeMinRoll?.floor)
      : { effectiveD20: rawD20, floorApplied: false };
    const d20 = floorResult.effectiveD20;
    const rawOutcome = skipDieRoll
      ? {
          succeeded: true,
          specialLabel: 'Routine (Diff 0) — Auto-Success (no roll required)',
          bonusDamage: 0,
          gmIntrusion: false,
          refundPool: false,
          minorEffect: false,
          majorEffect: false,
        }
      : evaluateD20Outcome(d20, calc, isAttack, gmIntrusionMax);
    const outcome =
      !skipDieRoll && d20 === 1 && matchingNoGmiRules.length > 0
        ? {
            ...rawOutcome,
            gmIntrusion: false,
            specialLabel: `Natural 1 — Auto-Fail (GM Intrusion prevented by ${matchingNoGmiRules.map((r) => r.sourceName).join(', ')})`,
          }
        : rawOutcome;

    let updatedChar = character;
    let poolSpent = 0;
    let otherPoolsSpent: Array<{ stat: StatName; amount: number }> = [];
    let didRefund = false;
    let xpSpentLuckyShot = false;
    let otherPoolRefundSummary: string | undefined;
    let rerollComparisonNote: string | undefined;
    const preRollWounds = isXpReroll
      ? (lastRoll?.preRollWounds ?? character.wounds)
      : character.wounds;

    let finalD20 = d20;
    let finalOutcome = outcome;
    let keptPrevious = false;

    if (isXpReroll && lastRoll) {
      if (character.advancement.xpCurrent < 1) return;
      const newIsBetter = isRollBetter(
        { d20, succeeded: outcome.succeeded },
        { d20: lastRoll.d20, succeeded: lastRoll.succeeded }
      );
      if (!newIsBetter) {
        keptPrevious = true;
        finalD20 = lastRoll.d20;
        finalOutcome = {
          succeeded: lastRoll.succeeded,
          specialLabel: lastRoll.specialLabel,
          bonusDamage: lastRoll.bonusDamage,
          gmIntrusion: lastRoll.gmIntrusion,
          refundPool: lastRoll.refundPool,
          minorEffect: lastRoll.minorEffect,
          majorEffect: lastRoll.majorEffect,
        };
        rerollComparisonNote = `Rerolled ${d20} — kept better previous result (${lastRoll.d20}).`;
      } else {
        rerollComparisonNote = `Rerolled ${d20} (previous: ${lastRoll.d20}) — kept better result!`;
      }
      updatedChar = {
        ...updatedChar,
        wounds:
          !keptPrevious && lastRoll.autoAppliedWound && lastRoll.preRollWounds
            ? lastRoll.preRollWounds
            : updatedChar.wounds,
        advancement: {
          ...updatedChar.advancement,
          xpCurrent: updatedChar.advancement.xpCurrent - 1,
        },
      };
      // Keep prior spend context; only refund if the kept result is a Nat 20
      poolSpent = lastRoll.poolSpent;
      otherPoolsSpent = lastRoll.otherPoolsSpent ?? [];
    } else {
      if (isLuckyShot && !xpSpentOnTaskLuckyShot && character.advancement.xpCurrent >= 1) {
        xpSpentLuckyShot = true;
        setXpSpentOnTaskLuckyShot(true);
        updatedChar = {
          ...updatedChar,
          advancement: {
            ...updatedChar.advancement,
            xpCurrent: updatedChar.advancement.xpCurrent - 1,
          },
        };
      }
      if (
        autoSpendPool &&
        calc.poolCostAfterEdge > 0 &&
        updatedChar.stats[stat].currentPool >= calc.poolCostAfterEdge
      ) {
        poolSpent = calc.poolCostAfterEdge;
        updatedChar = {
          ...updatedChar,
          stats: {
            ...updatedChar.stats,
            [stat]: {
              ...updatedChar.stats[stat],
              currentPool: Math.max(0, updatedChar.stats[stat].currentPool - poolSpent),
            },
          },
        };
      }
      if (autoSpendPool && otherStatNetCosts.length > 0) {
        for (const entry of otherStatNetCosts) {
          if (entry.net > 0 && updatedChar.stats[entry.stat].currentPool >= entry.net) {
            otherPoolsSpent.push({ stat: entry.stat, amount: entry.net });
            updatedChar = {
              ...updatedChar,
              stats: {
                ...updatedChar.stats,
                [entry.stat]: {
                  ...updatedChar.stats[entry.stat],
                  currentPool: Math.max(0, updatedChar.stats[entry.stat].currentPool - entry.net),
                },
              },
            };
          }
        }
      }
      if (applyMinorWoundCost && minorWoundCost > 0) {
        let nextWounds = updatedChar.wounds;
        for (let i = 0; i < minorWoundCost; i++) {
          nextWounds = applyWound(
            {
              ...sheetMods.wounds.effectiveTrack,
              minor: { ...sheetMods.wounds.effectiveTrack.minor, current: nextWounds.minor.current },
              moderate: { ...sheetMods.wounds.effectiveTrack.moderate, current: nextWounds.moderate.current },
              major: { ...sheetMods.wounds.effectiveTrack.major, current: nextWounds.major.current },
            },
            'minor'
          ).wounds;
        }
        updatedChar = {
          ...updatedChar,
          wounds: {
            ...updatedChar.wounds,
            minor: { ...updatedChar.wounds.minor, current: nextWounds.minor.current },
            moderate: { ...updatedChar.wounds.moderate, current: nextWounds.moderate.current },
            major: { ...updatedChar.wounds.major, current: nextWounds.major.current },
          },
        };
      }
    }

    // Nat 20 automatically refunds ONLY pool actually spent on this task (primary + secondary stats),
    // whether rolled initially or via XP reroll. Never double-refund if already refunded.
    const alreadyRefunded = isXpReroll && !!lastRoll?.poolRefunded;
    if (
      !keptPrevious &&
      !alreadyRefunded &&
      finalOutcome.refundPool &&
      (poolSpent > 0 || otherPoolsSpent.length > 0)
    ) {
      didRefund = true;
      if (poolSpent > 0) {
        updatedChar = {
          ...updatedChar,
          stats: {
            ...updatedChar.stats,
            [stat]: {
              ...updatedChar.stats[stat],
              currentPool: Math.min(
                sheetMods.stats[stat].effectiveMaxPool,
                updatedChar.stats[stat].currentPool + poolSpent
              ),
            },
          },
        };
      }
      if (otherPoolsSpent.length > 0) {
        const refundedOtherParts: string[] = [];
        for (const entry of otherPoolsSpent) {
          updatedChar = {
            ...updatedChar,
            stats: {
              ...updatedChar.stats,
              [entry.stat]: {
                ...updatedChar.stats[entry.stat],
                currentPool: Math.min(
                  sheetMods.stats[entry.stat].effectiveMaxPool,
                  updatedChar.stats[entry.stat].currentPool + entry.amount
                ),
              },
            },
          };
          refundedOtherParts.push(`+${entry.amount} ${STAT_LABELS[entry.stat]}`);
        }
        if (refundedOtherParts.length > 0) {
          otherPoolRefundSummary = `(${refundedOtherParts.join(', ')})`;
        }
      }
    } else if (keptPrevious && lastRoll?.poolRefunded) {
      didRefund = true;
      otherPoolRefundSummary = lastRoll.otherPoolRefundSummary;
    } else if (alreadyRefunded) {
      didRefund = true;
      otherPoolRefundSummary = lastRoll?.otherPoolRefundSummary;
    }

    if (
      finalOutcome.succeeded &&
      !lastRoll?.succeeded &&
      (preset?.kind === 'treatment' || preset?.kind === 'recovery') &&
      preset.treatmentSeverity &&
      updatedChar.wounds[preset.treatmentSeverity].current > 0
    ) {
      updatedChar = {
        ...updatedChar,
        wounds: removeWound(updatedChar.wounds, preset.treatmentSeverity),
      };
    }

    let autoAppliedWound = keptPrevious ? !!lastRoll?.autoAppliedWound : false;
    if (!keptPrevious && isDefenseRoll && !finalOutcome.succeeded && woundSev) {
      if (woundSev === 'minor' && sheetMods.wounds.ignoresMinorWounds.length > 0) {
        setConsequenceApplied(
          `Minor wound ignored (${sheetMods.wounds.ignoresMinorWounds.map((s) => s.sourceName).join(', ')}).`
        );
      } else {
        const effectiveTrackForRoll = {
          ...sheetMods.wounds.effectiveTrack,
          minor: { ...sheetMods.wounds.effectiveTrack.minor, current: updatedChar.wounds.minor.current },
          moderate: {
            ...sheetMods.wounds.effectiveTrack.moderate,
            current: updatedChar.wounds.moderate.current,
          },
          major: { ...sheetMods.wounds.effectiveTrack.major, current: updatedChar.wounds.major.current },
        };
        const res = applyWound(effectiveTrackForRoll, woundSev);
        updatedChar = {
          ...updatedChar,
          wounds: {
            ...updatedChar.wounds,
            minor: { ...updatedChar.wounds.minor, current: res.wounds.minor.current },
            moderate: { ...updatedChar.wounds.moderate, current: res.wounds.moderate.current },
            major: { ...updatedChar.wounds.major, current: res.wounds.major.current },
          },
        };
        autoAppliedWound = true;
        const cap = woundSev.charAt(0).toUpperCase() + woundSev.slice(1);
        const overflow =
          res.appliedChain.length > 0 && res.appliedChain[0] !== woundSev
            ? ` (overflowed to ${res.appliedChain[0].toUpperCase()})`
            : '';
        setConsequenceApplied(
          res.died
            ? `Applied ${cap} wound${overflow} — DEAD (last Major slot filled).`
            : `Automatically applied ${cap} wound${overflow}.`
        );
      }
    }

    if (updatedChar !== character) {
      onUpdateCharacter(updatedChar);
    }

    const effortDamagePart = effortDamageBonus;
    const totalDamage =
      isAttack && finalOutcome.succeeded
        ? effectiveWeaponBaseDamage + effortDamagePart + finalOutcome.bonusDamage
        : undefined;

    // OG-CRD: d20 + 3 * net easing steps (including negative hindrance steps)
    const initiativeTotal = isInitiative
      ? computeInitiativeTotal(finalD20, calc.netSteps)
      : undefined;
    const floorAppliedFinal = keptPrevious
      ? !!lastRoll?.minRollFloor
      : floorResult.floorApplied;
    const floorRawD20 = keptPrevious ? lastRoll?.rawD20 : rawD20;
    const floorSourceFinal = keptPrevious
      ? lastRoll?.minRollSource
      : activeMinRoll?.sourceName;
    const floorValueFinal = keptPrevious
      ? lastRoll?.minRollFloor
      : activeMinRoll?.floor;
    const floorNote =
      floorAppliedFinal && floorRawD20 !== undefined
        ? `${floorRawD20} → ${finalD20} (${floorSourceFinal})`
        : null;

    setLastRoll({
      d20: finalD20,
      ...(floorAppliedFinal
        ? {
            rawD20: floorRawD20,
            minRollFloor: floorValueFinal,
            minRollSource: floorSourceFinal,
          }
        : {}),
      succeeded: finalOutcome.succeeded,
      specialLabel: finalOutcome.specialLabel,
      bonusDamage: finalOutcome.bonusDamage,
      baseDamagePart: effectiveWeaponBaseDamage,
      effortDamagePart,
      effortForDamageUsed: clampedEffortForDamage,
      effortForEffectUsed: clampedEffortForEffect,
      areaAttackUsed: isAreaAttack,
      totalDamage,
      minorEffect: finalOutcome.minorEffect,
      majorEffect: finalOutcome.majorEffect,
      initiativeTotal,
      gmIntrusion: finalOutcome.gmIntrusion,
      refundPool: finalOutcome.refundPool,
      poolSpent,
      otherPoolsSpent,
      otherPoolRefundSummary,
      poolRefunded: didRefund,
      stat,
      targetNumber: calc.targetNumber,
      finalDifficulty: calc.finalDifficulty,
      netSteps: calc.netSteps,
      autoSuccess: skipDieRoll ? true : calc.autoSuccess,
      impossible: calc.impossible,
      isXpReroll,
      rerollComparisonNote,
      defenseKind: activeDefenseKind,
      autoAppliedWound,
      preRollWounds,
    });

    if (gmTask && onResolveTask) {
      const submission: GmTaskSubmission = {
        skillSteps: effectiveSkillSteps,
        assetSteps: Math.min(effectiveAssetCap, effectiveAssetSteps),
        effortToEase: effectiveEaseEffort,
        effortToDamage: clampedEffortForDamage,
        effortToEffect: clampedEffortForEffect,
        freeEffortLevels: appliedFreeEffort,
        paidEffortLevels: paidEffort,
        poolCostNet: poolSpent,
        poolRefunded: didRefund,
        d20: finalD20,
        ...(floorAppliedFinal
          ? {
              rawD20: floorRawD20,
              minRollFloor: floorValueFinal,
              minRollSource: floorSourceFinal,
            }
          : {}),
        initiativeTotal,
        effectiveDifficulty: calc.finalDifficulty,
        targetNumber: calc.targetNumber,
        succeeded: finalOutcome.succeeded,
        specialLabel: finalOutcome.specialLabel,
        totalDamage,
        xpReroll: isXpReroll,
        xpSpentLuckyShot,
        resolvedAt,
      };
      setLastSubmission(submission);
      onResolveTask(gmTask.id, submission);
    } else {
      setLastSubmission(null);
    }

    const d20SummaryText = floorNote ? `d20: ${floorNote}` : `d20: ${finalD20}`;
    const outcomeText = skipDieRoll || (calc.autoSuccess && !isAttack)
      ? 'Auto-Success (Diff 0)'
      : calc.impossible && finalD20 !== 1
        ? `Impossible${hideTarget ? '' : ` (Diff ${calc.finalDifficulty}, TN ${calc.targetNumber})`}`
        : finalOutcome.succeeded
          ? `SUCCESS (${d20SummaryText}${hideTarget ? '' : ` vs TN ${calc.targetNumber}`})`
          : `FAIL (${d20SummaryText}${hideTarget ? '' : ` vs TN ${calc.targetNumber}`})`;

    const logEntry: DiceRollLogEntry = {
      id: makeId('roll'),
      timestamp: resolvedAt,
      entryType: 'roll',
      taskId: gmTask?.id,
      characterId: character.id,
      characterName: character.name,
      kind: isAttack ? 'attack' : preset?.kind ?? 'task',
      taskType: gmTask?.taskType ?? (isInitiative ? 'initiative' : undefined),
      label: isXpReroll ? `${label} (XP Reroll)` : label,
      stat,
      d20: skipDieRoll ? undefined : finalD20,
      ...(floorAppliedFinal
        ? {
            rawD20: floorRawD20,
            minRollFloor: floorValueFinal,
            minRollSource: floorSourceFinal,
          }
        : {}),
      baseDifficulty,
      finalDifficulty: calc.finalDifficulty,
      targetNumber: calc.targetNumber,
      revealTarget: gmTask
        ? gmTask.revealTarget
        : selectedTarget
          ? !!selectedTarget.revealTarget
          : true,
      netSteps: calc.netSteps,
      succeeded: finalOutcome.succeeded,
      special: rerollComparisonNote ?? finalOutcome.specialLabel,
      bonusDamage: finalOutcome.bonusDamage > 0 ? finalOutcome.bonusDamage : undefined,
      totalDamage,
      initiativeTotal,
      isAreaAttack,
      poolSpent: isXpReroll ? 0 : poolSpent,
      poolRefunded: didRefund,
      xpReroll: isXpReroll,
      targetId: selectedTarget?.id,
      targetName: selectedTarget?.name,
      summary: selectedTarget
        ? `${outcomeText} vs ${selectedTarget.name}`
        : autoAppliedWound && woundSev
          ? `${outcomeText} · Applied ${woundSev} wound`
          : outcomeText,
    };
    setLastLogEntry(logEntry);
    onLogRoll(logEntry);
  };

  const handleChangeNaturalMode = (mode: 'damage' | 'effect') => {
    setChosenNaturalMode(mode);
    if (!lastRoll || !isAttack || !lastRoll.succeeded) return;
    if (!lastRoll.minorEffect && !lastRoll.majorEffect) return;

    const bonusDmg = mode === 'effect' ? 0 : lastRoll.bonusDamage;
    const adjustedDamage = lastRoll.baseDamagePart + lastRoll.effortDamagePart + bonusDmg;
    const effectTag = lastRoll.majorEffect ? 'Major Effect' : 'Minor Effect';
    const specialNote =
      mode === 'effect'
        ? `${lastRoll.d20 === 20 ? 'Natural 20' : 'Natural 19'} — Chose ${effectTag}${lastRoll.poolRefunded ? ' & Pool Refund' : ''}`
        : lastRoll.specialLabel;

    setLastRoll((prev) => (prev ? { ...prev, totalDamage: adjustedDamage } : prev));

    if (lastLogEntry) {
      const updatedEntry: DiceRollLogEntry = {
        ...lastLogEntry,
        bonusDamage: bonusDmg > 0 ? bonusDmg : undefined,
        totalDamage: adjustedDamage,
        special: specialNote,
      };
      setLastLogEntry(updatedEntry);
      onLogRoll(updatedEntry);
    }

    if (gmTask && onResolveTask && lastSubmission) {
      const updatedSubmission: GmTaskSubmission = {
        ...lastSubmission,
        totalDamage: adjustedDamage,
        specialLabel: specialNote,
      };
      setLastSubmission(updatedSubmission);
      onResolveTask(gmTask.id, updatedSubmission);
    }
  };

  const handleUseCypherInRoller = (cypherId: string) => {
    const c = character.cyphers.find((x) => x.id === cypherId);
    if (!c) return;
    onUpdateCharacter({
      ...character,
      cyphers: character.cyphers.filter((x) => x.id !== cypherId),
    });
    onLogRoll({
      id: makeId('cyp_log'),
      timestamp: new Date().toISOString(),
      entryType: 'cypher_used',
      characterId: character.id,
      characterName: character.name,
      kind: 'custom',
      label: `Used Cypher: ${c.name}`,
      summary: `[Lvl ${c.level} ${c.kind}] ${c.effect || 'No effect text.'}${label ? ` (before ${label})` : ''}`,
    });
  };

  if (!preset) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3 bg-zinc-800/80 border-b border-zinc-700">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded border ${
                  isInitiative
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40 font-bold'
                    : 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                }`}
              >
                {isAttack ? 'Attack Roll' : isInitiative ? 'Initiative Roll' : preset.kind}
              </span>
              <span className="text-xs text-zinc-400">{character.name}</span>
            </div>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-1 bg-transparent text-base font-bold text-zinc-100 focus:outline-none border-b border-transparent focus:border-violet-500 w-full"
            />
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white text-xl leading-none px-1 shrink-0"
            aria-label="Close dice roller"
          >
            &times;
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* GM Task Context Banner */}
          {gmTask && (
            <div
              className={`p-3 rounded-lg border space-y-2 text-xs ${
                isInitiative
                  ? 'bg-sky-950/30 border-sky-600/50'
                  : 'bg-amber-950/30 border-amber-600/50'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded border font-bold ${
                    isInitiative
                      ? 'bg-sky-500/20 text-sky-200 border-sky-500/40'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  }`}
                >
                  GM Task · {GM_TASK_TYPE_META[gmTask.taskType].short}
                </span>
                {gmTask.sourceNpcName && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950/70 text-rose-200 border border-rose-700/70 font-semibold">
                    {isInitiative ? 'vs.' : 'from'} {gmTask.sourceNpcName}
                  </span>
                )}
                {isAreaAttack && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-950/60 text-orange-300 border border-orange-700/60">
                    Area Attack ({isDefenseRoll ? 'Dodge −1' : '+2 dmg/Effort'})
                  </span>
                )}
                {isAutoHit && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-950/80 text-red-200 border border-red-600 font-bold uppercase">
                    Auto-Hit (No Roll)
                  </span>
                )}
                {gmTask.defenseUnawareNoEase && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-200 border border-amber-700/60">
                    {unawareNoEaseActive ? 'Unaware (easing blocked)' : 'Unaware (GM allowed ease)'}
                  </span>
                )}
                {formatDefenseConsequence(gmTask) && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 text-rose-300 border border-rose-800/60">
                    On fail: {formatDefenseConsequence(gmTask)}
                  </span>
                )}
                {isRetry && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-950/60 text-red-300 border border-red-700/60">
                    Retry (1+ Effort req.)
                  </span>
                )}
                {isLuckyShot && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-950/60 text-violet-300 border border-violet-700/60">
                    Lucky Shot (1 XP, +4 hinder)
                  </span>
                )}
                {isInitiative && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/60 text-sky-300 border border-sky-700/60">
                    Initiative (d20 + 3×steps{activeMinRoll ? ` · Min ${activeMinRoll.floor}` : ''})
                  </span>
                )}
              </div>
              <p className="text-zinc-200">{gmTask.description}</p>
              {gmTask.defenseUnawareNoEase && !isAutoHit && (
                <label className="flex items-center gap-1.5 text-[11px] text-amber-200/90 cursor-pointer pt-1 border-t border-amber-800/30">
                  <input
                    type="checkbox"
                    checked={allowUnawareEase}
                    onChange={(e) => setAllowUnawareEase(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>GM override: allow easing despite being unaware</span>
                </label>
              )}
              {gmTask.isConventionalAttack && !isAutoHit && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-amber-800/30">
                  <span className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold">
                    Defend with:
                  </span>
                  <button
                    type="button"
                    onClick={() => switchConventionalDefense('block')}
                    className={`px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${
                      activeDefenseKind === 'block'
                        ? 'bg-orange-600/30 border-orange-400 text-orange-100'
                        : 'bg-zinc-950/60 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Block (Might)
                  </button>
                  <button
                    type="button"
                    onClick={() => switchConventionalDefense('dodge')}
                    className={`px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${
                      activeDefenseKind === 'dodge'
                        ? 'bg-emerald-600/30 border-emerald-400 text-emerald-100'
                        : 'bg-zinc-950/60 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Dodge (Speed)
                  </button>
                </div>
              )}
            </div>
          )}

          {isDefenseRoll && !isAutoHit && (
            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-950/60 border border-zinc-800 text-xs cursor-pointer">
              <span className="flex items-center gap-2 text-zinc-200">
                <input
                  type="checkbox"
                  checked={isGuarding}
                  onChange={(e) => setIsGuarding(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>
                  <strong>Guarding</strong>{' '}
                  <span className="text-zinc-400">(+1 ease on all defense tasks; cannot attack)</span>
                </span>
              </span>
              {isGuarding && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/60 text-emerald-300 font-bold">
                  +1 Ease
                </span>
              )}
            </label>
          )}

          {/* Stat & Attack Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1.5">
                {preset.kind === 'treatment' ? 'Stat (Locked to Intellect)' : 'Stat'}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['might', 'speed', 'intellect'] as StatName[]).map((s) => {
                  const meta = STAT_META[s];
                  const active = stat === s;
                  const statLocked = preset.kind === 'treatment' && !active;
                  return (
                    <button
                      key={s}
                      onClick={() => {
                        if (preset.kind === 'treatment') return;
                        setStat(s);
                      }}
                      disabled={statLocked}
                      className={`px-2 py-1.5 rounded-lg border text-xs font-bold transition-all ${
                        active
                          ? `${meta.bg} ${meta.ring} ${meta.color}`
                          : statLocked
                            ? 'bg-zinc-950/40 border-zinc-800/60 text-zinc-600 opacity-50 cursor-not-allowed'
                            : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <div>{meta.label}</div>
                      <div className="text-[10px] font-normal text-zinc-400">
                        {character.stats[s].currentPool}/{sheetMods.stats[s].effectiveMaxPool} · E{sheetMods.stats[s].effectiveEdge}
                      </div>
                    </button>
                  );
                })}
              </div>
              {isMeleeWeapon && (
                <p className="text-[10px] text-zinc-500 mt-1">
                  OG-CRD: Melee attacks may use Might or Speed.
                </p>
              )}
            </div>

            <div>
              {needsTargetStep ? (
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1.5">
                    Select Target
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {targets.map((t) => {
                      const defeated = isNpcDefeated(t);
                      const parts: string[] = [];
                      if (t.kind === 'object') parts.push('Obj');
                      if (t.revealTarget) parts.push(`Lvl ${t.level}`);
                      if (defeated) parts.push(t.kind === 'object' ? 'Cleared' : 'Defeated');
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTargetId(t.id);
                            setBaseDifficulty(t.level);
                            setDamageApplied(false);
                            setTargetChosen(true);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            defeated
                              ? 'bg-zinc-950/60 border-zinc-800 text-zinc-500 line-through hover:border-zinc-700'
                              : t.kind === 'object'
                                ? 'bg-amber-950/30 border-amber-800/60 text-amber-200 hover:border-amber-500'
                                : 'bg-rose-950/30 border-rose-800/60 text-rose-200 hover:border-rose-500'
                          }`}
                        >
                          {t.name}
                          {parts.length > 0 && (
                            <span className="ml-1 text-[10px] opacity-75">
                              ({parts.join(' · ')})
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTargetId('custom');
                        setDamageApplied(false);
                        setTargetChosen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-950/80 text-zinc-200 hover:border-violet-500 hover:text-violet-200 text-xs font-medium transition-colors"
                    >
                      Custom
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <p className="text-[10px] uppercase tracking-widest text-zinc-500">
                      {hideTarget
                        ? selectedTarget
                          ? `Target: ${selectedTarget.name} (Hidden)`
                          : 'Difficulty (Target Hidden by GM)'
                        : gmTask
                          ? 'Difficulty (Set by GM)'
                          : selectedTarget
                            ? `Target: ${selectedTarget.name}`
                            : showDifficultySlider
                              ? 'Difficulty (Custom)'
                              : 'Difficulty (Fixed)'}
                    </p>
                    {showTargetSelector && (
                      <button
                        type="button"
                        onClick={() => setTargetChosen(false)}
                        className="text-[10px] text-violet-400 hover:text-violet-300 underline underline-offset-2"
                      >
                        Change target
                      </button>
                    )}
                  </div>
                  {hideTarget ? (
                    <div className="px-3 py-2 rounded-lg bg-zinc-950 border border-amber-700/40 text-xs text-amber-200">
                      {buildDiegeticDifficultyCue(baseDifficulty)}
                    </div>
                  ) : showDifficultySlider ? (
                    <div className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700/80 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-violet-300">
                          {baseDifficulty === 0 ? 'Routine' : `Target Number ${baseDifficulty * 3}`}
                        </span>
                        <span className="text-[10px] text-zinc-500 font-normal">
                          (Diff {baseDifficulty})
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        value={baseDifficulty}
                        onChange={(e) => setBaseDifficulty(parseInt(e.target.value, 10))}
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700/80">
                      <span className="text-sm font-bold text-violet-300">
                        {baseDifficulty === 0 ? 'Routine' : `Target Number ${baseDifficulty * 3}`}
                      </span>
                      <span className="text-[10px] text-zinc-500 font-normal">
                        (Diff {baseDifficulty})
                      </span>
                    </div>
                  )}
                </>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <label
                  className={`flex items-center gap-1.5 ${
                    gmTaskIsInitiative
                      ? 'cursor-not-allowed text-zinc-500'
                      : 'cursor-pointer text-zinc-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isAttack}
                    disabled={gmTaskIsInitiative}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsAttack(next);
                      if (next) {
                        setIsInitiative(false);
                        if (!gmTask) setTargetChosen(false);
                      } else {
                        setEffortForDamage(0);
                      }
                    }}
                    className="accent-violet-500"
                  />
                  Attack roll
                </label>
                {isAttack && !gmTask?.isLuckyShot && (
                  <label
                    className="flex items-center gap-1.5 cursor-pointer text-violet-300"
                    title="Spend 1 XP to attack an unseen/hidden foe hindered 4 steps"
                  >
                    <input
                      type="checkbox"
                      checked={isLuckyShotLocal}
                      onChange={(e) => setIsLuckyShotLocal(e.target.checked)}
                      className="accent-violet-500"
                    />
                    Lucky Shot (1 XP, −4)
                  </label>
                )}
                {!isDefenseRoll && (
                  <label
                    className={`flex items-center gap-1.5 ${
                      gmTaskIsInitiative
                        ? 'cursor-not-allowed text-sky-300 font-semibold'
                        : isInitiative
                          ? 'cursor-pointer text-sky-300 font-semibold'
                          : 'cursor-pointer text-zinc-300'
                    }`}
                    title="Links Initiative skills, abilities, species/descriptor traits, artifacts, gear, and cyphers to this roll"
                  >
                    <input
                      type="checkbox"
                      checked={isInitiative}
                      disabled={gmTaskIsInitiative}
                      onChange={(e) => handleToggleInitiative(e.target.checked)}
                      className="accent-sky-500"
                    />
                    Initiative roll
                  </label>
                )}
                {isAttack && (
                  <label className="flex items-center gap-1 text-zinc-400">
                    Damage:
                    <input
                      type="number"
                      min={0}
                      value={weaponBaseDamage}
                      onChange={(e) => setWeaponBaseDamage(Math.max(0, parseInt(e.target.value || '0', 10)))}
                      className="w-12 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-zinc-100"
                    />
                    {enablerDamageBonus > 0 && (
                      <span className="text-[10px] font-bold text-orange-300">
                        +{enablerDamageBonus} enabler
                      </span>
                    )}
                    {effortDamageBonus > 0 && (
                      <span className="text-[10px] font-bold text-amber-300">
                        +{effortDamageBonus} effort
                      </span>
                    )}
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Matching Character Skills */}
          {matchedSkills.suggestedSkills.length > 0 && (
            <div className="p-2.5 rounded-lg bg-zinc-950/50 border border-zinc-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="uppercase tracking-widest text-[10px] text-zinc-400 font-bold">
                  Relevant Skills
                </span>
                <span className="text-[10px] text-zinc-500">
                  Click to apply skill step
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {matchedSkills.suggestedSkills.map((sk) => {
                  const steps = getSkillSteps(sk.level);
                  const active = selectedSkillId === sk.id;
                  const isAuto = matchedSkills.autoMatchedSkills.some((m) => m.id === sk.id);
                  const isInability = sk.level === 'inability';
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      onClick={() => {
                        if (active) {
                          setSelectedSkillId(null);
                          setSkillSteps(0);
                        } else {
                          setSelectedSkillId(sk.id);
                          setSkillSteps(steps);
                        }
                      }}
                      className={`px-2 py-1 rounded border text-[11px] font-semibold transition-colors ${
                        active
                          ? isInability
                            ? 'bg-red-950/70 border-red-500 text-red-200'
                            : 'bg-violet-600/30 border-violet-400 text-violet-100'
                          : isInability
                            ? 'bg-red-950/30 border-red-900/60 text-red-300 hover:border-red-600'
                            : 'bg-zinc-900/70 border-zinc-700 text-zinc-300 hover:border-violet-500/70'
                      }`}
                    >
                      {sk.name}{' '}
                      <span className="opacity-80">
                        ({steps > 0 ? `+${steps}` : steps})
                      </span>
                      {isAuto && (
                        <span className="ml-1 text-[9px] uppercase text-emerald-300">
                          Auto
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Modifiers Grid */}
          <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Skill Step
              </label>
              <select
                value={skillSteps}
                onChange={(e) => {
                  setSelectedSkillId(null);
                  setSkillSteps(parseInt(e.target.value, 10));
                }}
                className="w-full bg-zinc-900 border border-zinc-700 rounded px-1.5 py-1 text-xs text-zinc-100"
              >
                <option value={-1}>Inability (-1)</option>
                <option value={0}>Untrained (0)</option>
                <option value={1}>Trained (+1)</option>
                <option value={2}>Specialized (+2)</option>
                <option value={3}>Expert (+3)</option>
              </select>
            </div>

            <div className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Assets (0–{effectiveAssetCap}
                {enablerAssetSteps > 0 ? `, +${enablerAssetSteps} enab.` : ''})
              </label>
              <div className="flex gap-1">
                {[0, 1, 2].map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAssetSteps(a)}
                    className={`flex-1 py-1 rounded text-xs font-bold border ${
                      assetSteps === a
                        ? 'bg-violet-600 border-violet-500 text-white'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                    }`}
                  >
                    +{a}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Effort{appliedFreeEffort > 0 ? ` (+${appliedFreeEffort} free)` : ''}
                {unawareNoEaseActive ? ' (Locked)' : ''}
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={unawareNoEaseActive}
                  onClick={() => setEffortLevels((prev) => Math.max(0, prev - 1))}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800 disabled:opacity-40"
                >
                  −
                </button>
                <span className="flex-1 text-center text-sm font-bold text-zinc-100">
                  {effectiveEffortEaseInput}
                  {appliedFreeEffort > 0 && (
                    <span className="text-[11px] font-semibold text-emerald-400">
                      +{appliedFreeEffort}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  disabled={
                    unawareNoEaseActive ||
                    effortLevels + effortForDamage + effortForEffect >= 6
                  }
                  onClick={() =>
                    setEffortLevels((prev) =>
                      Math.min(
                        Math.max(0, 6 - effortForDamage - effortForEffect),
                        Math.max(1, character.maxEffort),
                        prev + 1
                      )
                    )
                  }
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800 disabled:opacity-40"
                >
                  +
                </button>
              </div>
            </div>

            <div className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Situational / Other
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setExtraSituational((prev) => prev - 1)}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="flex-1 text-center text-sm font-bold text-zinc-100">
                  {extraSituational > 0 ? `+${extraSituational}` : extraSituational}
                </span>
                <button
                  type="button"
                  onClick={() => setExtraSituational((prev) => prev + 1)}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  +
                </button>
              </div>
            </div>
          </div>
          <div className={`grid grid-cols-2 ${isAttack ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2.5`}>
            {/* Extra Cost & Effort Allocation */}
            <div className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Extra Cost{sameStatEnablerCost > 0 ? ` (+${sameStatEnablerCost} enab.)` : ''}
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAbilityCost((prev) => Math.max(0, prev - 1))}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="flex-1 text-center text-sm font-bold text-zinc-100">
                  {abilityCost}
                </span>
                <button
                  type="button"
                  onClick={() => setAbilityCost((prev) => prev + 1)}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  +
                </button>
              </div>
            </div>
            {isAttack && (
              <div className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-[10px] uppercase tracking-wider text-zinc-500 block whitespace-nowrap">
                    Dmg ({isAreaAttack ? '+2' : '+3'}/lvl)
                  </label>
                  {!gmTask && (
                    <label
                      className="flex items-center gap-1 cursor-pointer text-[10px] text-zinc-400 whitespace-nowrap shrink-0"
                      title="Area attacks add +2 damage per Effort instead of +3"
                    >
                      <input
                        type="checkbox"
                        checked={isAreaAttack}
                        onChange={(e) => setIsAreaAttack(e.target.checked)}
                        className="accent-orange-500"
                      />
                      Area
                    </label>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEffortForDamage((prev) => Math.max(0, prev - 1))}
                    className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                  >
                    −
                  </button>
                  <span className="flex-1 text-center text-sm font-bold text-zinc-100">
                    {clampedEffortForDamage}
                  </span>
                  <button
                    type="button"
                    disabled={
                      effectiveEffortEaseInput + effortForDamage + effortForEffect >= 6
                    }
                    onClick={() =>
                      setEffortForDamage((prev) =>
                        Math.min(
                          Math.max(0, 6 - effectiveEffortEaseInput - effortForEffect),
                          prev + 1
                        )
                      )
                    }
                    className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800 disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
            )}
            <div
              className={`p-2 rounded-lg bg-zinc-950/60 border border-zinc-800 ${
                isAttack ? 'col-span-2 sm:col-span-1' : ''
              }`}
            >
              <label
                className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1"
                title="OG-CRD: Allocate Effort levels to non-ease, non-damage ability effects (e.g. extra targets, higher foe level, longer duration, or raising minimum roll floor)"
              >
                Effect Effort{activeMinRoll?.effortStep ? ` (+${activeMinRoll.effortStep} min)` : ''}
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEffortForEffect((prev) => Math.max(0, prev - 1))}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="flex-1 text-center text-sm font-bold text-zinc-100">
                  {clampedEffortForEffect}
                </span>
                <button
                  type="button"
                  disabled={
                    effectiveEffortEaseInput + effortForDamage + effortForEffect >= 6
                  }
                  onClick={() =>
                    setEffortForEffect((prev) =>
                      Math.min(
                        Math.max(0, 6 - effectiveEffortEaseInput - effortForDamage),
                        prev + 1
                      )
                    )
                  }
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800 disabled:opacity-40"
                >
                  +
                </button>
              </div>
            </div>
          </div>
          {(abilityCostPoolChoices.length > 1 || minorWoundCost > 0) && (
            <div className="p-2 rounded-lg bg-zinc-950/40 border border-zinc-800 text-[11px] flex flex-wrap items-center gap-2">
              {abilityCostPoolChoices.length > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400">
                    Pay from:
                  </span>
                  {abilityCostPoolChoices.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStat(st)}
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold transition-colors ${
                        stat === st
                          ? 'bg-violet-600/30 border-violet-400 text-violet-100'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {STAT_LABELS[st]} ({character.stats[st].currentPool})
                    </button>
                  ))}
                </div>
              )}
              {minorWoundCost > 0 && (
                <label className="flex items-center gap-1.5 text-[10px] text-rose-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyMinorWoundCost}
                    onChange={(e) => setApplyMinorWoundCost(e.target.checked)}
                    className="accent-rose-500"
                  />
                  <span>
                    Apply ritual cost: +{minorWoundCost} minor wound{minorWoundCost > 1 ? 's' : ''}
                  </span>
                </label>
              )}
            </div>
          )}
          </div>

          {/* Collapsible OG-CRD Quick Presets & Carried Cyphers */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowPresetMods((v) => !v)}
              className={`px-2 py-1 rounded border text-[10px] font-bold transition-colors ${
                showPresetMods || selectedPresetModLabels.length > 0
                  ? 'bg-amber-950/40 border-amber-700/70 text-amber-200'
                  : 'bg-zinc-950/50 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {showPresetMods ? '▾' : '▸'} Situational Presets
              {selectedPresetModLabels.length > 0 ? ` (${selectedPresetModLabels.length})` : ''}
            </button>
            {character.cyphers.length > 0 && (
              <button
                type="button"
                onClick={() => setShowCyphersDrawer((v) => !v)}
                className={`px-2 py-1 rounded border text-[10px] font-bold transition-colors ${
                  showCyphersDrawer
                    ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-200'
                    : 'bg-zinc-950/50 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {showCyphersDrawer ? '▾' : '▸'} Carried Cyphers ({character.cyphers.length})
              </button>
            )}
          </div>

          {showPresetMods && (
            <div className="p-2.5 rounded-lg bg-zinc-950/50 border border-zinc-800 flex flex-wrap gap-1.5">
              {PRESET_GM_MODIFIERS.map((mod) => {
                const active = selectedPresetModLabels.includes(mod.label);
                const isEase = mod.steps < 0;
                return (
                  <button
                    key={mod.label}
                    type="button"
                    onClick={() => togglePresetModifier(mod.label, mod.steps)}
                    className={`px-2 py-1 rounded border text-[10px] font-semibold transition-colors ${
                      active
                        ? isEase
                          ? 'bg-emerald-700/40 border-emerald-500 text-emerald-100'
                          : 'bg-red-800/40 border-red-500 text-red-100'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    {mod.label} ({mod.steps > 0 ? `−${mod.steps} hinder` : `+${Math.abs(mod.steps)} ease`})
                  </button>
                );
              })}
            </div>
          )}

          {showCyphersDrawer && character.cyphers.length > 0 && (
            <div className="p-2.5 rounded-lg bg-zinc-950/50 border border-emerald-800/40 space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
                Carried Cyphers (Standard / Subtle are instant — no action)
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {[...character.cyphers]
                  .sort((a, b) => (a.kind === 'subtle' ? -1 : 1) - (b.kind === 'subtle' ? -1 : 1))
                  .map((c) => (
                    <div
                      key={c.id}
                      className="flex items-start justify-between gap-2 p-1.5 rounded bg-zinc-900/70 border border-zinc-800 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-zinc-100">{c.name}</span>
                          <span className="text-[9px] px-1 py-0.5 rounded bg-zinc-800 text-zinc-400 capitalize">
                            {c.kind} · Lvl {c.level}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 line-clamp-2">{c.effect}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUseCypherInRoller(c.id)}
                        className="px-2 py-0.5 rounded bg-emerald-700/80 hover:bg-emerald-600 text-white text-[10px] font-bold shrink-0"
                      >
                        Use
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Enabler Modifiers */}
          {applicableEnablers.length > 0 && (
            <div className="p-2.5 rounded-lg bg-zinc-950/50 border border-violet-800/40 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="uppercase tracking-widest text-[10px] text-violet-300 font-bold">
                  Enabler Modifiers ({activeEnablers.length}/{applicableEnablers.length} active)
                </span>
                {effectiveAssetSteps > effectiveAssetCap && (
                  <span className="text-[10px] text-amber-300">
                    Assets capped at +{effectiveAssetCap}
                  </span>
                )}
              </div>
              <div className="space-y-1">
                {applicableEnablers.map((mod) => {
                  const checked = isEnablerEnabled(mod);
                  const waitingForEffort =
                    checked && mod.effect.requiresEffort && totalAppliedEffort < 1;
                  return (
                    <label
                      key={mod.abilityId}
                      title={mod.description}
                      className={`flex items-start justify-between gap-2 px-2 py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-violet-950/35 border-violet-600/60 text-zinc-100'
                          : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <span className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setEnablerOverrides((prev) => ({
                              ...prev,
                              [mod.abilityId]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 accent-violet-500 shrink-0"
                        />
                        <span className="min-w-0">
                          <span className="font-bold text-zinc-100">{mod.abilityName}</span>
                          {mod.sourceKind && mod.sourceKind !== 'ability' && (
                            <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-sky-950/70 border border-sky-700/60 text-sky-200 uppercase font-bold">
                              {mod.sourceKind}
                            </span>
                          )}
                          {mod.defaultEnabled && (
                            <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-emerald-950/70 border border-emerald-700/60 text-emerald-300 uppercase font-bold">
                              Auto
                            </span>
                          )}
                          {mod.conditionLabel && (
                            <span className="ml-1.5 text-[10px] text-zinc-400">
                              ({mod.conditionLabel})
                            </span>
                          )}
                          {waitingForEffort && (
                            <span className="ml-1.5 text-[10px] text-amber-300">
                              · Add 1+ Effort to activate
                            </span>
                          )}
                          {mod.damageAlreadyInWeaponBase && (
                            <span className="ml-1.5 text-[10px] text-zinc-500">
                              · Included in weapon dmg
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 border border-violet-700/50 text-violet-200 font-semibold shrink-0">
                        {mod.bonusLabel}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Applied Modifiers */}
          <div className="p-2.5 rounded-lg bg-zinc-950/40 border border-zinc-800 text-[11px] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="uppercase tracking-wider text-[10px] text-zinc-500">
                Applied Modifiers
              </span>
              {(character.activeEffects?.length ?? 0) > 0 && (
                <label className="flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={applyActiveEffects}
                    onChange={(e) => setApplyActiveEffects(e.target.checked)}
                    className="accent-violet-500"
                  />
                  Apply Active Effects
                </label>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {appliedModifiers.length > 0 ? (
                appliedModifiers.map((pill) => (
                  <span
                    key={pill.key}
                    title={pill.title}
                    className={`px-1.5 py-0.5 rounded border ${pill.className}`}
                  >
                    {pill.label}
                  </span>
                ))
              ) : (
                <span className="text-zinc-600 italic">None</span>
              )}
            </div>
          </div>

          {/* Live Calculation Summary */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">Net Steps</div>
              <div
                className={`text-xl font-bold ${
                  calc.netSteps > 0
                    ? 'text-emerald-400'
                    : calc.netSteps < 0
                      ? 'text-red-400'
                      : 'text-zinc-300'
                }`}
              >
                {calc.netSteps > 0 ? `+${calc.netSteps}` : calc.netSteps}
              </div>
              {isInitiative && (
                <div className="text-[10px] text-sky-300 font-medium mt-0.5">
                  Init: {activeMinRoll ? `max(d20, ${activeMinRoll.floor})` : 'd20'}
                  {calc.netSteps > 0
                    ? ` + ${calc.netSteps * 3}`
                    : calc.netSteps < 0
                      ? ` − ${Math.abs(calc.netSteps) * 3}`
                      : ''}
                </div>
              )}
            </div>
            <div
              className={`p-2.5 rounded-lg bg-zinc-950 border ${
                isInitiative ? 'border-sky-500/40' : 'border-violet-500/40'
              }`}
            >
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Final Target Number
              </div>
              {needsTargetStep ? (
                <div className="text-sm font-bold text-zinc-500 py-1">
                  Select target
                </div>
              ) : hideTarget ? (
                <div className="text-sm font-bold text-amber-300 py-1">
                  Hidden by GM
                </div>
              ) : (
                <div className="text-xl font-bold text-violet-300">
                  {calc.autoSuccess ? (
                    'Auto'
                  ) : calc.impossible ? (
                    <>
                      {calc.targetNumber}{' '}
                      <span className="text-sm text-zinc-400">(Imp.)</span>
                    </>
                  ) : (
                    calc.targetNumber
                  )}
                </div>
              )}
            </div>
            <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
              <div
                className="text-[10px] uppercase tracking-wider text-zinc-500"
                title={
                  sheetMods.stats[stat].edgeSources.length > 0
                    ? `Base Edge ${sheetMods.stats[stat].baseEdge} + ${sheetMods.stats[stat].edgeSources.map((s) => s.label).join(', ')}`
                    : undefined
                }
              >
                Pool Cost (Edge {effectiveStatEdge})
              </div>
              <div className={`text-xl font-bold ${overPool ? 'text-red-400' : STAT_META[stat].color}`}>
                {calc.poolCostAfterEdge}
                {calc.poolCostBeforeEdge !== calc.poolCostAfterEdge && (
                  <span className="text-[10px] text-zinc-500 ml-1">
                    (raw {calc.poolCostBeforeEdge})
                  </span>
                )}
              </div>
              {otherStatNetCosts.length > 0 && (
                <div className="text-[10px] text-amber-300">
                  {otherStatNetCosts
                    .map((e) => `+ ${e.net} ${STAT_META[e.stat].label.slice(0, 3)}`)
                    .join(' ')}
                </div>
              )}
            </div>
          </div>

          {(overMaxEffort || overHardEffortCap || retryNeedsEffort || luckyShotNeedsXp || overPool || overOtherPool) && (
            <div className="text-xs px-3 py-1.5 rounded bg-red-950/50 border border-red-900 text-red-300 space-y-0.5">
              {overHardEffortCap && (
                <div>Total Effort levels cannot exceed 6 per OG-CRD rules.</div>
              )}
              {overMaxEffort && (
                <div>Paid Effort ({paidEffort}) exceeds Max Effort ({character.maxEffort}).</div>
              )}
              {retryNeedsEffort && (
                <div>Retry rule: You must apply at least 1 level of Effort to retry this task.</div>
              )}
              {luckyShotNeedsXp && (
                <div>Lucky Shot requires 1 XP (current XP: {character.advancement.xpCurrent}).</div>
              )}
              {overPool && (
                <div>
                  Pool cost ({calc.poolCostAfterEdge}) exceeds remaining {STAT_META[stat].label} Pool ({statBlock.currentPool}).
                </div>
              )}
              {overOtherPool && (
                <div>
                  Enabler cost ({overOtherPool.net}) exceeds remaining {STAT_META[overOtherPool.stat].label} Pool ({character.stats[overOtherPool.stat].currentPool}).
                </div>
              )}
            </div>
          )}

          {/* Roll Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSpendPool}
                onChange={(e) => setAutoSpendPool(e.target.checked)}
                className="accent-violet-500"
              />
              Auto-deduct Pool ({calc.poolCostAfterEdge} {STAT_META[stat].label}
              {otherStatNetCosts
                .filter((e) => e.net > 0)
                .map((e) => ` + ${e.net} ${STAT_META[e.stat].label}`)
                .join('')})
              {isLuckyShot && !lastRoll ? ' + 1 XP' : ''} on roll
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => executeRoll(false)}
                disabled={rollDisabled}
                className={`px-5 py-2 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold shadow-lg transition-all active:scale-95 ${
                  isAutoHit
                    ? 'bg-red-700 hover:bg-red-600 shadow-red-900/30'
                    : isDefenseRoll
                      ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-900/30'
                      : isInitiative
                        ? 'bg-sky-600 hover:bg-sky-500 shadow-sky-900/30'
                        : 'bg-violet-600 hover:bg-violet-500 shadow-violet-900/30'
                }`}
              >
                {needsTargetStep
                  ? 'Select Target'
                  : isAutoHit
                    ? 'Apply Auto-Hit'
                    : isRoutineNoRoll
                      ? 'Resolve (Routine — No Roll)'
                      : isInitiative
                        ? 'Roll Initiative'
                        : 'Roll d20'}
              </button>
            </div>
          </div>

        </div>

        {/* Roll Result Overlay */}
        {lastRoll && (
          <DiceRollerResultOverlay
            character={character}
            effectiveWoundTrack={sheetMods.wounds.effectiveTrack}
            lastRoll={lastRoll}
            gmTask={gmTask}
            isAttack={isAttack}
            isDefenseRoll={isDefenseRoll}
            activeDefenseKind={activeDefenseKind}
            hideTarget={hideTarget}
            selectedTarget={selectedTarget}
            equippedShield={equippedShield}
            chosenNaturalMode={chosenNaturalMode}
            ignoreTargetArmor={ignoreTargetArmor}
            damageApplied={damageApplied}
            consequenceApplied={consequenceApplied}
            statLabelMap={STAT_LABELS}
            ignoresMinorWoundsSources={sheetMods.wounds.ignoresMinorWounds.map((s) => s.sourceName)}
            onChangeNaturalMode={handleChangeNaturalMode}
            onChangeIgnoreTargetArmor={setIgnoreTargetArmor}
            onMarkDamageApplied={() => setDamageApplied(true)}
            onSetConsequenceApplied={setConsequenceApplied}
            onUpdateTarget={onUpdateTarget}
            onUpdateCharacter={onUpdateCharacter}
            onXpReroll={() => executeRoll(true)}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
}
