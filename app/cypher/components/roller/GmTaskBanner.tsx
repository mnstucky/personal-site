'use client';

import type { DefenseKind, GmTask } from '../../../types/cypher';
import {
  GM_TASK_TYPE_META,
  formatDefenseConsequence,
} from '../../../lib/cypherRules';

interface GmTaskBannerProps {
  gmTask?: GmTask;
  isInitiative: boolean;
  isAreaAttack: boolean;
  isDefenseRoll: boolean;
  isAutoHit: boolean;
  isRetry: boolean;
  isLuckyShot: boolean;
  unawareNoEaseActive: boolean;
  allowUnawareEase: boolean;
  onAllowUnawareEaseChange: (checked: boolean) => void;
  activeMinRoll: { floor: number } | null;
  activeDefenseKind?: DefenseKind;
  onSwitchConventionalDefense: (nextKind: DefenseKind) => void;
  isGuarding: boolean;
  onGuardingChange: (checked: boolean) => void;
}

export function GmTaskBanner({
  gmTask,
  isInitiative,
  isAreaAttack,
  isDefenseRoll,
  isAutoHit,
  isRetry,
  isLuckyShot,
  unawareNoEaseActive,
  allowUnawareEase,
  onAllowUnawareEaseChange,
  activeMinRoll,
  activeDefenseKind,
  onSwitchConventionalDefense,
  isGuarding,
  onGuardingChange,
}: GmTaskBannerProps) {
  return (
    <>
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
                onChange={(e) => onAllowUnawareEaseChange(e.target.checked)}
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
                onClick={() => onSwitchConventionalDefense('block')}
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
                onClick={() => onSwitchConventionalDefense('dodge')}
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
              onChange={(e) => onGuardingChange(e.target.checked)}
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
    </>
  );
}
