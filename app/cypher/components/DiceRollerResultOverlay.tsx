'use client';

import {
  CypherCharacter,
  DefenseKind,
  GmTask,
  NpcTarget,
  ShieldItem,
  StatName,
  WoundSeverity,
  WoundTrack,
} from '../../types/cypher';
import {
  COMBAT_MAJOR_EFFECT_EXAMPLES,
  COMBAT_MINOR_EFFECT_EXAMPLES,
  applyDamageToTarget,
  applyPoolDamageOverflow,
  applyWound,
  applyWoundToShield,
  getShieldMaxWounds,
  reduceWoundSeverity,
} from '../../lib/cypherRules';

export interface DiceRollOutcomeState {
  d20: number;
  rawD20?: number;
  minRollFloor?: number;
  minRollSource?: string;
  succeeded: boolean;
  specialLabel?: string;
  bonusDamage: number;
  baseDamagePart: number;
  effortDamagePart: number;
  effortForDamageUsed: number;
  effortForEffectUsed?: number;
  areaAttackUsed: boolean;
  totalDamage?: number;
  minorEffect: boolean;
  majorEffect: boolean;
  initiativeTotal?: number;
  gmIntrusion: boolean;
  refundPool: boolean;
  poolSpent: number;
  otherPoolsSpent?: Array<{ stat: StatName; amount: number }>;
  otherPoolRefundSummary?: string;
  poolRefunded: boolean;
  stat: StatName;
  targetNumber: number;
  finalDifficulty: number;
  netSteps: number;
  autoSuccess: boolean;
  impossible: boolean;
  isXpReroll: boolean;
  rerollComparisonNote?: string;
  isAutoHit?: boolean;
  defenseKind?: DefenseKind;
  autoAppliedWound?: boolean;
  preRollWounds?: CypherCharacter['wounds'];
}

interface DiceRollerResultOverlayProps {
  character: CypherCharacter;
  effectiveWoundTrack: WoundTrack;
  lastRoll: DiceRollOutcomeState;
  gmTask?: GmTask;
  isAttack: boolean;
  isDefenseRoll: boolean;
  activeDefenseKind?: DefenseKind;
  hideTarget: boolean;
  selectedTarget: NpcTarget | null;
  equippedShield: ShieldItem | null;
  chosenNaturalMode: 'damage' | 'effect';
  ignoreTargetArmor: boolean;
  damageApplied: boolean;
  consequenceApplied: string | null;
  statLabelMap: Record<StatName, string>;
  ignoresMinorWoundsSources?: string[];
  onChangeNaturalMode: (mode: 'damage' | 'effect') => void;
  onChangeIgnoreTargetArmor: (checked: boolean) => void;
  onMarkDamageApplied: () => void;
  onSetConsequenceApplied: (message: string) => void;
  onUpdateTarget?: (updated: NpcTarget) => void;
  onUpdateCharacter: (updated: CypherCharacter) => void;
  onXpReroll: () => void;
  onClose: () => void;
}

export function DiceRollerResultOverlay({
  character,
  effectiveWoundTrack,
  lastRoll,
  gmTask,
  isAttack,
  isDefenseRoll,
  activeDefenseKind,
  hideTarget,
  selectedTarget,
  equippedShield,
  chosenNaturalMode,
  ignoreTargetArmor,
  damageApplied,
  consequenceApplied,
  statLabelMap,
  ignoresMinorWoundsSources,
  onChangeNaturalMode,
  onChangeIgnoreTargetArmor,
  onMarkDamageApplied,
  onSetConsequenceApplied,
  onUpdateTarget,
  onUpdateCharacter,
  onXpReroll,
  onClose,
}: DiceRollerResultOverlayProps) {
  return (
    <div
      className="absolute inset-0 z-10 flex items-center justify-center bg-zinc-950/85 backdrop-blur-sm p-6 rounded-xl"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md p-5 rounded-xl border shadow-2xl transition-all ${
          lastRoll.d20 === 1 && !lastRoll.autoSuccess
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
          <div className="flex items-center gap-3 w-full min-w-0">
            <div
              className={`w-14 h-14 shrink-0 rounded-xl border-2 flex items-center justify-center text-2xl font-extrabold ${
                lastRoll.d20 === 1 && !lastRoll.autoSuccess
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
            <div className="min-w-0 flex-1">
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
              {lastRoll.rerollComparisonNote && (
                <div className="text-[11px] font-medium text-violet-300 mt-0.5">
                  {lastRoll.rerollComparisonNote}
                </div>
              )}
              {!lastRoll.isAutoHit && !lastRoll.autoSuccess && (
                <div className="text-xs text-zinc-400">
                  {lastRoll.rawD20 !== undefined ? (
                    <>
                      Rolled <span className="line-through text-zinc-500">{lastRoll.rawD20}</span> →{' '}
                      <strong className="text-sky-200">{lastRoll.d20}</strong>
                      {lastRoll.minRollSource && (
                        <span className="text-sky-300/90"> ({lastRoll.minRollSource})</span>
                      )}
                    </>
                  ) : (
                    <>
                      Rolled <strong className="text-zinc-200">{lastRoll.d20}</strong>
                    </>
                  )}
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
                  {lastRoll.netSteps > 0
                    ? `(d20 + 3×${lastRoll.netSteps} ease)`
                    : lastRoll.netSteps < 0
                      ? `(d20 − 3×${Math.abs(lastRoll.netSteps)} hinder)`
                      : '(d20)'}
                </div>
              )}
              {lastRoll.effortForEffectUsed !== undefined && lastRoll.effortForEffectUsed > 0 && (
                <div className="text-[11px] font-semibold text-violet-300 mt-0.5">
                  Effort applied to Ability Effect: <strong>{lastRoll.effortForEffectUsed}</strong> level{lastRoll.effortForEffectUsed > 1 ? 's' : ''}
                </div>
              )}
              {lastRoll.specialLabel && (
                <div className="text-xs font-semibold text-amber-300 mt-1">
                  {lastRoll.specialLabel}
                </div>
              )}
              {isAttack && lastRoll.totalDamage !== undefined && lastRoll.succeeded && (
                <AttackDamageResult
                  lastRoll={lastRoll}
                  selectedTarget={selectedTarget}
                  chosenNaturalMode={chosenNaturalMode}
                  ignoreTargetArmor={ignoreTargetArmor}
                  damageApplied={damageApplied}
                  onChangeNaturalMode={onChangeNaturalMode}
                  onChangeIgnoreTargetArmor={onChangeIgnoreTargetArmor}
                  onMarkDamageApplied={onMarkDamageApplied}
                  onUpdateTarget={onUpdateTarget}
                />
              )}
              {isDefenseRoll && (
                <DefenseOutcomeResult
                  character={character}
                  effectiveWoundTrack={effectiveWoundTrack}
                  lastRoll={lastRoll}
                  gmTask={gmTask}
                  activeDefenseKind={activeDefenseKind}
                  equippedShield={equippedShield}
                  consequenceApplied={consequenceApplied}
                  ignoresMinorWoundsSources={ignoresMinorWoundsSources}
                  onSetConsequenceApplied={onSetConsequenceApplied}
                  onUpdateCharacter={onUpdateCharacter}
                />
              )}
              {(lastRoll.poolSpent > 0 || lastRoll.otherPoolRefundSummary) && (
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {lastRoll.poolRefunded ? (
                    <>
                      Pool refunded on Nat 20!{' '}
                      {lastRoll.poolSpent > 0 && `(+${lastRoll.poolSpent} ${statLabelMap[lastRoll.stat]})`}
                      {lastRoll.otherPoolRefundSummary && ` ${lastRoll.otherPoolRefundSummary}`}
                    </>
                  ) : isAttack && !lastRoll.succeeded && lastRoll.effortForDamageUsed > 0 ? (
                    `Spent ${lastRoll.poolSpent} ${statLabelMap[lastRoll.stat]} Pool (still spent on a miss — no damage dealt).`
                  ) : (
                    `Spent ${lastRoll.poolSpent} ${statLabelMap[lastRoll.stat]} Pool.`
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-zinc-800/80">
          <span className="text-[11px] text-zinc-500">Click outside to close</span>
          {!lastRoll.autoSuccess && !lastRoll.isAutoHit && (
            <button
              type="button"
              onClick={onXpReroll}
              disabled={character.advancement.xpCurrent < 1}
              className="px-3 py-1.5 rounded-lg border border-violet-500/50 bg-violet-500/10 text-violet-200 text-xs font-bold hover:bg-violet-500/20 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              title="Spend 1 XP to reroll and keep the better result"
            >
              Reroll (1 XP · {character.advancement.xpCurrent} left)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface AttackDamageResultProps {
  lastRoll: DiceRollOutcomeState;
  selectedTarget: NpcTarget | null;
  chosenNaturalMode: 'damage' | 'effect';
  ignoreTargetArmor: boolean;
  damageApplied: boolean;
  onChangeNaturalMode: (mode: 'damage' | 'effect') => void;
  onChangeIgnoreTargetArmor: (checked: boolean) => void;
  onMarkDamageApplied: () => void;
  onUpdateTarget?: (updated: NpcTarget) => void;
}

function AttackDamageResult({
  lastRoll,
  selectedTarget,
  chosenNaturalMode,
  ignoreTargetArmor,
  damageApplied,
  onChangeNaturalMode,
  onChangeIgnoreTargetArmor,
  onMarkDamageApplied,
  onUpdateTarget,
}: AttackDamageResultProps) {
  const hasNatChoice = lastRoll.minorEffect || lastRoll.majorEffect;
  const natBonusUsed =
    hasNatChoice && chosenNaturalMode === 'effect' ? 0 : lastRoll.bonusDamage;
  const effectiveDamage =
    lastRoll.baseDamagePart + lastRoll.effortDamagePart + natBonusUsed;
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
              onClick={() => onChangeNaturalMode('damage')}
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
              onClick={() => onChangeNaturalMode('effect')}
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
        <div className="text-[10px] text-zinc-400">{breakdownParts.join(' + ')}</div>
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
                onChange={(e) => onChangeIgnoreTargetArmor(e.target.checked)}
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
                onMarkDamageApplied();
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
}

interface DefenseOutcomeResultProps {
  character: CypherCharacter;
  effectiveWoundTrack: WoundTrack;
  lastRoll: DiceRollOutcomeState;
  gmTask?: GmTask;
  activeDefenseKind?: DefenseKind;
  equippedShield: ShieldItem | null;
  consequenceApplied: string | null;
  ignoresMinorWoundsSources?: string[];
  onSetConsequenceApplied: (message: string) => void;
  onUpdateCharacter: (updated: CypherCharacter) => void;
}

function DefenseOutcomeResult({
  character,
  effectiveWoundTrack,
  lastRoll,
  gmTask,
  activeDefenseKind,
  equippedShield,
  consequenceApplied,
  ignoresMinorWoundsSources,
  onSetConsequenceApplied,
  onUpdateCharacter,
}: DefenseOutcomeResultProps) {
  const defKind = lastRoll.defenseKind ?? activeDefenseKind;
  const woundSev =
    gmTask?.defenseDamageKind === 'wound' ? gmTask.defenseWoundSeverity : undefined;
  const poolStat =
    gmTask?.defenseDamageKind === 'pool' ? gmTask.defensePoolStat : undefined;
  const poolAmt =
    gmTask?.defenseDamageKind === 'pool' ? gmTask.defensePoolAmount : undefined;
  const specialText = gmTask?.defenseSpecialEffect;

  const applyWoundToPc = (sev: WoundSeverity, prefix = 'Applied') => {
    if (sev === 'minor' && ignoresMinorWoundsSources && ignoresMinorWoundsSources.length > 0) {
      onSetConsequenceApplied(
        `Minor wound ignored (${ignoresMinorWoundsSources.join(', ')}).`
      );
      return;
    }
    const trackForRoll: WoundTrack = {
      ...effectiveWoundTrack,
      minor: { ...effectiveWoundTrack.minor, current: character.wounds.minor.current },
      moderate: { ...effectiveWoundTrack.moderate, current: character.wounds.moderate.current },
      major: { ...effectiveWoundTrack.major, current: character.wounds.major.current },
    };
    const res = applyWound(trackForRoll, sev);
    onUpdateCharacter({
      ...character,
      wounds: {
        ...character.wounds,
        minor: { ...character.wounds.minor, current: res.wounds.minor.current },
        moderate: { ...character.wounds.moderate, current: res.wounds.moderate.current },
        major: { ...character.wounds.major, current: res.wounds.major.current },
      },
    });
    const cap = sev.charAt(0).toUpperCase() + sev.slice(1);
    const overflow =
      res.appliedChain.length > 0 && res.appliedChain[0] !== sev
        ? ` (overflowed to ${res.appliedChain[0].toUpperCase()})`
        : '';
    onSetConsequenceApplied(
      res.died
        ? `${prefix} ${cap} wound${overflow} — DEAD (last Major slot filled).`
        : `${prefix} ${cap} wound${overflow}.`
    );
  };

  const applyWoundToEquippedShield = (sev: WoundSeverity) => {
    if (!equippedShield) return;
    const res = applyWoundToShield(equippedShield, sev, getShieldMaxWounds(character));
    onUpdateCharacter({
      ...character,
      inventory: {
        ...character.inventory,
        shields: character.inventory.shields.map((s) =>
          s.id === equippedShield.id ? res.shield : s
        ),
      },
    });
    const cap = sev.charAt(0).toUpperCase() + sev.slice(1);
    const overflow =
      res.appliedChain.length > 0 && res.appliedChain[0] !== sev
        ? ` (overflowed to ${res.appliedChain[0].toUpperCase()})`
        : '';
    onSetConsequenceApplied(
      res.broken
        ? `${equippedShield.name} took ${cap} wound${overflow} — BROKEN!`
        : `${equippedShield.name} absorbed ${cap} wound${overflow}.`
    );
  };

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
                Instead of reducing severity, you may direct the wound to{' '}
                <strong className="text-zinc-200">{equippedShield.name}</strong>.
              </>
            )}
          </p>
          {consequenceApplied ? (
            <div className="text-emerald-300 font-semibold">{consequenceApplied}</div>
          ) : (
            (reduced || (equippedShield && woundSev)) && (
              <div className="flex flex-wrap gap-1.5">
                {reduced && (
                  <button
                    type="button"
                    onClick={() => applyWoundToPc(reduced, 'Applied reduced')}
                    className="flex-1 py-1 px-2 rounded bg-amber-600/90 hover:bg-amber-500 text-white text-[11px] font-bold transition-colors capitalize"
                  >
                    Apply Reduced {reduced} Wound
                  </button>
                )}
                {equippedShield && woundSev && (
                  <button
                    type="button"
                    onClick={() => applyWoundToEquippedShield(woundSev)}
                    className="flex-1 py-1 px-2 rounded bg-sky-700/90 hover:bg-sky-600 text-white text-[11px] font-bold transition-colors capitalize"
                  >
                    Send {woundSev} to Shield
                  </button>
                )}
              </div>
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
        <div className="text-amber-300 font-semibold">{consequenceApplied}</div>
      ) : woundSev ? (
        <button
          type="button"
          onClick={() => applyWoundToPc(woundSev)}
          className="w-full py-1 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-bold transition-colors capitalize"
        >
          Apply {woundSev} Wound to {character.name}
        </button>
      ) : poolStat && poolAmt ? (
        <button
          type="button"
          onClick={() => {
            const trackForRoll: WoundTrack = {
              ...effectiveWoundTrack,
              minor: { ...effectiveWoundTrack.minor, current: character.wounds.minor.current },
              moderate: {
                ...effectiveWoundTrack.moderate,
                current: character.wounds.moderate.current,
              },
              major: { ...effectiveWoundTrack.major, current: character.wounds.major.current },
            };
            const res = applyPoolDamageOverflow(
              character.stats,
              trackForRoll,
              poolStat,
              poolAmt
            );
            onUpdateCharacter({
              ...character,
              stats: res.stats,
              wounds: {
                ...character.wounds,
                minor: { ...character.wounds.minor, current: res.wounds.minor.current },
                moderate: { ...character.wounds.moderate, current: res.wounds.moderate.current },
                major: { ...character.wounds.major, current: res.wounds.major.current },
              },
            });
            const statCap = poolStat.charAt(0).toUpperCase() + poolStat.slice(1);
            onSetConsequenceApplied(
              res.overflowDamage > 0 && res.woundSeverity
                ? `Applied ${poolAmt} ${statCap} dmg (overflow → ${res.woundSeverity} wound${res.died ? ' — DEAD' : ''}).`
                : `Applied ${poolAmt} ${statCap} Pool damage.`
            );
          }}
          className="w-full py-1 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-bold transition-colors"
        >
          Apply {poolAmt} {poolStat.charAt(0).toUpperCase() + poolStat.slice(1)} Damage
        </button>
      ) : null}
    </div>
  );
}
