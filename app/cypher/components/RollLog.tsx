'use client';

import { DiceRollLogEntry } from '../../types/cypher';

interface RollLogProps {
  entries: DiceRollLogEntry[];
  onClear: () => void;
  variant?: 'inline' | 'sidebar';
  onCollapse?: () => void;
}

export function RollLog({
  entries,
  onClear,
  variant = 'inline',
  onCollapse,
}: RollLogProps) {
  const isSidebar = variant === 'sidebar';

  if (!isSidebar && entries.length === 0) return null;

  const entryList =
    entries.length === 0 ? (
      <div className="px-3 py-6 text-center text-xs text-zinc-600">
        No rolls yet.
      </div>
    ) : (
      <div
        className={`divide-y divide-zinc-800/60 overflow-y-auto ${
          isSidebar ? 'flex-1 min-h-0' : 'max-h-56'
        }`}
      >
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
              className="px-3 py-2 flex flex-col gap-1 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`px-1.5 py-0.5 rounded border font-bold text-[11px] shrink-0 ${badgeColor}`}>
                  {entry.d20 !== undefined
                    ? `d20: ${entry.d20}`
                    : entry.dieLabel
                      ? `${entry.dieLabel}: ${entry.dieValue}`
                      : 'ROLL'}
                </span>
                <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
              <div className="min-w-0">
                <div className="font-bold text-zinc-100 truncate">
                  {entry.label}{' '}
                  <span className="text-zinc-500 font-normal">· {entry.characterName}</span>
                </div>
                <div className="text-[11px] text-zinc-400 break-words">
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
          );
        })}
      </div>
    );

  if (isSidebar) {
    return (
      <div className="h-full flex flex-col bg-zinc-900/60 border-l border-zinc-800">
        <div className="px-3 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 truncate">
            Activity Rolls ({entries.length})
          </h3>
          <div className="flex items-center gap-2 shrink-0">
            {entries.length > 0 && (
              <button
                onClick={onClear}
                className="text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                Clear
              </button>
            )}
            {onCollapse && (
              <button
                onClick={onCollapse}
                className="px-1.5 py-0.5 rounded border border-zinc-800 text-[10px] text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 transition-colors"
                title="Collapse sidebar"
                aria-label="Collapse activity rolls sidebar"
              >
                »
              </button>
            )}
          </div>
        </div>
        {entryList}
      </div>
    );
  }

  return (
    <div className="w-full mt-3">
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-3 py-1.5 bg-zinc-800/70 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
            Activity Rolls ({entries.length})
          </h3>
          <button
            onClick={onClear}
            className="text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            Clear Log
          </button>
        </div>
        {entryList}
      </div>
    </div>
  );
}
