'use client';

import { useEffect, useState } from 'react';
import {
  AdvancementChoiceType,
  CoopAction,
  CoopActionKind,
  CypherCharacter,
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
  COOP_ACTION_LABELS,
  DEFENSE_LABELS,
  GM_TASK_TYPE_META,
  PROFICIENCY_LABELS,
  RALLY_SPECS,
  RECOVERY_DURATION_LABELS,
  RECOVERY_LINKED_LABELS,
  RECOVERY_WOUND_NOTES,
  SKILL_LEVEL_LABELS,
  TREATMENT_SPECS,
  applyWound,
  buildDiegeticDifficultyCue,
  buildGmTaskPreset,
  ensureUnarmedWeapon,
  expireActiveEffectsForRecovery,
  formatDefenseConsequence,
  getArmorModifiers,
  getDefenseModifiers,
  getEffectivePoolCost,
  getSkillSteps,
  getSkillTierWarning,
  getWeaponActionReminder,
  getWeaponAttackMode,
  getWeaponAttackModifiers,
  isCharacterDead,
  isSkillRelevantToTask,
  makeId,
  removeWound,
  rollArtifactDepletion,
  rollD6,
  taskTypeToDefenseKind,
} from '../../lib/cypherRules';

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
    majorTaskOffered?: boolean;
  } | null>(null);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);

  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [coopTaskId, setCoopTaskId] = useState<string | null>(null);
  const [coopKind, setCoopKind] = useState<CoopActionKind>('help');
  const [coopActorId, setCoopActorId] = useState<string>('');
  const [coopTrained, setCoopTrained] = useState<boolean>(false);

  const focusedTask =
    pendingTasks.find((t) => t.id === focusedTaskId) ?? pendingTasks[0] ?? null;
  const focusedDefenseKind = focusedTask ? taskTypeToDefenseKind(focusedTask.taskType) : undefined;
  const isAttackTaskFocused =
    focusedTask?.taskType === 'attack' || focusedTask?.taskType === 'object_damage';
  const allies = allCharacters.filter((c) => c.id !== character.id);

  const armorMods = getArmorModifiers(character);
  const dead = isCharacterDead(character.wounds);
  const majorPenalty = character.wounds.major.current;

  const submitCoopAction = (task: GmTask) => {
    if (!onAddCoopAction) return;
    const actor = allies.find((a) => a.id === coopActorId) ?? allies[0];
    const actorName = actor?.name ?? 'Ally';
    const action: CoopAction = {
      id: makeId('coop'),
      kind: coopKind,
      actorPcId: actor?.id ?? 'ally',
      actorName,
      assetGrant: coopKind === 'help' ? (coopTrained ? 2 : 1) : undefined,
      helperTrained: coopKind === 'help' ? coopTrained : undefined,
      timestamp: new Date().toISOString(),
    };
    onAddCoopAction(task.id, action);
    setCoopTaskId(null);
    setCoopTrained(false);
  };

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  // --- Stat Pool Adjusters ---
  const adjustPool = (stat: StatName, delta: number) => {
    const block = character.stats[stat];
    const nextVal = Math.max(0, Math.min(block.maxPool, block.currentPool + delta));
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
    const res = applyWound(character.wounds, severity);
    onUpdate({ ...character, wounds: res.wounds });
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
    if (!spec) return;
    const slot = character.wounds[severity];
    if (slot.current <= 0) return;
    if (character.stats.might.currentPool < spec.mightCost) {
      flashNotice(
        `Need ${spec.mightCost} Might to rally a ${severity} wound (Edge does not reduce this cost).`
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
          currentPool: character.stats.might.currentPool - spec.mightCost,
        },
      },
    });
    const sevLabel = severity.charAt(0).toUpperCase() + severity.slice(1);
    flashNotice(
      `Rallied ${sevLabel} wound (−${spec.mightCost} Might, Edge ignored).`
    );
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'rally',
      label: `Rally ${sevLabel} Wound`,
      stat: 'might',
      poolSpent: spec.mightCost,
      succeeded: true,
      summary: `Removed 1 ${severity} wound for ${spec.mightCost} Might (Edge does not apply)`,
    });
  };

  const handleTreatRoll = (severity: WoundSeverity) => {
    const spec = TREATMENT_SPECS[severity];
    const matchingSkill = character.skills.find((s) =>
      /heal|medic|treat|first aid/i.test(s.name)
    );
    onOpenRoller({
      label: `Treat ${severity.charAt(0).toUpperCase() + severity.slice(1)} Wound (${spec.time})`,
      kind: 'treatment',
      stat: 'intellect',
      baseDifficulty: spec.difficulty,
      skillSteps: matchingSkill ? getSkillSteps(matchingSkill.level) : 0,
      treatmentSeverity: severity,
      situationalNotes: [spec.note, `Time: ${spec.time}`],
    });
  };

  // --- Defense Split Quick Rolls ---
  const handleDefenseRoll = (kind: DefenseKind) => {
    const def = getDefenseModifiers(character, kind);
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
      situationalSteps: def.situationalSteps,
      situationalNotes: def.notes,
      defenseKind: kind,
    });
  };

  // --- Recovery Rolls ---
  const handleUseRecovery = (slot: RecoveryRollSlot) => {
    if (slot.used) return;
    const d6 = rollD6();
    const total = d6 + character.tier + (character.recoveries.bonus || 0);
    const { remaining: remainingEffects, expired } = expireActiveEffectsForRecovery(
      character.activeEffects,
      slot.duration
    );

    const nextSlots = character.recoveries.slots.map((s) =>
      s.id === slot.id ? { ...s, used: true } : s
    );

    let nextWounds = character.wounds;
    let woundSummary: string | undefined;
    let needsOneHourChoice = false;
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
      if (minorCount > 0 || modCount > 0) {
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
      wounds: nextWounds,
      recoveries: { ...character.recoveries, slots: nextSlots },
      activeEffects: remainingEffects,
    });

    const slotLabel = slot.label || RECOVERY_DURATION_LABELS[slot.duration];
    setPendingRecovery({
      slotId: slot.id,
      duration: slot.duration,
      label: slotLabel,
      rolledDie: d6,
      total,
      remaining: total,
      expiredNames: expired.map((e) => e.name),
      woundSummary,
      needsOneHourChoice,
      majorTaskOffered,
    });

    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'recovery',
      label: `Recovery Roll (${slotLabel})`,
      dieLabel: '1d6',
      dieValue: d6,
      summary: `Healed ${total} points (1d6:${d6} + Tier ${character.tier}${character.recoveries.bonus ? ` + ${character.recoveries.bonus}` : ''})${woundSummary ? ` · ${woundSummary}` : ''}${expired.length > 0 ? ` · Ended: ${expired.map((e) => e.name).join(', ')}` : ''}`,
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
    setPendingRecovery({
      ...pendingRecovery,
      needsOneHourChoice: false,
      woundSummary: summary,
    });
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
    if (block.currentPool >= block.maxPool) return;
    onUpdate({
      ...character,
      stats: {
        ...character.stats,
        [stat]: { ...block, currentPool: block.currentPool + 1 },
      },
    });
    setPendingRecovery({
      ...pendingRecovery,
      remaining: pendingRecovery.remaining - 1,
    });
  };

  const handleResetRecoveries = () => {
    onUpdate({
      ...character,
      recoveries: {
        ...character.recoveries,
        slots: character.recoveries.slots.map((s) => ({ ...s, used: false })),
      },
    });
    setPendingRecovery(null);
  };

  // --- Artifacts Depletion Roll ---
  const handleRollDepletion = (artifactId: string) => {
    const art = character.artifacts.find((a) => a.id === artifactId);
    if (!art) return;
    const res = rollArtifactDepletion(art.depletion);

    if (res.depleted) {
      onUpdate({
        ...character,
        artifacts: character.artifacts.map((a) =>
          a.id === artifactId ? { ...a, depleted: true } : a
        ),
      });
      flashNotice(`${art.name} DEPLETED (${res.summary})!`);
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
      succeeded: !res.depleted,
      summary: res.summary,
    });
  };

  // --- Shield Durability Toggle ---
  const cycleShieldStatus = (shieldId: string) => {
    const order: Array<'intact' | 'damaged' | 'broken'> = ['intact', 'damaged', 'broken'];
    onUpdate({
      ...character,
      inventory: {
        ...character.inventory,
        shields: character.inventory.shields.map((s) => {
          if (s.id !== shieldId) return s;
          const next = order[(order.indexOf(s.status) + 1) % order.length];
          return { ...s, status: next };
        }),
      },
    });
  };

  // --- Cypher / Artifact / Gear Removals ---
  const removeCypher = (cypherId: string) => {
    onUpdate({
      ...character,
      cyphers: character.cyphers.filter((c) => c.id !== cypherId),
    });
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

  const currentTierRecord = character.advancement.tierHistory.find(
    (t) => t.tier === character.tier
  ) ?? { tier: character.tier, completedChoices: [] };

  const toggleQuickAdvancement = (type: AdvancementChoiceType) => {
    const existingIdx = currentTierRecord.completedChoices.findIndex(
      (c) => c.type === type
    );
    const hasHistory = character.advancement.tierHistory.some(
      (t) => t.tier === character.tier
    );

    if (existingIdx >= 0) {
      const nextChoices = currentTierRecord.completedChoices.filter(
        (_, i) => i !== existingIdx
      );
      const nextHistory = hasHistory
        ? character.advancement.tierHistory.map((t) =>
            t.tier === character.tier ? { ...t, completedChoices: nextChoices } : t
          )
        : [...character.advancement.tierHistory, { tier: character.tier, completedChoices: nextChoices }];
      onUpdate({
        ...character,
        advancement: { ...character.advancement, tierHistory: nextHistory },
      });
    } else {
      if (character.advancement.xpCurrent < 4) {
        flashNotice('Need 4 XP to purchase an advancement.');
        return;
      }
      const nextChoices = [
        ...currentTierRecord.completedChoices,
        { type, detail: ADVANCEMENT_LABELS[type].short, xpCost: 4 },
      ];
      const nextHistory = hasHistory
        ? character.advancement.tierHistory.map((t) =>
            t.tier === character.tier ? { ...t, completedChoices: nextChoices } : t
          )
        : [...character.advancement.tierHistory, { tier: character.tier, completedChoices: nextChoices }];
      onUpdate({
        ...character,
        advancement: {
          ...character.advancement,
          xpCurrent: character.advancement.xpCurrent - 4,
          tierHistory: nextHistory,
        },
      });
      flashNotice(`Purchased ${ADVANCEMENT_LABELS[type].title} (-4 XP). Apply stat/skill change via Edit.`);
    }
  };

  return (
    <>
      {statusNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[min(calc(100%-2rem),32rem)] px-4 py-2.5 rounded-lg bg-violet-950/90 border border-violet-500/70 text-violet-100 text-xs shadow-lg shadow-black/50 backdrop-blur-sm flex items-center justify-between gap-3"
        >
          <span>{statusNotice}</span>
          <button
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
      {pendingTasks.length > 0 && (
        <div className="rounded-lg border border-amber-500/70 bg-amber-950/25 shadow-[0_0_20px_rgba(245,158,11,0.12)] overflow-hidden">
          <div className="px-3 py-1.5 bg-amber-900/40 border-b border-amber-600/40 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span className="text-[11px] font-bold uppercase tracking-widest text-amber-200">
                Action Required — {pendingTasks.length} Pending GM Task{pendingTasks.length > 1 ? 's' : ''}
              </span>
            </div>
            <span className="text-[10px] text-amber-300/80 hidden sm:inline">
              Highlighted items below match the selected task
            </span>
          </div>
          <div className="divide-y divide-amber-800/30">
            {pendingTasks.map((task) => {
              const isFocused = focusedTask?.id === task.id;
              const isCoopOpen = coopTaskId === task.id;
              const taskStatCfg = STAT_CONFIG[task.stat];
              const modTotal = task.gmModifiers.reduce((sum, m) => sum + m.steps, 0);
              const isDefenseTask = task.taskType.startsWith('defense_');
              const consequence = formatDefenseConsequence(task);
              return (
                <div
                  key={task.id}
                  onClick={() => setFocusedTaskId(task.id)}
                  className={`p-3 space-y-2 transition-colors cursor-pointer ${
                    isFocused ? 'bg-amber-950/35' : 'hover:bg-amber-950/20'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border font-bold ${
                            isDefenseTask
                              ? 'bg-rose-500/20 border-rose-500/60 text-rose-200'
                              : 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                          }`}
                        >
                          {task.isConventionalAttack
                            ? 'Defense: Block or Dodge'
                            : GM_TASK_TYPE_META[task.taskType].label}
                        </span>
                        {task.sourceNpcName && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/70 text-rose-200 font-semibold">
                            from {task.sourceNpcName}
                          </span>
                        )}
                        {!task.isConventionalAttack && (
                          <span
                            className={`text-[10px] uppercase px-1.5 py-0.5 rounded bg-zinc-900 border ${taskStatCfg.border} ${taskStatCfg.color} font-bold`}
                          >
                            {taskStatCfg.label}
                          </span>
                        )}
                        {task.revealTarget ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-950/60 border border-violet-700/60 text-violet-200 font-bold">
                            Diff {task.baseDifficulty} (TN {task.baseDifficulty * 3})
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300">
                            {buildDiegeticDifficultyCue(task.baseDifficulty).split(' — ')[0]}
                          </span>
                        )}
                        {task.isAreaAttack && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-orange-950/60 border border-orange-700/60 text-orange-300">
                            Area{isDefenseTask ? ' (Dodge −1)' : ''}
                          </span>
                        )}
                        {task.defenseAutoHit && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-950/80 border border-red-600/80 text-red-200 font-bold uppercase">
                            Auto-Hit
                          </span>
                        )}
                        {task.defenseUnawareNoEase && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-700/60 text-amber-300">
                            Unaware (no ease)
                          </span>
                        )}
                        {consequence && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-900 border border-rose-800/60 text-rose-300">
                            Fail: {consequence}
                          </span>
                        )}
                        {task.isRetry && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-950/60 border border-red-700/60 text-red-300">
                            Retry (1+ Effort)
                          </span>
                        )}
                        {task.isLuckyShot && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/60 border border-violet-700/60 text-violet-300">
                            Lucky Shot (1 XP)
                          </span>
                        )}
                      </div>
                      {task.title && (
                        <div className="text-sm font-bold text-amber-100">{task.title}</div>
                      )}
                      {task.description &&
                        task.description !== task.title &&
                        task.description !== GM_TASK_TYPE_META[task.taskType].label && (
                          <p className="text-xs text-zinc-200">{task.description}</p>
                        )}
                      {(task.gmModifiers.length > 0 || task.coopActions.length > 0) && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {task.gmModifiers.map((m) => (
                            <span
                              key={m.id}
                              className={`text-[10px] px-1.5 py-0.5 rounded border ${
                                m.steps < 0
                                  ? 'bg-emerald-950/50 border-emerald-800 text-emerald-300'
                                  : 'bg-red-950/50 border-red-800 text-red-300'
                              }`}
                            >
                              {m.label} ({m.steps > 0 ? `+${m.steps}` : m.steps})
                            </span>
                          ))}
                          {modTotal !== 0 && task.revealTarget && (
                            <span className="text-[10px] text-zinc-400 self-center">
                              (adj. Diff {Math.max(0, Math.min(10, task.baseDifficulty + modTotal))})
                            </span>
                          )}
                          {task.coopActions.map((ca) => (
                            <span
                              key={ca.id}
                              className="text-[10px] px-1.5 py-0.5 rounded border bg-sky-950/50 border-sky-700/70 text-sky-200"
                            >
                              {COOP_ACTION_LABELS[ca.kind].label}: {ca.actorName}
                              {ca.kind === 'help' ? ` (+${ca.helperTrained ? 2 : ca.assetGrant ?? 1} asset)` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onAddCoopAction && !task.defenseAutoHit && (
                        <button
                          onClick={() => {
                            if (isCoopOpen) {
                              setCoopTaskId(null);
                            } else {
                              setCoopTaskId(task.id);
                              setCoopActorId(allies[0]?.id ?? '');
                            }
                          }}
                          className="px-2 py-1 rounded border border-sky-700/70 bg-sky-950/40 hover:bg-sky-900/60 text-sky-200 text-[10px] font-bold"
                        >
                          + Co-op
                        </button>
                      )}
                      {task.isConventionalAttack && !task.defenseAutoHit ? (
                        <>
                          <button
                            onClick={() =>
                              onOpenRoller(
                                buildGmTaskPreset(task, character, { defenseKind: 'block' })
                              )
                            }
                            className="px-2.5 py-1 rounded bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold shadow"
                          >
                            Block
                          </button>
                          <button
                            onClick={() =>
                              onOpenRoller(
                                buildGmTaskPreset(task, character, { defenseKind: 'dodge' })
                              )
                            }
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow"
                          >
                            Dodge
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => onOpenRoller(buildGmTaskPreset(task, character))}
                          className={`px-3 py-1 rounded text-white text-xs font-bold shadow ${
                            task.defenseAutoHit
                              ? 'bg-red-700 hover:bg-red-600'
                              : isDefenseTask
                                ? 'bg-rose-600 hover:bg-rose-500'
                                : 'bg-amber-600 hover:bg-amber-500'
                          }`}
                        >
                          {task.defenseAutoHit ? 'Apply Hit' : 'Resolve Roll'}
                        </button>
                      )}
                      {onCancelTask && (
                        <button
                          onClick={() => onCancelTask(task.id)}
                          className="px-1.5 py-1 rounded border border-zinc-700 text-zinc-400 hover:text-red-300 hover:border-red-800 text-[10px]"
                          title="Cancel GM task"
                        >
                          &times;
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Cooperative Action Form */}
                  {isCoopOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="p-2.5 rounded-lg bg-zinc-950/80 border border-sky-800/60 flex flex-wrap items-center gap-2 text-xs"
                    >
                      <select
                        value={coopActorId}
                        onChange={(e) => setCoopActorId(e.target.value)}
                        className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
                      >
                        {allies.length > 0 ? (
                          allies.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))
                        ) : (
                          <option value="ally">Ally</option>
                        )}
                      </select>
                      <select
                        value={coopKind}
                        onChange={(e) => setCoopKind(e.target.value as CoopActionKind)}
                        className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
                      >
                        {(Object.keys(COOP_ACTION_LABELS) as CoopActionKind[]).map((k) => (
                          <option key={k} value={k}>
                            {COOP_ACTION_LABELS[k].label}
                          </option>
                        ))}
                      </select>
                      {coopKind === 'help' && (
                        <label className="flex items-center gap-1 text-[11px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={coopTrained}
                            onChange={(e) => setCoopTrained(e.target.checked)}
                            className="accent-sky-500"
                          />
                          Trained (+2 assets)
                        </label>
                      )}
                      <button
                        onClick={() => submitCoopAction(task)}
                        className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold"
                      >
                        Apply
                      </button>
                      <span className="text-[10px] text-zinc-500 w-full">
                        {COOP_ACTION_LABELS[coopKind].summary}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Top Grid: Stats & Wounds / Defense & Recoveries */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Column 1: Stats, Core Counters, Defense Split */}
        <div className="space-y-4">
          {/* Stats & Pools */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Stats, Pools & Edge
              </h3>
              <span className="text-[10px] text-zinc-500">
                Max Effort: <strong className="text-zinc-200">{character.maxEffort}</strong>
                {majorPenalty > 0 && (
                  <span className="ml-2 text-red-400 font-bold">
                    Major Wounds: −{majorPenalty} step{majorPenalty > 1 ? 's' : ''}
                  </span>
                )}
              </span>
            </div>
            <div className="space-y-2.5">
              {(['might', 'speed', 'intellect'] as StatName[]).map((stat) => {
                const cfg = STAT_CONFIG[stat];
                const block = character.stats[stat];
                const pct =
                  block.maxPool > 0
                    ? Math.min(100, (block.currentPool / block.maxPool) * 100)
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
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-zinc-100">{cfg.label}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                          Edge {block.edge}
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
                        <span className={`min-w-[3.5rem] text-center text-base font-bold ${cfg.color}`}>
                          {block.currentPool}
                          <span className="text-zinc-600 text-xs">/{block.maxPool}</span>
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
                  </div>
                );
              })}
            </div>
          </div>

          {/* Core Counters */}
          <div className="grid grid-cols-4 gap-2">
            <CounterBox label="Tier" value={character.tier} />
            <CounterBox label="Max Effort" value={character.maxEffort} />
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

          {/* Defense Split Quick-Roll Strip */}
          <div>
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">
              Defense Rolls (Split Block / Dodge)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(['block', 'dodge', 'might_endure', 'intellect_resist'] as DefenseKind[]).map(
                (kind) => {
                  const def = getDefenseModifiers(character, kind);
                  const totalMod = def.skillSteps + def.situationalSteps;
                  const isHighlighted = focusedDefenseKind === kind;
                  return (
                    <button
                      key={kind}
                      onClick={() => handleDefenseRoll(kind)}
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
                              ? 'text-emerald-400'
                              : totalMod < 0
                                ? 'text-red-400'
                                : 'text-zinc-400'
                          }
                        >
                          {totalMod > 0 ? `+${totalMod}` : totalMod === 0 ? '±0' : totalMod}
                        </span>
                      </div>
                    </button>
                  );
                }
              )}
            </div>
          </div>
        </div>

        {/* Column 2: Wounds Track & Recoveries */}
        <div className="space-y-4">
          {/* Wounds Track (2026) */}
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Wounds (Overflow: Minor → Moderate → Major)
              </h3>
              <span className="text-[9px] text-zinc-500">1–3 / 4–7 / 8+ dmg</span>
            </div>

            {(['minor', 'moderate', 'major'] as WoundSeverity[]).map((sev) => {
              const slot = character.wounds[sev];
              const spec = TREATMENT_SPECS[sev];
              const rally = RALLY_SPECS[sev];
              const hasWound = slot.current > 0;
              const canAffordRally = rally
                ? character.stats.might.currentPool >= rally.mightCost
                : false;
              const pipActive =
                sev === 'minor'
                  ? 'bg-amber-400 border-amber-300'
                  : sev === 'moderate'
                    ? 'bg-orange-500 border-orange-400'
                    : 'bg-red-600 border-red-400';

              return (
                <div key={sev} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-16 font-bold capitalize text-zinc-200">{sev}</span>
                    <div className="flex gap-1">
                      {Array.from({ length: slot.max }).map((_, i) => (
                        <button
                          key={i}
                          onClick={() =>
                            i < slot.current ? handleRemoveWound(sev) : handleAddWound(sev)
                          }
                          className={`w-4 h-4 rounded-sm border transition-colors ${
                            i < slot.current
                              ? pipActive
                              : 'bg-zinc-900 border-zinc-700 hover:border-zinc-500'
                          }`}
                          title={`${sev} wound slot ${i + 1}`}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] text-zinc-500 tabular-nums">
                      {slot.current}/{slot.max}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {rally && (
                      <button
                        onClick={() => handleRallyWound(sev)}
                        disabled={!hasWound || !canAffordRally}
                        className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-orange-700/60 text-[10px] font-medium text-orange-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        title={`Rally: ${rally.note} (${rally.time})`}
                      >
                        Rally {rally.mightCost}M
                      </button>
                    )}
                    <button
                      onClick={() => handleTreatRoll(sev)}
                      disabled={!hasWound}
                      className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-violet-700/60 text-[10px] font-medium text-violet-300 disabled:opacity-40 disabled:cursor-not-allowed"
                      title={`Treat: Diff ${spec.difficulty} Intellect · ${spec.time}`}
                    >
                      Treat D{spec.difficulty}
                    </button>
                  </div>
                </div>
              );
            })}

          </div>

          {/* Recoveries (any order, 1d6 + Tier + bonus) */}
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Recoveries (1d6 + {character.tier}
                {character.recoveries.bonus ? ` + ${character.recoveries.bonus}` : ''}, Any Order)
              </h3>
              <button
                onClick={handleResetRecoveries}
                className="text-[10px] text-zinc-500 hover:text-emerald-400"
              >
                Reset All
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {character.recoveries.slots.map((slot) => {
                const label = slot.label || RECOVERY_DURATION_LABELS[slot.duration];
                const woundNote = RECOVERY_WOUND_NOTES[slot.duration];
                return (
                  <button
                    key={slot.id}
                    onClick={() => handleUseRecovery(slot)}
                    disabled={slot.used}
                    title={woundNote}
                    className={`p-2 rounded-lg border text-center text-xs transition-all ${
                      slot.used
                        ? 'bg-zinc-900/50 border-zinc-800 text-zinc-600 line-through cursor-not-allowed'
                        : 'bg-zinc-900 border-emerald-700/50 text-emerald-300 hover:bg-emerald-950/40 font-bold'
                    }`}
                  >
                    <div>{label}</div>
                    {slot.used && (
                      <div className="text-[9px] font-normal text-zinc-500">
                        Used
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {pendingRecovery && (
              <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-700/70 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-200">
                    {pendingRecovery.label}: Rolled {pendingRecovery.total}{' '}
                    <span className="text-[10px] text-emerald-400/80 font-normal">
                      (d6:{pendingRecovery.rolledDie} + T{character.tier}
                      {character.recoveries.bonus ? ` + ${character.recoveries.bonus}` : ''})
                    </span>
                  </span>
                  <button
                    onClick={() => setPendingRecovery(null)}
                    className="text-[10px] text-zinc-400 hover:text-white"
                  >
                    Done
                  </button>
                </div>
                {pendingRecovery.woundSummary && (
                  <div className="text-[10px] text-emerald-300 font-medium">
                    Wounds: {pendingRecovery.woundSummary}
                  </div>
                )}
                {pendingRecovery.needsOneHourChoice && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] text-zinc-300">Wound removal choice:</span>
                    <button
                      onClick={() => handleOneHourWoundChoice('moderate')}
                      disabled={character.wounds.moderate.current <= 0}
                      className="px-2 py-0.5 rounded bg-zinc-900 border border-orange-700/60 hover:bg-orange-950/60 text-orange-300 disabled:opacity-40 text-[10px] font-bold"
                    >
                      −1 Moderate ({character.wounds.moderate.current})
                    </button>
                    <button
                      onClick={() => handleOneHourWoundChoice('minor')}
                      disabled={character.wounds.minor.current <= 0}
                      className="px-2 py-0.5 rounded bg-zinc-900 border border-amber-700/60 hover:bg-amber-950/60 text-amber-300 disabled:opacity-40 text-[10px] font-bold"
                    >
                      −All Minor ({character.wounds.minor.current})
                    </button>
                  </div>
                )}
                {pendingRecovery.majorTaskOffered && character.wounds.major.current > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] text-zinc-300">Major wound:</span>
                    <button
                      onClick={handleTenHourMajorTask}
                      className="px-2 py-0.5 rounded bg-zinc-900 border border-red-700/60 hover:bg-red-950/60 text-red-300 text-[10px] font-bold"
                    >
                      Roll D6 Might (−1 Major)
                    </button>
                  </div>
                )}
                {pendingRecovery.expiredNames.length > 0 && (
                  <div className="text-[10px] text-amber-300">
                    Ended effects: {pendingRecovery.expiredNames.join(', ')}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-zinc-300">
                    Left: <strong>{pendingRecovery.remaining}</strong> →
                  </span>
                  {(['might', 'speed', 'intellect'] as StatName[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => allocateRecoveryPoint(s)}
                      disabled={
                        pendingRecovery.remaining <= 0 ||
                        character.stats[s].currentPool >= character.stats[s].maxPool
                      }
                      className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:border-emerald-500 disabled:opacity-40 text-[10px] font-bold"
                    >
                      +1 {STAT_CONFIG[s].label} ({character.stats[s].currentPool}/
                      {character.stats[s].maxPool})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Proficiencies & Skills / Abilities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Skills & Proficiencies */}
        <div className="space-y-3">
          <div>
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
              Proficiencies (&ldquo;Freely Use&rdquo;)
            </h3>
            <div className="flex flex-wrap gap-1">
              {character.proficiencies.map((p) => (
                <span
                  key={p}
                  className="px-2 py-0.5 rounded bg-emerald-950/40 border border-emerald-800/50 text-[10px] text-emerald-300"
                >
                  {PROFICIENCY_LABELS[p] ?? p}
                </span>
              ))}
              {character.proficiencies.length === 0 && (
                <span className="text-xs italic text-zinc-600">None listed.</span>
              )}
            </div>
          </div>

          <div>
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
              Skills (Click to Roll)
            </h3>
            <div className="space-y-1.5">
              {character.skills.map((s) => {
                const warning = getSkillTierWarning(s, character.tier);
                const steps = getSkillSteps(s.level);
                const stat: StatName =
                  s.defaultStat ??
                  (s.specialization?.kind === 'defense'
                    ? s.specialization.target === 'block' ||
                      s.specialization.target === 'might_endure'
                      ? 'might'
                      : s.specialization.target === 'intellect_resist'
                        ? 'intellect'
                        : 'speed'
                    : 'intellect');
                const isRelevant = focusedTask ? isSkillRelevantToTask(s, focusedTask) : false;

                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border transition-all ${
                      isRelevant
                        ? 'bg-amber-950/30 border-amber-400 ring-1 ring-amber-500/40'
                        : 'bg-zinc-950/50 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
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
                    <button
                      onClick={() =>
                        isRelevant && focusedTask
                          ? onOpenRoller(
                              buildGmTaskPreset(focusedTask, character, {
                                label: `${s.name} — ${focusedTask.title ?? focusedTask.description.slice(0, 32)}`,
                                stat,
                                skillSteps: steps,
                              })
                            )
                          : onOpenRoller({
                              label: s.name,
                              kind: s.specialization?.kind === 'attack' ? 'attack' : 'task',
                              stat,
                              baseDifficulty: 3,
                              skillSteps: steps,
                              isAttack: s.specialization?.kind === 'attack',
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
                  </div>
                );
              })}
              {character.skills.length === 0 && (
                <p className="text-zinc-600 italic text-xs">No skills listed.</p>
              )}
            </div>
          </div>
        </div>

        {/* Special Abilities */}
        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
            Special Abilities
          </h3>
          <div className="space-y-2">
            {character.abilities.map((a) => {
              const effectiveCost = a.cost
                ? getEffectivePoolCost(a.cost.amount, 0, character.stats[a.cost.stat].edge)
                : 0;
              return (
                <div
                  key={a.id}
                  className="p-2.5 bg-zinc-950/50 border border-zinc-800 rounded-lg space-y-1"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="font-bold text-xs text-zinc-100">{a.name}</h4>
                      {a.tier && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-zinc-800 text-zinc-400">
                          T{a.tier}
                        </span>
                      )}
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 capitalize">
                        {a.actionType.replace(/_/g, ' ')}
                      </span>
                      {a.duration && a.duration !== 'instant' && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/50 border border-sky-800/50 text-sky-300">
                          {RECOVERY_LINKED_LABELS[a.duration]}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {a.cost && a.cost.amount > 0 && (
                        <span className="text-[10px] bg-zinc-800 border border-zinc-700 px-1.5 py-0.5 rounded text-zinc-300">
                          {a.cost.amount} {a.cost.stat.slice(0, 3).toUpperCase()}
                          {effectiveCost !== a.cost.amount && ` (net ${effectiveCost})`}
                        </span>
                      )}
                      <button
                        onClick={() =>
                          onOpenRoller({
                            label: a.name,
                            kind: 'task',
                            stat: a.cost?.stat ?? 'intellect',
                            baseDifficulty: 3,
                            abilityCost: a.cost?.amount ?? 0,
                            abilityId: a.id,
                          })
                        }
                        className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-violet-600 text-[10px] font-bold text-zinc-200 hover:text-white"
                      >
                        Use / Roll
                      </button>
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
              <p className="text-zinc-600 italic text-xs">No special abilities listed.</p>
            )}
          </div>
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
            {ensureUnarmedWeapon(character.inventory.weapons).map((w) => {
              const mod = getWeaponAttackModifiers(character, w);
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
                      <span className="text-[10px] text-orange-300 font-bold">
                        {mod.totalBaseDamage} dmg
                      </span>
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
              {character.inventory.shields.map((s) => (
                <div
                  key={s.id}
                  className="p-2 rounded bg-zinc-900/70 border border-zinc-800 text-xs flex justify-between items-center gap-2"
                >
                  <div>
                    <div className="font-bold text-zinc-100">{s.name}</div>
                    {s.notes && <div className="text-[10px] text-zinc-500">{s.notes}</div>}
                  </div>
                  <button
                    onClick={() => cycleShieldStatus(s.id)}
                    className={`text-[10px] px-2 py-0.5 rounded border font-bold capitalize ${
                      s.status === 'intact'
                        ? 'bg-emerald-950/40 border-emerald-700 text-emerald-300'
                        : s.status === 'damaged'
                          ? 'bg-amber-950/40 border-amber-700 text-amber-300'
                          : 'bg-red-950/50 border-red-700 text-red-300'
                    }`}
                    title="Click to cycle shield durability (Major wound breaks it)"
                  >
                    {s.status}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Cyphers & Artifacts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
              Cyphers ({character.cyphers.length} / {character.cypherLimit})
            </h3>
            {character.cyphers.length > character.cypherLimit && (
              <span className="text-[9px] text-red-400 font-bold">Over Limit!</span>
            )}
          </div>
          <div className="space-y-2">
            {character.cyphers.map((c) => (
              <div
                key={c.id}
                className="p-2.5 bg-zinc-950/50 border border-zinc-800 rounded-lg space-y-1"
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="font-bold text-xs text-zinc-100">{c.name}</h4>
                    <span className="text-[10px] text-zinc-500">Lvl {c.level}</span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 capitalize">
                      {c.kind}
                    </span>
                    {c.isFantastic && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/60 text-violet-300 border border-violet-800">
                        Fantastic
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => removeCypher(c.id)}
                    className="text-[10px] bg-zinc-800 hover:bg-red-950/60 px-1.5 py-0.5 rounded text-zinc-400 hover:text-red-300"
                  >
                    Use/Discard
                  </button>
                </div>
                {c.form && <div className="text-[10px] text-zinc-500">Form: {c.form}</div>}
                <p className="text-xs text-zinc-400">{c.effect}</p>
              </div>
            ))}
            {character.cyphers.length === 0 && (
              <p className="text-zinc-600 italic text-xs">No cyphers carried.</p>
            )}
          </div>
        </div>

        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
            Artifacts
          </h3>
          <div className="space-y-2">
            {character.artifacts.map((art) => (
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
                    {art.depleted && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-950 text-red-300 font-bold">
                        DEPLETED
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleRollDepletion(art.id)}
                      className="text-[10px] bg-amber-950/50 hover:bg-amber-900/60 border border-amber-800/60 px-1.5 py-0.5 rounded text-amber-300"
                    >
                      Roll Depletion
                    </button>
                    <button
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
              </div>
            ))}
            {character.artifacts.length === 0 && (
              <p className="text-zinc-600 italic text-xs">No artifacts listed.</p>
            )}
          </div>
        </div>
      </div>

      {/* Advancement & Active Effects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
              Tier {character.tier} Advancements (4 XP Each)
            </h3>
            <span className="text-[10px] text-zinc-400">
              {currentTierRecord.completedChoices.length} / 4 complete
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                'increase_capabilities',
                'move_toward_perfection',
                'extra_effort',
                'skill_training',
              ] as AdvancementChoiceType[]
            ).map((type) => {
              const done = currentTierRecord.completedChoices.some((c) => c.type === type);
              return (
                <button
                  key={type}
                  onClick={() => toggleQuickAdvancement(type)}
                  className={`p-2 rounded border text-left text-xs transition-colors ${
                    done
                      ? 'bg-emerald-950/40 border-emerald-700 text-emerald-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-violet-500/60'
                  }`}
                >
                  <div className="font-bold flex items-center justify-between">
                    <span>{ADVANCEMENT_LABELS[type].short}</span>
                    <span>{done ? '✓' : ''}</span>
                  </div>
                  <div className="text-[9px] text-zinc-500">
                    {ADVANCEMENT_LABELS[type].title}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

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

          <div className="text-[10px] text-zinc-400">
            Currency:{' '}
            <strong className="text-zinc-200">
              {character.inventory.currency.amount} {character.inventory.currency.unitName}
            </strong>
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
      </div>

      {/* Followers & Notes */}
      {(character.followers.length > 0 ||
        character.background ||
        character.appearance ||
        character.notes) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {character.followers.length > 0 && (
            <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
              <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Followers
              </h3>
              {character.followers.map((f) => (
                <div
                  key={f.id}
                  className="p-2 rounded bg-zinc-900/70 border border-zinc-800 text-xs"
                >
                  <div className="font-bold text-zinc-100">
                    {f.name} <span className="text-zinc-500 font-normal">Lvl {f.level} · {f.role}</span>
                  </div>
                  {f.notes && <div className="text-[10px] text-zinc-400 mt-0.5">{f.notes}</div>}
                </div>
              ))}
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
      </div>
    </>
  );
}

function CounterBox({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-zinc-950/60 border border-zinc-800 p-2 rounded-lg text-center">
      <p className="text-[9px] text-zinc-500 uppercase tracking-wider">{label}</p>
      <p className="text-base font-bold text-zinc-100 mt-0.5">{value}</p>
    </div>
  );
}
