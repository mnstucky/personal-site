'use client';

import { DiceRollLogEntry } from '../../types/cypher';

interface RollLogProps {
  entries: DiceRollLogEntry[];
  onClear: () => void;
}

export function RollLog({ entries, onClear }: RollLogProps) {
  if (entries.length === 0) return null;

  return (
    <div className="max-w-6xl mx-auto px-1 mt-3">
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-3 py-1.5 bg-zinc-800/70 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
            Recent Dice Rolls ({entries.length})
          </h3>
          <button
            onClick={onClear}
            className="text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            Clear Log
          </button>
        </div>
        <div className="divide-y divide-zinc-800/60 max-h-56 overflow-y-auto">
          {entries.map((entry) => {
            const isCritFail = entry.d20 === 1;
            const isCritWin = entry.d20 === 20;
            const badgeColor = isCritFail
              ? 'bg-red-950/60 text-red-300 border-red-800'
              : isCritWin
                ? 'bg-amber-950/50 text-amber-300 border-amber-700'
                : entry.succeeded === true
                  ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800'
                  : entry.succeeded === false
                    ? 'bg-red-950/30 text-red-300 border-red-900'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700';

            return (
              <div
                key={entry.id}
                className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`px-2 py-0.5 rounded border font-bold text-xs ${badgeColor}`}>
                    {entry.d20 !== undefined ? `d20: ${entry.d20}` : entry.dieLabel ? `${entry.dieLabel}: ${entry.dieValue}` : 'ROLL'}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-zinc-100 truncate">
                      {entry.label}{' '}
                      <span className="text-zinc-500 font-normal">· {entry.characterName}</span>
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {entry.summary}
                      {entry.special ? ` — ${entry.special}` : ''}
                      {entry.totalDamage !== undefined && entry.succeeded
                        ? ` · Dmg ${entry.totalDamage}`
                        : ''}
                      {entry.poolSpent && entry.poolSpent > 0
                        ? entry.poolRefunded
                          ? ` · Refunded ${entry.poolSpent} ${entry.stat ?? ''}`
                          : ` · -${entry.poolSpent} ${entry.stat ?? ''}`
                        : ''}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] text-zinc-600 tabular-nums">
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
