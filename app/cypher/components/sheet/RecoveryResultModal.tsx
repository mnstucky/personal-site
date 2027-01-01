'use client';

import type {
  CypherCharacter,
  RecoveryDuration,
  StatName,
} from '../../../types/cypher';
import type { ComputedSheetModifiers } from '../../../lib/sheetModifiers';
import { STAT_KEYS, STAT_META } from '../../constants';
import { ModalShell } from '../ui/ModalShell';

export interface PendingRecoveryState {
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
}

interface RecoveryResultModalProps {
  character: CypherCharacter;
  sheetMods: ComputedSheetModifiers;
  pendingRecovery: PendingRecoveryState;
  onClose: () => void;
  onOneHourWoundChoice: (choice: 'moderate' | 'minor') => void;
  onTenHourWoundChoice: (choice: 'all' | 'swap_moderate_for_minor') => void;
  onTenHourMajorTask: () => void;
  onResetRecoveries: () => void;
  onRerollRecovery: () => void;
  onAllocatePoint: (stat: StatName) => void;
}

export function RecoveryResultModal({
  character,
  sheetMods,
  pendingRecovery,
  onClose,
  onOneHourWoundChoice,
  onTenHourWoundChoice,
  onTenHourMajorTask,
  onResetRecoveries,
  onRerollRecovery,
  onAllocatePoint,
}: RecoveryResultModalProps) {
  return (
    <ModalShell
      onClose={onClose}
      ariaLabel={`${pendingRecovery.label} recovery roll result`}
    >
      <div className="w-full max-w-md rounded-xl bg-zinc-900 border border-emerald-700/70 shadow-2xl p-4 space-y-3 text-xs">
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
            onClick={onClose}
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
              onClick={() => onOneHourWoundChoice('moderate')}
              disabled={character.wounds.moderate.current <= 0}
              className="px-2 py-1 rounded bg-zinc-950 border border-orange-700/60 hover:bg-orange-950/60 text-orange-300 disabled:opacity-40 text-[10px] font-bold"
            >
              −1 Moderate ({character.wounds.moderate.current})
            </button>
            <button
              onClick={() => onOneHourWoundChoice('minor')}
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
                onClick={() => onTenHourWoundChoice('all')}
                className="px-2 py-1 rounded bg-zinc-950 border border-emerald-700/60 hover:bg-emerald-950/60 text-emerald-300 text-[10px] font-bold"
              >
                Remove All Minor &amp; Mod
              </button>
              <button
                onClick={() => onTenHourWoundChoice('swap_moderate_for_minor')}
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
              onClick={onTenHourMajorTask}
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
              onClick={onResetRecoveries}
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
              onClick={onRerollRecovery}
              disabled={character.advancement.xpCurrent < 1}
              className="px-2.5 py-1 rounded border border-amber-700/70 bg-amber-950/60 hover:bg-amber-900/60 disabled:opacity-35 disabled:cursor-not-allowed text-[10px] font-bold text-amber-200"
              title="Spend 1 XP to reroll 1d6 and keep the higher result"
            >
              Reroll (1 XP)
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {STAT_KEYS.map((s) => (
              <button
                key={s}
                onClick={() => onAllocatePoint(s)}
                disabled={
                  pendingRecovery.remaining <= 0 ||
                  character.stats[s].currentPool >= sheetMods.stats[s].effectiveMaxPool
                }
                className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-emerald-500 disabled:opacity-40 text-[10px] font-bold text-zinc-100"
              >
                <div>+1 {STAT_META[s].label}</div>
                <div className="text-[9px] font-normal text-zinc-400">
                  {character.stats[s].currentPool}/{sheetMods.stats[s].effectiveMaxPool}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
