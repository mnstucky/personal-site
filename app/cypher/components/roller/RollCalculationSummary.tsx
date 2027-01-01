'use client';

import type {
  CypherCharacter,
  StatName,
  TaskRollResult,
} from '../../../types/cypher';
import type { ComputedSheetModifiers } from '../../../lib/sheetModifiers';
import { STAT_META } from '../../constants';

interface RollCalculationSummaryProps {
  character: CypherCharacter;
  sheetMods: ComputedSheetModifiers;
  stat: StatName;
  calc: TaskRollResult;
  effectiveStatEdge: number;
  otherStatNetCosts: Array<{ stat: StatName; net: number }>;
  isInitiative: boolean;
  activeMinRoll: { floor: number } | null;
  needsTargetStep: boolean;
  hideTarget: boolean;
  paidEffort: number;
  overMaxEffort: boolean;
  overHardEffortCap: boolean;
  retryNeedsEffort: boolean;
  luckyShotNeedsXp: boolean;
  overPool: boolean;
  overOtherPool?: { stat: StatName; net: number };
}

export function RollCalculationSummary({
  character,
  sheetMods,
  stat,
  calc,
  effectiveStatEdge,
  otherStatNetCosts,
  isInitiative,
  activeMinRoll,
  needsTargetStep,
  hideTarget,
  paidEffort,
  overMaxEffort,
  overHardEffortCap,
  retryNeedsEffort,
  luckyShotNeedsXp,
  overPool,
  overOtherPool,
}: RollCalculationSummaryProps) {
  const statBlock = character.stats[stat];

  return (
    <>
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
    </>
  );
}
