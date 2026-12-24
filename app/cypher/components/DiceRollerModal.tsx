'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  CypherCharacter,
  DiceRollLogEntry,
  DiceRollPreset,
  StatName,
  calculateTaskRoll,
} from '../../types/cypher';
import {
  evaluateD20Outcome,
  getArmorModifiers,
  getEffortCost,
  makeId,
  rollD20,
} from '../../lib/cypherRules';

interface DiceRollerModalProps {
  character: CypherCharacter;
  preset: DiceRollPreset | null;
  onClose: () => void;
  onLogRoll: (entry: DiceRollLogEntry) => void;
  onUpdateCharacter: (updated: CypherCharacter) => void;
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
  onClose,
  onLogRoll,
  onUpdateCharacter,
}: DiceRollerModalProps) {
  const [stat, setStat] = useState<StatName>(preset?.stat ?? 'speed');
  const [label, setLabel] = useState<string>(preset?.label ?? 'Custom Task Roll');
  const [baseDifficulty, setBaseDifficulty] = useState<number>(preset?.baseDifficulty ?? 3);
  const [skillSteps, setSkillSteps] = useState<number>(preset?.skillSteps ?? 0);
  const [assetSteps, setAssetSteps] = useState<number>(preset?.assetSteps ?? 0);
  const [effortLevels, setEffortLevels] = useState<number>(preset?.effortLevels ?? 0);
  const [effortForDamage, setEffortForDamage] = useState<number>(0);
  const [extraSituational, setExtraSituational] = useState<number>(preset?.situationalSteps ?? 0);
  const [abilityCost, setAbilityCost] = useState<number>(preset?.abilityCost ?? 0);
  const [isAttack, setIsAttack] = useState<boolean>(preset?.isAttack ?? false);
  const [weaponBaseDamage, setWeaponBaseDamage] = useState<number>(preset?.weaponBaseDamage ?? 0);
  const [autoSpendPool, setAutoSpendPool] = useState<boolean>(true);
  const [applyActiveEffects, setApplyActiveEffects] = useState<boolean>(true);

  const [lastRoll, setLastRoll] = useState<{
    d20: number;
    succeeded: boolean;
    specialLabel?: string;
    bonusDamage: number;
    totalDamage?: number;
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
  } | null>(null);

  useEffect(() => {
    if (!preset) return;
    setStat(preset.stat);
    setLabel(preset.label);
    setBaseDifficulty(preset.baseDifficulty ?? 3);
    setSkillSteps(preset.skillSteps ?? 0);
    setAssetSteps(preset.assetSteps ?? 0);
    setEffortLevels(preset.effortLevels ?? 0);
    setEffortForDamage(0);
    setExtraSituational(preset.situationalSteps ?? 0);
    setAbilityCost(preset.abilityCost ?? 0);
    setIsAttack(preset.isAttack ?? false);
    setWeaponBaseDamage(preset.weaponBaseDamage ?? 0);
    setLastRoll(null);
  }, [preset]);

  const armorMods = useMemo(() => getArmorModifiers(character), [character]);
  const majorWounds = character.wounds.major.current;

  // Automatic unproficient armor penalty applies to Speed tasks in general (not just Dodge if Dodge is already accounted for)
  const autoArmorSpeedPenalty =
    stat === 'speed' && preset?.defenseKind !== 'dodge' && armorMods.unproficientSpeedPenalty > 0
      ? -armorMods.unproficientSpeedPenalty
      : 0;

  const activeEffectsSteps = useMemo(() => {
    if (!applyActiveEffects) return 0;
    return (character.activeEffects ?? []).reduce(
      (sum, eff) => sum + (eff.stepModifier ?? 0),
      0
    );
  }, [applyActiveEffects, character.activeEffects]);

  const combinedSituational = extraSituational + autoArmorSpeedPenalty + activeEffectsSteps;

  const statBlock = character.stats[stat];

  const calc = useMemo(
    () =>
      calculateTaskRoll({
        baseDifficulty,
        skillSteps,
        assetSteps,
        effortLevels,
        effortForDamageOrOther: effortForDamage,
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
      combinedSituational,
      majorWounds,
      abilityCost,
      statBlock.edge,
    ]
  );

  const totalEffort = effortLevels + effortForDamage;
  const overMaxEffort = totalEffort > character.maxEffort;
  const overPool = calc.poolCostAfterEdge > statBlock.currentPool;

  const executeRoll = (isXpReroll = false) => {
    const d20 = rollD20();
    const outcome = evaluateD20Outcome(d20, calc, isAttack);

    let updatedChar = character;
    let poolSpent = 0;
    let didRefund = false;

    if (isXpReroll) {
      if (character.advancement.xpCurrent < 1) return;
      updatedChar = {
        ...updatedChar,
        advancement: {
          ...updatedChar.advancement,
          xpCurrent: updatedChar.advancement.xpCurrent - 1,
        },
      };
      // Keep prior spend context if any
      poolSpent = lastRoll?.poolSpent ?? 0;
    } else if (autoSpendPool && calc.poolCostAfterEdge > 0 && statBlock.currentPool >= calc.poolCostAfterEdge) {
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

    // Nat 20 automatically refunds pool spent on this task if opted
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

    if (updatedChar !== character) {
      onUpdateCharacter(updatedChar);
    }

    const totalDamage = isAttack
      ? weaponBaseDamage + effortForDamage * 3 + outcome.bonusDamage
      : undefined;

    setLastRoll({
      d20,
      succeeded: outcome.succeeded,
      specialLabel: outcome.specialLabel,
      bonusDamage: outcome.bonusDamage,
      totalDamage,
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
    });

    const outcomeText = calc.autoSuccess
      ? 'Auto-Success (Diff 0)'
      : calc.impossible && d20 !== 1
        ? `Impossible (Diff ${calc.finalDifficulty}, TN ${calc.targetNumber})`
        : outcome.succeeded
          ? `SUCCESS (d20: ${d20} vs TN ${calc.targetNumber})`
          : `FAIL (d20: ${d20} vs TN ${calc.targetNumber})`;

    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: isAttack ? 'attack' : preset?.kind ?? 'task',
      label: isXpReroll ? `${label} (XP Reroll)` : label,
      stat,
      d20,
      baseDifficulty,
      finalDifficulty: calc.finalDifficulty,
      targetNumber: calc.targetNumber,
      netSteps: calc.netSteps,
      succeeded: outcome.succeeded,
      special: outcome.specialLabel,
      bonusDamage: outcome.bonusDamage > 0 ? outcome.bonusDamage : undefined,
      totalDamage,
      poolSpent: isXpReroll ? 0 : poolSpent,
      poolRefunded: didRefund,
      xpReroll: isXpReroll,
      summary: outcomeText,
    });
  };

  if (!preset) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-4 py-3 bg-zinc-800/80 border-b border-zinc-700">
          <div>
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
            className="text-zinc-400 hover:text-white text-xl leading-none px-1"
            aria-label="Close dice roller"
          >
            &times;
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Stat & Attack Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1.5">Stat</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['might', 'speed', 'intellect'] as StatName[]).map((s) => {
                  const meta = STAT_META[s];
                  const active = stat === s;
                  return (
                    <button
                      key={s}
                      onClick={() => setStat(s)}
                      className={`px-2 py-1.5 rounded-lg border text-xs font-bold transition-all ${
                        active
                          ? `${meta.bg} ${meta.ring} ${meta.color}`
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
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1.5">Base Difficulty (0–10)</p>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={baseDifficulty}
                  onChange={(e) => setBaseDifficulty(parseInt(e.target.value, 10))}
                  className="flex-1 accent-violet-500"
                />
                <span className="w-16 text-center px-2 py-1 rounded bg-zinc-950 border border-zinc-700 text-sm font-bold text-violet-300">
                  {baseDifficulty} <span className="text-[10px] text-zinc-500">({baseDifficulty * 3})</span>
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer text-zinc-300">
                  <input
                    type="checkbox"
                    checked={isAttack}
                    onChange={(e) => setIsAttack(e.target.checked)}
                    className="accent-violet-500"
                  />
                  Attack roll
                </label>
                {isAttack && (
                  <label className="flex items-center gap-1.5 text-zinc-400">
                    Base dmg:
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
                Effort (Ease) · Cap {character.maxEffort}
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

          {/* Ability Cost & Extra Effort */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="flex items-center justify-between p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <span className="text-zinc-400">Ability Pool Cost:</span>
              <input
                type="number"
                min={0}
                value={abilityCost}
                onChange={(e) => setAbilityCost(Math.max(0, parseInt(e.target.value || '0', 10)))}
                className="w-16 bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 text-right text-zinc-100"
              />
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <span className="text-zinc-400">
                Extra Effort ({isAttack ? '+3 dmg/lvl' : 'other'}):
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setEffortForDamage(Math.max(0, effortForDamage - 1))}
                  className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="w-6 text-center font-bold">{effortForDamage}</span>
                <button
                  onClick={() => setEffortForDamage(Math.min(character.maxEffort, effortForDamage + 1))}
                  className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 hover:bg-zinc-800"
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
                Automatic Sheet Modifiers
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
              {preset.situationalNotes?.map((note, idx) => (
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
                (!preset.situationalNotes || preset.situationalNotes.length === 0) &&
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
                Final Diff → TN
              </div>
              <div className="text-xl font-bold text-violet-300">
                {calc.finalDifficulty}{' '}
                <span className="text-sm text-zinc-400">
                  {calc.autoSuccess ? '(Auto)' : calc.impossible ? '(TN ' + calc.targetNumber + ' — Imp.)' : `(TN ${calc.targetNumber})`}
                </span>
              </div>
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
                  Effort {totalEffort}: {getEffortCost(totalEffort)} + Ab: {abilityCost}
                </div>
              )}
            </div>
          </div>

          {(overMaxEffort || overPool) && (
            <div className="text-xs px-3 py-1.5 rounded bg-red-950/50 border border-red-900 text-red-300">
              {overMaxEffort && `Total Effort (${totalEffort}) exceeds Max Effort (${character.maxEffort}). `}
              {overPool && `Pool cost (${calc.poolCostAfterEdge}) exceeds remaining ${STAT_META[stat].label} Pool (${statBlock.currentPool}).`}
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
              Auto-deduct Pool cost ({calc.poolCostAfterEdge} {STAT_META[stat].label}) on roll
            </label>
            <div className="flex gap-2">
              <button
                onClick={() => executeRoll(false)}
                className="px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold shadow-lg shadow-violet-900/30 transition-all active:scale-95"
              >
                {calc.autoSuccess ? 'Resolve (Auto-Success)' : 'Roll d20'}
              </button>
            </div>
          </div>

          {/* Roll Result Banner */}
          {lastRoll && (
            <div
              className={`p-4 rounded-xl border transition-all ${
                lastRoll.d20 === 1
                  ? 'bg-red-950/50 border-red-700'
                  : lastRoll.d20 === 20
                    ? 'bg-amber-950/40 border-amber-500'
                    : lastRoll.succeeded
                      ? 'bg-emerald-950/40 border-emerald-600'
                      : 'bg-zinc-950 border-red-800/70'
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-14 h-14 rounded-xl border-2 flex items-center justify-center text-2xl font-extrabold ${
                      lastRoll.d20 === 1
                        ? 'border-red-500 bg-red-900/30 text-red-300'
                        : lastRoll.d20 === 20
                          ? 'border-amber-400 bg-amber-900/30 text-amber-300'
                          : lastRoll.succeeded
                            ? 'border-emerald-500 bg-emerald-900/30 text-emerald-300'
                            : 'border-red-700 bg-zinc-900 text-red-300'
                    }`}
                  >
                    {lastRoll.autoSuccess ? '✓' : lastRoll.d20}
                  </div>
                  <div>
                    <div className="text-base font-bold">
                      {lastRoll.autoSuccess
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
                    <div className="text-xs text-zinc-400">
                      Rolled <strong className="text-zinc-200">{lastRoll.d20}</strong> vs Target Number{' '}
                      <strong className="text-zinc-200">{lastRoll.targetNumber}</strong> (Diff {lastRoll.finalDifficulty})
                    </div>
                    {lastRoll.specialLabel && (
                      <div className="text-xs font-semibold text-amber-300 mt-1">
                        {lastRoll.specialLabel}
                      </div>
                    )}
                    {isAttack && lastRoll.totalDamage !== undefined && lastRoll.succeeded && (
                      <div className="text-xs text-emerald-300 mt-1">
                        Total Attack Damage: <strong>{lastRoll.totalDamage}</strong>
                        {lastRoll.bonusDamage > 0 && ` (includes +${lastRoll.bonusDamage} nat bonus)`}
                      </div>
                    )}
                    {lastRoll.poolSpent > 0 && (
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {lastRoll.poolRefunded
                          ? `Pool refunded (+${lastRoll.poolSpent} ${STAT_META[lastRoll.stat].label}) on Nat 20!`
                          : `Spent ${lastRoll.poolSpent} ${STAT_META[lastRoll.stat].label} Pool.`}
                      </div>
                    )}
                  </div>
                </div>

                {/* XP Reroll */}
                <button
                  onClick={() => executeRoll(true)}
                  disabled={character.advancement.xpCurrent < 1}
                  className="px-3 py-1.5 rounded-lg border border-violet-500/50 bg-violet-500/10 text-violet-200 text-xs font-bold hover:bg-violet-500/20 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                  title="Spend 1 XP to reroll and keep the new result"
                >
                  Reroll (1 XP)
                  <div className="text-[9px] font-normal text-zinc-400">
                    XP: {character.advancement.xpCurrent}
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
