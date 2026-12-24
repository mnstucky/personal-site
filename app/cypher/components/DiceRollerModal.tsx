'use client';

import { useState, useMemo } from 'react';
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
  COMBAT_MAJOR_EFFECT_EXAMPLES,
  COMBAT_MINOR_EFFECT_EXAMPLES,
  GM_TASK_TYPE_META,
  applyDamageToTarget,
  applyPoolDamageOverflow,
  applyWound,
  buildDiegeticDifficultyCue,
  buildGmTaskPreset,
  evaluateD20Outcome,
  formatDefenseConsequence,
  getArmorModifiers,
  getEffortCost,
  isNpcDefeated,
  makeId,
  reduceWoundSeverity,
  removeWound,
  rollD20,
} from '../../lib/cypherRules';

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
  const isLuckyShot = !!gmTask?.isLuckyShot;
  const isInitiative = gmTask?.taskType === 'initiative';

  const [stat, setStat] = useState<StatName>(preset?.stat ?? 'speed');
  const [label, setLabel] = useState<string>(preset?.label ?? 'Custom Task Roll');
  const [baseDifficulty, setBaseDifficulty] = useState<number>(preset?.baseDifficulty ?? 3);
  const [selectedTargetId, setSelectedTargetId] = useState<string>(preset?.targetId ?? 'custom');
  const [targetChosen, setTargetChosen] = useState<boolean>(!!preset?.targetId);
  const [ignoreTargetArmor, setIgnoreTargetArmor] = useState<boolean>(false);
  const [damageApplied, setDamageApplied] = useState<boolean>(false);
  const [skillSteps, setSkillSteps] = useState<number>(preset?.skillSteps ?? 0);
  const [assetSteps, setAssetSteps] = useState<number>(preset?.assetSteps ?? 0);
  const [effortLevels, setEffortLevels] = useState<number>(preset?.effortLevels ?? 0);
  const [effortForDamage, setEffortForDamage] = useState<number>(0);
  const [effortForEffect, setEffortForEffect] = useState<number>(0);
  const [freeEffortLevels, setFreeEffortLevels] = useState<number>(0);
  const [extraSituational, setExtraSituational] = useState<number>(preset?.situationalSteps ?? 0);
  const [abilityCost, setAbilityCost] = useState<number>(preset?.abilityCost ?? 0);
  const [isAttack, setIsAttack] = useState<boolean>(preset?.isAttack ?? false);
  const [isAreaAttack, setIsAreaAttack] = useState<boolean>(!!gmTask?.isAreaAttack);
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

  const isDefenseRoll = preset?.kind === 'defense' || !!activeDefenseKind;
  const isAutoHit = !!gmTask?.defenseAutoHit;
  const equippedShield = useMemo(
    () =>
      (character.inventory?.shields ?? []).find(
        (s) => s.equipped && s.status !== 'broken'
      ) ?? null,
    [character.inventory?.shields]
  );

  const switchConventionalDefense = (nextKind: DefenseKind) => {
    setActiveDefenseKind(nextKind);
    if (!gmTask) return;
    const rebuilt = buildGmTaskPreset(gmTask, character, { defenseKind: nextKind });
    setStat(rebuilt.stat);
    setSkillSteps(rebuilt.skillSteps);
    setExtraSituational(rebuilt.situationalSteps);
    setDefenseNotes(rebuilt.situationalNotes);
    setLabel(rebuilt.label);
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
  const showDifficultySlider = !gmTask && targetChosen && (!isAttack || selectedTargetId === 'custom' || !selectedTarget) && (preset?.kind === 'custom' || isAttack);

  const [lastRoll, setLastRoll] = useState<{
    d20: number;
    succeeded: boolean;
    specialLabel?: string;
    bonusDamage: number;
    baseDamagePart: number;
    effortDamagePart: number;
    effortForDamageUsed: number;
    areaAttackUsed: boolean;
    totalDamage?: number;
    minorEffect: boolean;
    majorEffect: boolean;
    initiativeTotal?: number;
    gmIntrusion: boolean;
    refundPool: boolean;
    poolSpent: number;
    poolRefunded: boolean;
    stat: StatName;
    targetNumber: number;
    finalDifficulty: number;
    netSteps: number;
    autoSuccess: boolean;
    impossible: boolean;
    isXpReroll: boolean;
    isAutoHit?: boolean;
    defenseKind?: DefenseKind;
    autoAppliedWound?: boolean;
    preRollWounds?: CypherCharacter['wounds'];
  } | null>(null);

  const [prevPreset, setPrevPreset] = useState(preset);
  if (preset !== prevPreset) {
    setPrevPreset(preset);
    if (preset) {
      setStat(preset.stat);
      setLabel(preset.label);
      setBaseDifficulty(preset.baseDifficulty ?? 3);
      setSelectedTargetId(preset.targetId ?? 'custom');
      setTargetChosen(!!preset.targetId);
      setIgnoreTargetArmor(false);
      setDamageApplied(false);
      setSkillSteps(preset.skillSteps ?? 0);
      setAssetSteps(preset.assetSteps ?? 0);
      setEffortLevels(preset.effortLevels ?? 0);
      setEffortForDamage(0);
      setEffortForEffect(0);
      setFreeEffortLevels(0);
      setExtraSituational(preset.situationalSteps ?? 0);
      setAbilityCost(preset.abilityCost ?? 0);
      setIsAttack(preset.isAttack ?? false);
      setIsAreaAttack(!!preset.gmTask?.isAreaAttack);
      setWeaponBaseDamage(preset.weaponBaseDamage ?? 0);
      setChosenNaturalMode('damage');
      setActiveDefenseKind(preset.defenseKind);
      setIsGuarding(false);
      setDefenseNotes(preset.situationalNotes ?? []);
      setConsequenceApplied(null);
      setLastRoll(null);
    }
  }

  const armorMods = useMemo(() => getArmorModifiers(character), [character]);
  const majorWounds = character.wounds.major.current;

  // Automatic unproficient armor penalty applies to Speed tasks in general (not just Dodge if Dodge is already accounted for)
  const autoArmorSpeedPenalty =
    stat === 'speed' && activeDefenseKind !== 'dodge' && armorMods.unproficientSpeedPenalty > 0
      ? -armorMods.unproficientSpeedPenalty
      : 0;

  const guardingEase = isDefenseRoll && isGuarding ? 1 : 0;

  const activeEffectsSteps = useMemo(() => {
    if (!applyActiveEffects) return 0;
    return (character.activeEffects ?? []).reduce(
      (sum, eff) => sum + (eff.stepModifier ?? 0),
      0
    );
  }, [applyActiveEffects, character.activeEffects]);

  const combinedSituational =
    extraSituational + autoArmorSpeedPenalty + guardingEase + activeEffectsSteps;

  const statBlock = character.stats[stat];

  const calc = useMemo(
    () =>
      calculateTaskRoll({
        baseDifficulty,
        skillSteps,
        assetSteps,
        effortLevels,
        effortForDamageOrOther: effortForDamage + effortForEffect,
        freeEffortLevels,
        situationalSteps: combinedSituational,
        majorWounds,
        abilityCost,
        statEdge: statBlock.edge,
      }),
    [
      baseDifficulty,
      skillSteps,
      assetSteps,
      effortLevels,
      effortForDamage,
      effortForEffect,
      freeEffortLevels,
      combinedSituational,
      majorWounds,
      abilityCost,
      statBlock.edge,
    ]
  );

  const totalEffort = calc.totalEffortLevels;
  const paidEffort = calc.paidEffortLevels;
  const overMaxEffort = paidEffort > character.maxEffort;
  const overHardEffortCap = effortLevels + effortForDamage + effortForEffect > 6;
  const retryNeedsEffort = isRetry && totalEffort < 1;
  const luckyShotNeedsXp = isLuckyShot && !lastRoll && character.advancement.xpCurrent < 1;
  const overPool = calc.poolCostAfterEdge > statBlock.currentPool;
  const rollDisabled = retryNeedsEffort || luckyShotNeedsXp || needsTargetStep;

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
        const res = applyWound(character.wounds, woundSev);
        onUpdateCharacter({ ...character, wounds: res.wounds });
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

    const d20 = rollD20();
    const outcome = evaluateD20Outcome(d20, calc, isAttack);

    let updatedChar = character;
    let poolSpent = 0;
    let didRefund = false;
    let xpSpentLuckyShot = false;
    const preRollWounds = isXpReroll
      ? (lastRoll?.preRollWounds ?? character.wounds)
      : character.wounds;

    if (isXpReroll) {
      if (character.advancement.xpCurrent < 1) return;
      updatedChar = {
        ...updatedChar,
        wounds: lastRoll?.autoAppliedWound && lastRoll.preRollWounds
          ? lastRoll.preRollWounds
          : updatedChar.wounds,
        advancement: {
          ...updatedChar.advancement,
          xpCurrent: updatedChar.advancement.xpCurrent - 1,
        },
      };
      // Keep prior spend context if any; only refund on Nat 20
      poolSpent = lastRoll?.poolSpent ?? 0;
    } else {
      if (isLuckyShot && character.advancement.xpCurrent >= 1) {
        xpSpentLuckyShot = true;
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
    }

    // Nat 20 automatically refunds pool spent on this task
    if (outcome.refundPool && poolSpent > 0) {
      didRefund = true;
      updatedChar = {
        ...updatedChar,
        stats: {
          ...updatedChar.stats,
          [stat]: {
            ...updatedChar.stats[stat],
            currentPool: Math.min(
              updatedChar.stats[stat].maxPool,
              updatedChar.stats[stat].currentPool + poolSpent
            ),
          },
        },
      };
    }

    if (
      outcome.succeeded &&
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

    let autoAppliedWound = false;
    if (isDefenseRoll && !outcome.succeeded && woundSev) {
      const res = applyWound(updatedChar.wounds, woundSev);
      updatedChar = { ...updatedChar, wounds: res.wounds };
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

    if (updatedChar !== character) {
      onUpdateCharacter(updatedChar);
    }

    const dmgPerEffort = isAreaAttack ? 2 : 3;
    const effortDamagePart = effortForDamage * dmgPerEffort;
    const totalDamage =
      isAttack && outcome.succeeded
        ? weaponBaseDamage + effortDamagePart + outcome.bonusDamage
        : undefined;

    const initiativeTotal = isInitiative
      ? d20 + 3 * Math.max(0, calc.netSteps)
      : undefined;

    setLastRoll({
      d20,
      succeeded: outcome.succeeded,
      specialLabel: outcome.specialLabel,
      bonusDamage: outcome.bonusDamage,
      baseDamagePart: weaponBaseDamage,
      effortDamagePart,
      effortForDamageUsed: effortForDamage,
      areaAttackUsed: isAreaAttack,
      totalDamage,
      minorEffect: outcome.minorEffect,
      majorEffect: outcome.majorEffect,
      initiativeTotal,
      gmIntrusion: outcome.gmIntrusion,
      refundPool: outcome.refundPool,
      poolSpent,
      poolRefunded: didRefund,
      stat,
      targetNumber: calc.targetNumber,
      finalDifficulty: calc.finalDifficulty,
      netSteps: calc.netSteps,
      autoSuccess: calc.autoSuccess,
      impossible: calc.impossible,
      isXpReroll,
      defenseKind: activeDefenseKind,
      autoAppliedWound,
      preRollWounds,
    });

    if (gmTask && onResolveTask) {
      const submission: GmTaskSubmission = {
        skillSteps,
        assetSteps,
        effortToEase: effortLevels,
        effortToDamage: effortForDamage,
        effortToEffect: effortForEffect,
        freeEffortLevels,
        paidEffortLevels: paidEffort,
        poolCostNet: poolSpent,
        poolRefunded: didRefund,
        d20,
        initiativeTotal,
        effectiveDifficulty: calc.finalDifficulty,
        targetNumber: calc.targetNumber,
        succeeded: outcome.succeeded,
        specialLabel: outcome.specialLabel,
        totalDamage,
        xpReroll: isXpReroll,
        xpSpentLuckyShot,
        resolvedAt,
      };
      onResolveTask(gmTask.id, submission);
    }

    const outcomeText = calc.autoSuccess
      ? 'Auto-Success (Diff 0)'
      : calc.impossible && d20 !== 1
        ? `Impossible${hideTarget ? '' : ` (Diff ${calc.finalDifficulty}, TN ${calc.targetNumber})`}`
        : outcome.succeeded
          ? `SUCCESS (d20: ${d20}${hideTarget ? '' : ` vs TN ${calc.targetNumber}`})`
          : `FAIL (d20: ${d20}${hideTarget ? '' : ` vs TN ${calc.targetNumber}`})`;

    onLogRoll({
      id: makeId('roll'),
      timestamp: resolvedAt,
      entryType: 'roll',
      taskId: gmTask?.id,
      characterId: character.id,
      characterName: character.name,
      kind: isAttack ? 'attack' : preset?.kind ?? 'task',
      taskType: gmTask?.taskType,
      label: isXpReroll ? `${label} (XP Reroll)` : label,
      stat,
      d20,
      baseDifficulty,
      finalDifficulty: calc.finalDifficulty,
      targetNumber: calc.targetNumber,
      revealTarget: gmTask
        ? gmTask.revealTarget
        : selectedTarget
          ? !!selectedTarget.revealTarget
          : true,
      netSteps: calc.netSteps,
      succeeded: outcome.succeeded,
      special: outcome.specialLabel,
      bonusDamage: outcome.bonusDamage > 0 ? outcome.bonusDamage : undefined,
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
              <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 border border-violet-500/40">
                {isAttack ? 'Attack Roll' : preset.kind}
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
            <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-600/50 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                  GM Task · {GM_TASK_TYPE_META[gmTask.taskType].short}
                </span>
                {gmTask.sourceNpcName && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950/70 text-rose-200 border border-rose-700/70 font-semibold">
                    from {gmTask.sourceNpcName}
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
                    Unaware (no easing)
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
                    Initiative (d20 + 3×ease)
                  </span>
                )}
              </div>
              <p className="text-zinc-200">{gmTask.description}</p>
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
                        {character.stats[s].currentPool}/{character.stats[s].maxPool} · E{character.stats[s].edge}
                      </div>
                    </button>
                  );
                })}
              </div>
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
                  {selectedTarget?.guarding && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-800/60 text-amber-300">
                        Guarding (hindered Speed task)
                      </span>
                    </div>
                  )}
                </>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer text-zinc-300">
                  <input
                    type="checkbox"
                    checked={isAttack}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsAttack(next);
                      if (next && !gmTask) {
                        setTargetChosen(false);
                      }
                    }}
                    className="accent-violet-500"
                  />
                  Attack roll
                </label>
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
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Modifiers Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Skill Step
              </label>
              <select
                value={skillSteps}
                onChange={(e) => setSkillSteps(parseInt(e.target.value, 10))}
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
                Assets (0–2)
              </label>
              <div className="flex gap-1">
                {[0, 1, 2].map((a) => (
                  <button
                    key={a}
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
                Effort
              </label>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setEffortLevels(Math.max(0, effortLevels - 1))}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="flex-1 text-center text-sm font-bold text-zinc-100">
                  {effortLevels}
                </span>
                <button
                  onClick={() => setEffortLevels(Math.min(character.maxEffort, effortLevels + 1))}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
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
                  onClick={() => setExtraSituational(extraSituational - 1)}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="flex-1 text-center text-sm font-bold text-zinc-100">
                  {extraSituational > 0 ? `+${extraSituational}` : extraSituational}
                </span>
                <button
                  onClick={() => setExtraSituational(extraSituational + 1)}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Ability Cost & Effort Allocation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            <div className="flex items-center justify-between p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <span className="text-zinc-400">Ability Cost:</span>
              <input
                type="number"
                min={0}
                value={abilityCost}
                onChange={(e) => setAbilityCost(Math.max(0, parseInt(e.target.value || '0', 10)))}
                className="w-14 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-right text-zinc-100"
              />
            </div>
            <div className="flex flex-col justify-center gap-1 p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400 text-[11px]">
                  Dmg ({isAreaAttack ? '+2' : '+3'}/lvl):
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setEffortForDamage(Math.max(0, effortForDamage - 1))}
                    className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:bg-zinc-800"
                  >
                    −
                  </button>
                  <span className="w-5 text-center font-bold">{effortForDamage}</span>
                  <button
                    onClick={() => setEffortForDamage(Math.min(6, effortForDamage + 1))}
                    className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:bg-zinc-800"
                  >
                    +
                  </button>
                </div>
              </div>
              {isAttack && !gmTask && (
                <label
                  className="flex items-center gap-1.5 cursor-pointer text-[10px] text-zinc-400"
                  title="Area attacks add +2 damage per Effort instead of +3"
                >
                  <input
                    type="checkbox"
                    checked={isAreaAttack}
                    onChange={(e) => setIsAreaAttack(e.target.checked)}
                    className="accent-orange-500"
                  />
                  Area (+2/lvl)
                </label>
              )}
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <span className="text-zinc-400 text-[11px]">Effect Effort:</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setEffortForEffect(Math.max(0, effortForEffect - 1))}
                  className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="w-5 text-center font-bold">{effortForEffect}</span>
                <button
                  onClick={() => setEffortForEffect(Math.min(6, effortForEffect + 1))}
                  className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:bg-zinc-800"
                >
                  +
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <span className="text-zinc-400 text-[11px]">Free Effort:</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setFreeEffortLevels(Math.max(0, freeEffortLevels - 1))}
                  className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="w-5 text-center font-bold text-emerald-300">{freeEffortLevels}</span>
                <button
                  onClick={() => setFreeEffortLevels(Math.min(6, freeEffortLevels + 1))}
                  className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:bg-zinc-800"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Automatic Sheet Modifiers Breakdown */}
          <div className="p-2.5 rounded-lg bg-zinc-950/40 border border-zinc-800 text-[11px] space-y-1">
            <div className="flex items-center justify-between">
              <span className="uppercase tracking-widest text-[10px] text-zinc-500">
                Automatic Sheet &amp; GM Modifiers
              </span>
              {(character.activeEffects?.length ?? 0) > 0 && (
                <label className="flex items-center gap-1 text-zinc-400 cursor-pointer">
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
              {majorWounds > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-red-950/50 border border-red-900/60 text-red-300">
                  Major Wounds: −{majorWounds}
                </span>
              )}
              {autoArmorSpeedPenalty !== 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-950/50 border border-amber-900/60 text-amber-300">
                  Unproficient Armor (Speed): {autoArmorSpeedPenalty}
                </span>
              )}
              {guardingEase > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/60 text-emerald-300">
                  Guarding: +1 ease
                </span>
              )}
              {defenseNotes.map((note, idx) => (
                <span
                  key={idx}
                  className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-300"
                >
                  {note}
                </span>
              ))}
              {applyActiveEffects &&
                (character.activeEffects ?? [])
                  .filter((e) => (e.stepModifier ?? 0) !== 0)
                  .map((e) => (
                    <span
                      key={e.id}
                      className="px-1.5 py-0.5 rounded bg-violet-950/50 border border-violet-800/60 text-violet-300"
                    >
                      {e.name}: {(e.stepModifier ?? 0) > 0 ? '+' : ''}
                      {e.stepModifier}
                    </span>
                  ))}
              {majorWounds === 0 &&
                autoArmorSpeedPenalty === 0 &&
                guardingEase === 0 &&
                defenseNotes.length === 0 &&
                activeEffectsSteps === 0 && (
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
            </div>
            <div className="p-2.5 rounded-lg bg-zinc-950 border border-violet-500/40">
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
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Pool Cost (Edge {statBlock.edge})
              </div>
              <div className={`text-xl font-bold ${overPool ? 'text-red-400' : STAT_META[stat].color}`}>
                {calc.poolCostAfterEdge}
                {calc.poolCostBeforeEdge !== calc.poolCostAfterEdge && (
                  <span className="text-[10px] text-zinc-500 ml-1">
                    (raw {calc.poolCostBeforeEdge})
                  </span>
                )}
              </div>
              {totalEffort > 0 && (
                <div className="text-[9px] text-zinc-500">
                  Paid {paidEffort}: {getEffortCost(paidEffort)} + Ab: {abilityCost}
                  {freeEffortLevels > 0 ? ` (${freeEffortLevels} free)` : ''}
                </div>
              )}
            </div>
          </div>

          {(overMaxEffort || overHardEffortCap || retryNeedsEffort || luckyShotNeedsXp || overPool) && (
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
              Auto-deduct Pool ({calc.poolCostAfterEdge} {STAT_META[stat].label})
              {isLuckyShot && !lastRoll ? ' + 1 XP' : ''} on roll
            </label>
            <div className="flex gap-2">
              <button
                onClick={() => executeRoll(false)}
                disabled={rollDisabled}
                className={`px-5 py-2 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold shadow-lg transition-all active:scale-95 ${
                  isAutoHit
                    ? 'bg-red-700 hover:bg-red-600 shadow-red-900/30'
                    : isDefenseRoll
                      ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-900/30'
                      : 'bg-violet-600 hover:bg-violet-500 shadow-violet-900/30'
                }`}
              >
                {needsTargetStep
                  ? 'Select Target'
                  : isAutoHit
                    ? 'Apply Auto-Hit'
                    : calc.autoSuccess && !hideTarget
                      ? 'Resolve (Auto-Success)'
                      : 'Roll d20'}
              </button>
            </div>
          </div>

        </div>

        {/* Roll Result Overlay */}
        {lastRoll && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center bg-zinc-950/85 backdrop-blur-sm p-6 rounded-xl"
            onClick={onClose}
          >
            <div
              className={`w-full max-w-md p-5 rounded-xl border shadow-2xl transition-all ${
                lastRoll.d20 === 1
                  ? 'bg-red-950/90 border-red-700'
                  : lastRoll.d20 === 20
                    ? 'bg-amber-950/90 border-amber-500'
                    : lastRoll.succeeded
                      ? 'bg-emerald-950/90 border-emerald-600'
                      : 'bg-zinc-950 border-red-800/80'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-14 h-14 shrink-0 rounded-xl border-2 flex items-center justify-center text-2xl font-extrabold ${
                      lastRoll.d20 === 1
                        ? 'border-red-500 bg-red-900/30 text-red-300'
                        : lastRoll.d20 === 20
                          ? 'border-amber-400 bg-amber-900/30 text-amber-300'
                          : lastRoll.succeeded
                            ? 'border-emerald-500 bg-emerald-900/30 text-emerald-300'
                            : 'border-red-700 bg-zinc-900 text-red-300'
                    }`}
                  >
                    {lastRoll.autoSuccess ? '✓' : lastRoll.isAutoHit ? '!' : lastRoll.d20}
                  </div>
                  <div>
                    <div className="text-base font-bold">
                      {lastRoll.isAutoHit
                        ? 'AUTO-HIT'
                        : lastRoll.autoSuccess
                          ? 'AUTO-SUCCESS'
                          : lastRoll.d20 === 1
                            ? 'CRITICAL FAILURE'
                            : lastRoll.impossible
                              ? 'IMPOSSIBLE (Needs Ease)'
                              : lastRoll.succeeded
                                ? 'SUCCESS'
                                : 'FAILURE'}
                      {lastRoll.isXpReroll && (
                        <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-violet-500/30 text-violet-200 uppercase">
                          XP Reroll
                        </span>
                      )}
                    </div>
                    {!lastRoll.isAutoHit && (
                      <div className="text-xs text-zinc-400">
                        Rolled <strong className="text-zinc-200">{lastRoll.d20}</strong>
                        {!hideTarget && (
                          <>
                            {' '}
                            vs Target Number{' '}
                            <strong className="text-zinc-200">{lastRoll.targetNumber}</strong> (Diff{' '}
                            {lastRoll.finalDifficulty})
                          </>
                        )}
                      </div>
                    )}
                    {lastRoll.initiativeTotal !== undefined && (
                      <div className="text-xs font-semibold text-sky-300 mt-0.5">
                        Initiative Convenience Total: <strong>{lastRoll.initiativeTotal}</strong>{' '}
                        (d20 + 3×{Math.max(0, lastRoll.netSteps)} ease)
                      </div>
                    )}
                    {lastRoll.specialLabel && (
                      <div className="text-xs font-semibold text-amber-300 mt-1">
                        {lastRoll.specialLabel}
                      </div>
                    )}
                    {isAttack && lastRoll.totalDamage !== undefined && lastRoll.succeeded && (() => {
                      const hasNatChoice = lastRoll.minorEffect || lastRoll.majorEffect;
                      const natBonusUsed =
                        hasNatChoice && chosenNaturalMode === 'effect' ? 0 : lastRoll.bonusDamage;
                      const effectiveDamage =
                        lastRoll.baseDamagePart +
                        lastRoll.effortDamagePart +
                        natBonusUsed;
                      const breakdownParts = [`Damage ${lastRoll.baseDamagePart}`];
                      if (lastRoll.effortForDamageUsed > 0) {
                        breakdownParts.push(
                          `Effort +${lastRoll.effortDamagePart} (${lastRoll.effortForDamageUsed}×${lastRoll.areaAttackUsed ? 2 : 3})`
                        );
                      }
                      if (natBonusUsed > 0) {
                        breakdownParts.push(`Nat +${natBonusUsed}`);
                      }
                      const effectExamples = lastRoll.majorEffect
                        ? COMBAT_MAJOR_EFFECT_EXAMPLES
                        : COMBAT_MINOR_EFFECT_EXAMPLES;

                      return (
                        <div className="text-xs text-emerald-300 mt-1.5 space-y-2">
                          {hasNatChoice && (
                            <div className="p-2 rounded bg-zinc-900/90 border border-amber-600/50 space-y-1.5">
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  disabled={damageApplied}
                                  onClick={() => setChosenNaturalMode('damage')}
                                  className={`flex-1 py-1 px-2 rounded border text-[11px] font-bold transition-colors ${
                                    chosenNaturalMode === 'damage'
                                      ? 'bg-amber-600 border-amber-400 text-white'
                                      : 'bg-zinc-950 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  +{lastRoll.bonusDamage} Damage
                                </button>
                                <button
                                  type="button"
                                  disabled={damageApplied}
                                  onClick={() => setChosenNaturalMode('effect')}
                                  className={`flex-1 py-1 px-2 rounded border text-[11px] font-bold transition-colors ${
                                    chosenNaturalMode === 'effect'
                                      ? 'bg-amber-600 border-amber-400 text-white'
                                      : 'bg-zinc-950 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  {lastRoll.majorEffect ? 'Major Effect' : 'Minor Effect'}
                                </button>
                              </div>
                              {chosenNaturalMode === 'effect' && (
                                <p className="text-[10px] text-amber-200/90 leading-snug">
                                  Typical: {effectExamples.join(' · ')}
                                </p>
                              )}
                            </div>
                          )}

                          <div className="space-y-0.5">
                            <div>
                              Total Damage: <strong className="text-sm">{effectiveDamage}</strong>
                            </div>
                            <div className="text-[10px] text-zinc-400">
                              {breakdownParts.join(' + ')}
                            </div>
                          </div>

                          {selectedTarget && onUpdateTarget && (
                            <div className="p-2 rounded bg-zinc-900/80 border border-zinc-700/80 space-y-1.5 text-[11px]">
                              <div className="flex items-center justify-between gap-2 text-zinc-300">
                                <span>
                                  vs <strong>{selectedTarget.name}</strong>
                                </span>
                                <label className="flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={ignoreTargetArmor}
                                    onChange={(e) => setIgnoreTargetArmor(e.target.checked)}
                                    disabled={damageApplied}
                                    className="accent-violet-500"
                                  />
                                  Ignore Armor
                                </label>
                              </div>
                              {damageApplied ? (
                                <div className="text-emerald-300 font-semibold">
                                  Applied to {selectedTarget.name}.
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = applyDamageToTarget(
                                      selectedTarget,
                                      effectiveDamage,
                                      ignoreTargetArmor
                                    );
                                    onUpdateTarget(res.updated);
                                    setDamageApplied(true);
                                  }}
                                  className="w-full py-1 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-bold transition-colors"
                                >
                                  Apply {effectiveDamage} dmg to {selectedTarget.name}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {isDefenseRoll && (() => {
                      const defKind = lastRoll.defenseKind ?? activeDefenseKind;
                      const woundSev = gmTask?.defenseDamageKind === 'wound'
                        ? gmTask.defenseWoundSeverity
                        : undefined;
                      const poolStat = gmTask?.defenseDamageKind === 'pool'
                        ? gmTask.defensePoolStat
                        : undefined;
                      const poolAmt = gmTask?.defenseDamageKind === 'pool'
                        ? gmTask.defensePoolAmount
                        : undefined;
                      const specialText = gmTask?.defenseSpecialEffect;

                      if (lastRoll.succeeded) {
                        if (defKind === 'block') {
                          const reduced = woundSev ? reduceWoundSeverity(woundSev) : undefined;
                          return (
                            <div className="mt-2 p-2.5 rounded-lg bg-zinc-900/80 border border-emerald-700/50 text-[11px] space-y-1.5">
                              <div className="text-emerald-300 font-semibold">
                                Block succeeded! Reduce wound severity by 1 step.
                                {woundSev && (
                                  <span className="ml-1 text-zinc-200 capitalize">
                                    ({woundSev} → {reduced ?? 'None'})
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-zinc-400">
                                Still subject to touch-based effects (e.g., being grabbed).
                                {equippedShield && (
                                  <>
                                    {' '}
                                    You may direct the wound to your shield (
                                    <strong className="text-zinc-200">{equippedShield.name}</strong>
                                    ) instead.
                                  </>
                                )}
                              </p>
                              {reduced && (
                                consequenceApplied ? (
                                  <div className="text-emerald-300 font-semibold">
                                    {consequenceApplied}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const res = applyWound(character.wounds, reduced);
                                      onUpdateCharacter({ ...character, wounds: res.wounds });
                                      const cap =
                                        reduced.charAt(0).toUpperCase() + reduced.slice(1);
                                      setConsequenceApplied(
                                        res.died
                                          ? `Applied ${cap} wound — DEAD (last Major slot filled).`
                                          : `Applied reduced ${cap} wound.`
                                      );
                                    }}
                                    className="w-full py-1 rounded bg-amber-600/90 hover:bg-amber-500 text-white text-[11px] font-bold transition-colors capitalize"
                                  >
                                    Apply Reduced {reduced} Wound
                                  </button>
                                )
                              )}
                            </div>
                          );
                        }
                        if (defKind === 'dodge') {
                          return (
                            <div className="mt-2 p-2 rounded-lg bg-zinc-900/80 border border-emerald-700/50 text-[11px] text-emerald-300 font-semibold">
                              Dodge succeeded! Avoided the attack completely.
                            </div>
                          );
                        }
                        return (
                          <div className="mt-2 p-2 rounded-lg bg-zinc-900/80 border border-emerald-700/50 text-[11px] text-emerald-300 font-semibold">
                            Defense succeeded! Resisted the effect.
                          </div>
                        );
                      }

                      // Failed defense (or auto-hit)
                      if (!woundSev && !poolStat && !specialText) return null;
                      return (
                        <div className="mt-2 p-2.5 rounded-lg bg-zinc-900/80 border border-red-800/60 text-[11px] space-y-1.5">
                          <div className="text-red-300 font-semibold">
                            Consequence:{' '}
                            {woundSev
                              ? `${woundSev.charAt(0).toUpperCase() + woundSev.slice(1)} Wound`
                              : poolStat && poolAmt
                                ? `${poolAmt} ${poolStat.charAt(0).toUpperCase() + poolStat.slice(1)} Pool Damage`
                                : specialText}
                          </div>
                          {specialText && (woundSev || (poolStat && poolAmt)) && (
                            <div className="text-[10px] text-amber-200/90">
                              Follow-up / Effect: {specialText}
                            </div>
                          )}
                          {consequenceApplied ? (
                            <div className="text-amber-300 font-semibold">
                              {consequenceApplied}
                            </div>
                          ) : woundSev ? (
                            <button
                              type="button"
                              onClick={() => {
                                const res = applyWound(character.wounds, woundSev);
                                onUpdateCharacter({ ...character, wounds: res.wounds });
                                const cap =
                                  woundSev.charAt(0).toUpperCase() + woundSev.slice(1);
                                setConsequenceApplied(
                                  res.died
                                    ? `Applied ${cap} wound — DEAD (last Major slot filled).`
                                    : `Applied ${cap} wound.`
                                );
                              }}
                              className="w-full py-1 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-bold transition-colors capitalize"
                            >
                              Apply {woundSev} Wound to {character.name}
                            </button>
                          ) : poolStat && poolAmt ? (
                            <button
                              type="button"
                              onClick={() => {
                                const res = applyPoolDamageOverflow(
                                  character.stats,
                                  character.wounds,
                                  poolStat,
                                  poolAmt
                                );
                                onUpdateCharacter({
                                  ...character,
                                  stats: res.stats,
                                  wounds: res.wounds,
                                });
                                const statCap =
                                  poolStat.charAt(0).toUpperCase() + poolStat.slice(1);
                                setConsequenceApplied(
                                  res.overflowDamage > 0 && res.woundSeverity
                                    ? `Applied ${poolAmt} ${statCap} dmg (overflow → ${res.woundSeverity} wound${res.died ? ' — DEAD' : ''}).`
                                    : `Applied ${poolAmt} ${statCap} Pool damage.`
                                );
                              }}
                              className="w-full py-1 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-bold transition-colors"
                            >
                              Apply {poolAmt}{' '}
                              {poolStat.charAt(0).toUpperCase() + poolStat.slice(1)} Damage
                            </button>
                          ) : null}
                        </div>
                      );
                    })()}
                    {lastRoll.poolSpent > 0 && (
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {lastRoll.poolRefunded
                          ? `Pool refunded (+${lastRoll.poolSpent} ${STAT_META[lastRoll.stat].label}) on Nat 20!`
                          : isAttack && !lastRoll.succeeded && lastRoll.effortForDamageUsed > 0
                            ? `Spent ${lastRoll.poolSpent} ${STAT_META[lastRoll.stat].label} Pool (still spent on a miss — no damage dealt).`
                            : `Spent ${lastRoll.poolSpent} ${STAT_META[lastRoll.stat].label} Pool.`}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-zinc-800/80">
                <span className="text-[11px] text-zinc-500">Click outside to close</span>
                {!lastRoll.succeeded && !lastRoll.isAutoHit && (
                  <button
                    onClick={() => executeRoll(true)}
                    disabled={character.advancement.xpCurrent < 1}
                    className="px-3 py-1.5 rounded-lg border border-violet-500/50 bg-violet-500/10 text-violet-200 text-xs font-bold hover:bg-violet-500/20 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                    title="Spend 1 XP to reroll and keep the new result"
                  >
                    Reroll (1 XP · {character.advancement.xpCurrent} left)
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
