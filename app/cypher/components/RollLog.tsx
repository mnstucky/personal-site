'use client';

import { DiceRollLogEntry, GmTask } from '../../types/cypher';
import { COOP_ACTION_LABELS, GM_TASK_TYPE_META } from '../../lib/cypherRules';

interface RollLogProps {
  entries: DiceRollLogEntry[];
  pendingTasks?: GmTask[];
  onClear: () => void;
  onSelectTask?: (task: GmTask) => void;
  variant?: 'inline' | 'sidebar';
  onCollapse?: () => void;
}

export function RollLog({
  entries,
  pendingTasks = [],
  onClear,
  onSelectTask,
  variant = 'inline',
  onCollapse,
}: RollLogProps) {
  const isSidebar = variant === 'sidebar';

  if (!isSidebar && entries.length === 0 && pendingTasks.length === 0) return null;

  const pendingTaskIds = new Set(pendingTasks.map((t) => t.id));
  const pendingCount = pendingTasks.length;

  const entryList =
    entries.length === 0 ? (
      <div className="px-3 py-6 text-center text-xs text-zinc-600">
        No game log entries yet.
      </div>
    ) : (
      <div
        className={`divide-y divide-zinc-800/60 overflow-y-auto ${
          isSidebar ? 'flex-1 min-h-0' : 'max-h-64'
        }`}
      >
        {entries.map((entry) => {
          const entryType = entry.entryType ?? 'roll';
          const isTaskPending = !!entry.taskId && pendingTaskIds.has(entry.taskId);
          const matchingTask = entry.taskId
            ? pendingTasks.find((t) => t.id === entry.taskId)
            : undefined;

          if (entryType === 'task_assigned') {
            return (
              <div
                key={entry.id}
                className={`px-3 py-2 flex flex-col gap-1 text-xs ${
                  isTaskPending ? 'bg-amber-950/15' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-1.5 py-0.5 rounded border font-bold text-[10px] shrink-0 uppercase tracking-wider ${
                      isTaskPending
                        ? 'bg-amber-950/70 text-amber-300 border-amber-600/80'
                        : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                    }`}
                  >
                    {isTaskPending ? 'GM Task · Pending' : 'GM Task'}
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
                  <div className="font-bold text-zinc-100">
                    {entry.label}{' '}
                    <span className="text-amber-300/80 font-normal">→ {entry.characterName}</span>
                  </div>
                  <div className="text-[11px] text-zinc-400 break-words">
                    {entry.taskType && (
                      <span className="uppercase text-[10px] text-zinc-500 mr-1">
                        [{GM_TASK_TYPE_META[entry.taskType].short} · {entry.stat ?? '—'}]
                      </span>
                    )}
                    {entry.summary}
                  </div>
                  {matchingTask && onSelectTask && (
                    <button
                      onClick={() => onSelectTask(matchingTask)}
                      className="mt-1 px-2 py-0.5 rounded bg-amber-600/80 hover:bg-amber-500 text-white text-[10px] font-bold"
                    >
                      Open Sheet &amp; Roll
                    </button>
                  )}
                </div>
              </div>
            );
          }

          if (entryType === 'task_cancelled') {
            return (
              <div key={entry.id} className="px-3 py-2 flex flex-col gap-1 text-xs opacity-70">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-900 text-zinc-400 font-bold text-[10px] uppercase tracking-wider">
                    Cancelled
                  </span>
                  <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  {entry.label} · {entry.characterName}
                </div>
              </div>
            );
          }

          if (entryType === 'coop_action') {
            return (
              <div key={entry.id} className="px-3 py-2 flex flex-col gap-1 text-xs bg-sky-950/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-1.5 py-0.5 rounded border border-sky-700/70 bg-sky-950/60 text-sky-300 font-bold text-[10px] uppercase tracking-wider">
                    Co-op · {entry.coopKind ? COOP_ACTION_LABELS[entry.coopKind].label : 'Action'}
                  </span>
                  <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-300 break-words">
                  <strong className="text-sky-200">{entry.characterName}</strong>: {entry.summary}
                </div>
              </div>
            );
          }

          if (entryType === 'gm_intrusion') {
            return (
              <div key={entry.id} className="px-3 py-2 flex flex-col gap-1 text-xs bg-red-950/20">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-1.5 py-0.5 rounded border border-red-700 bg-red-950/70 text-red-300 font-bold text-[10px] uppercase tracking-wider">
                    GM Intrusion
                  </span>
                  <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <div className="font-bold text-red-200">
                  {entry.intrusionTargetName ?? entry.characterName}
                  {entry.intrusionXpAwarded && entry.intrusionXpAwarded > 0 ? (
                    <span className="ml-1.5 text-[10px] font-normal text-amber-300">
                      (+1 XP{entry.intrusionAllyName ? ` & +1 XP to ${entry.intrusionAllyName}` : ''})
                    </span>
                  ) : (
                    <span className="ml-1.5 text-[10px] font-normal text-zinc-400">(0 XP)</span>
                  )}
                </div>
                <div className="text-[11px] text-zinc-300 break-words">{entry.summary}</div>
              </div>
            );
          }

          // Standard Roll Entry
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
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`px-1.5 py-0.5 rounded border font-bold text-[11px] shrink-0 ${badgeColor}`}>
                    {entry.d20 !== undefined
                      ? `d20: ${entry.d20}`
                      : entry.dieLabel
                        ? `${entry.dieLabel}: ${entry.dieValue}`
                        : 'ROLL'}
                  </span>
                  <span className="text-[11px] font-medium text-zinc-300 truncate">
                    {entry.characterName}
                  </span>
                </div>
                <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
              <div className="min-w-0">
                <div className="font-bold text-zinc-100 truncate">{entry.label}</div>
                <div className="text-[11px] text-zinc-400 break-words">
                  {entry.summary}
                  {entry.initiativeTotal !== undefined
                    ? ` · Init Total ${entry.initiativeTotal}`
                    : ''}
                  {entry.isAreaAttack ? ' · Area' : ''}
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
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 truncate flex items-center gap-1.5">
            <span>Game Log ({entries.length})</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[9px] font-bold">
                {pendingCount}
              </span>
            )}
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
                aria-label="Collapse game log sidebar"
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
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 flex items-center gap-1.5">
            <span>Game Log ({entries.length})</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[9px] font-bold">
                {pendingCount} pending
              </span>
            )}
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
