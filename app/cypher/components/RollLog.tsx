'use client';

import { useEffect, useId, useState } from 'react';
import { DiceRollLogEntry, GmTask } from '../../types/cypher';
import { COOP_ACTION_LABELS, GM_TASK_TYPE_META } from '../../lib/cypherRules';

interface RollLogProps {
  entries: DiceRollLogEntry[];
  pendingTasks?: GmTask[];
  isLoading?: boolean;
  onClear: () => void;
  onAddNote?: (text: string, isPrivate: boolean) => void | Promise<void>;
  onQuickRollD20?: (comment?: string) => void | Promise<void>;
  onSelectTask?: (task: GmTask) => void;
  onCancelTask?: (taskId: string) => void;
  variant?: 'inline' | 'sidebar';
  fullHeight?: boolean;
  onCollapse?: () => void;
}

function formatLogTime(timestamp: string): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function toLocalDateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getTodayLocalDateKey(): string {
  return toLocalDateKey(new Date().toISOString());
}

function getLocalDayBounds(dateKey: string): { from: string; to: string } | null {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [year, month, day] = parts;
  const start = new Date(year, month - 1, day, 0, 0, 0, 0);
  const end = new Date(year, month - 1, day, 23, 59, 59, 999);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return { from: start.toISOString(), to: end.toISOString() };
}

async function fetchArchiveForDay(
  dateKey: string,
  signal?: AbortSignal
): Promise<DiceRollLogEntry[]> {
  const bounds = getLocalDayBounds(dateKey);
  if (!bounds) return [];
  const params = new URLSearchParams({ from: bounds.from, to: bounds.to });
  const res = await fetch(`/api/game-log?${params.toString()}`, {
    cache: 'no-store',
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data)) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Failed to load archive from Firebase.'
    );
  }
  return (data as DiceRollLogEntry[])
    .filter((entry) => toLocalDateKey(entry.timestamp) === dateKey)
    .sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
}

function formatEntryForDownload(entry: DiceRollLogEntry): string {
  const time = formatLogTime(entry.timestamp);
  const entryType = entry.entryType ?? 'roll';
  const privatePrefix = entry.isPrivate ? '[PRIVATE] ' : '';

  if (entryType === 'note') {
    const label = entry.isPrivate ? 'PRIVATE NOTE' : 'NOTE';
    return `[${time}] ${label}\n${entry.summary}`;
  }

  if (entryType === 'task_assigned') {
    const meta = entry.taskType
      ? ` [${GM_TASK_TYPE_META[entry.taskType].short} · ${entry.stat ?? '—'}]`
      : '';
    return `[${time}] ${privatePrefix}GM TASK -> ${entry.characterName}${meta}: ${entry.label}\n${entry.summary}`;
  }

  if (entryType === 'task_cancelled') {
    return `[${time}] ${privatePrefix}TASK CANCELLED: ${entry.label} · ${entry.characterName}`;
  }

  if (entryType === 'coop_action') {
    const kindLabel = entry.coopKind ? COOP_ACTION_LABELS[entry.coopKind].label : 'Action';
    return `[${time}] ${privatePrefix}CO-OP (${kindLabel}) — ${entry.characterName}: ${entry.summary}`;
  }

  if (entryType === 'gm_intrusion') {
    const target = entry.intrusionTargetName ?? entry.characterName;
    const xp =
      entry.intrusionXpAwarded && entry.intrusionXpAwarded > 0
        ? `(+1 XP${entry.intrusionAllyName ? ` & +1 XP to ${entry.intrusionAllyName}` : ''})`
        : '(0 XP)';
    return `[${time}] ${privatePrefix}GM INTRUSION — ${target} ${xp}\n${entry.summary}`;
  }

  if (entryType === 'player_intrusion') {
    return `[${time}] ${privatePrefix}PLAYER INTRUSION — ${entry.characterName} (−1 XP)\n${entry.summary}`;
  }

  if (entryType === 'cypher_used') {
    return `[${time}] ${privatePrefix}CYPHER USED — ${entry.characterName}: ${entry.label}\n${entry.summary}`;
  }

  const rollBadge =
    entry.d20 !== undefined
      ? entry.rawD20 !== undefined
        ? `d20: ${entry.rawD20}->${entry.d20}`
        : `d20: ${entry.d20}`
      : entry.dieLabel
        ? `${entry.dieLabel}: ${entry.dieValue}`
        : 'ROLL';
  const extras: string[] = [];
  if (entry.initiativeTotal !== undefined) extras.push(`Init Total ${entry.initiativeTotal}`);
  if (entry.isAreaAttack) extras.push('Area');
  if (entry.totalDamage !== undefined && entry.succeeded) extras.push(`Dmg ${entry.totalDamage}`);
  if (entry.poolSpent && entry.poolSpent > 0) {
    extras.push(
      entry.poolRefunded
        ? `Refunded ${entry.poolSpent} ${entry.stat ?? ''}`.trim()
        : `-${entry.poolSpent} ${entry.stat ?? ''}`.trim()
    );
  }
  const extraText = extras.length > 0 ? ` · ${extras.join(' · ')}` : '';
  const specialText = entry.special ? ` — ${entry.special}` : '';
  return `[${time}] ${privatePrefix}${rollBadge} — ${entry.characterName}: ${entry.label}\n${entry.summary}${extraText}${specialText}`;
}

interface RollLogEntryRowProps {
  entry: DiceRollLogEntry;
  matchingTask?: GmTask;
  onSelectTask?: (task: GmTask) => void;
  onCancelTask?: (taskId: string) => void;
}

function RollLogEntryRow({
  entry,
  matchingTask,
  onSelectTask,
  onCancelTask,
}: RollLogEntryRowProps) {
  const entryType = entry.entryType ?? 'roll';
  const isTaskPending = !!matchingTask;
  const formattedTime = formatLogTime(entry.timestamp);

  if (entry.isPrivate) {
    return (
      <div className="px-3 py-2 flex flex-col gap-1 text-xs bg-purple-950/15">
        <div className="flex items-center justify-between gap-2">
          <span className="px-1.5 py-0.5 rounded border font-bold text-[10px] shrink-0 uppercase tracking-wider bg-purple-950/70 text-purple-300 border-purple-700/80">
            Private
          </span>
          <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
            {formattedTime}
          </span>
        </div>
        <div className="text-[11px] italic text-zinc-500">
          Private log entry (included in downloads)
        </div>
      </div>
    );
  }

  if (entryType === 'note') {
    return (
      <div className="px-3 py-2 flex flex-col gap-1 text-xs bg-zinc-900/40">
        <div className="flex items-center justify-between gap-2">
          <span className="px-1.5 py-0.5 rounded border font-bold text-[10px] shrink-0 uppercase tracking-wider bg-zinc-800 text-zinc-300 border-zinc-700">
            Note
          </span>
          <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
            {formattedTime}
          </span>
        </div>
        <div className="text-[11px] text-zinc-200 whitespace-pre-wrap break-words">
          {entry.summary}
        </div>
      </div>
    );
  }

  if (entryType === 'task_assigned') {
    const isInitTask = entry.taskType === 'initiative';
    return (
      <div
        className={`px-3 py-2 flex flex-col gap-1 text-xs ${
          isTaskPending
            ? isInitTask
              ? 'bg-sky-950/20'
              : 'bg-amber-950/15'
            : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`px-1.5 py-0.5 rounded border font-bold text-[10px] shrink-0 uppercase tracking-wider ${
              isTaskPending
                ? isInitTask
                  ? 'bg-sky-950/70 text-sky-200 border-sky-500/80'
                  : 'bg-amber-950/70 text-amber-300 border-amber-600/80'
                : isInitTask
                  ? 'bg-sky-950/40 text-sky-300 border-sky-800/70'
                  : 'bg-zinc-800 text-zinc-400 border-zinc-700'
            }`}
          >
            {isInitTask
              ? isTaskPending
                ? 'Initiative · Pending'
                : 'Initiative Request'
              : isTaskPending
                ? 'GM Task · Pending'
                : 'GM Task'}
          </span>
          <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
            {formattedTime}
          </span>
        </div>
        <div className="min-w-0">
          <div className="font-bold text-zinc-100">
            {entry.label}{' '}
            <span className={`${isInitTask ? 'text-sky-300/80' : 'text-amber-300/80'} font-normal`}>
              → {entry.characterName}
            </span>
          </div>
          <div className="text-[11px] text-zinc-400 break-words">
            {entry.taskType && (
              <span className="uppercase text-[10px] text-zinc-500 mr-1">
                [{GM_TASK_TYPE_META[entry.taskType].short} · {entry.stat ?? '—'}]
              </span>
            )}
            {entry.summary}
          </div>
          {matchingTask && (onSelectTask || onCancelTask) && (
            <div className="mt-1 flex items-center gap-1.5">
              {onSelectTask && (
                <button
                  type="button"
                  onClick={() => onSelectTask(matchingTask)}
                  className={`px-2 py-0.5 rounded text-white text-[10px] font-bold ${
                    isInitTask
                      ? 'bg-sky-600/80 hover:bg-sky-500'
                      : 'bg-amber-600/80 hover:bg-amber-500'
                  }`}
                >
                  {isInitTask ? 'Roll Initiative' : 'Open Sheet & Roll'}
                </button>
              )}
              {onCancelTask && (
                <button
                  type="button"
                  onClick={() => onCancelTask(matchingTask.id)}
                  className="px-2 py-0.5 rounded border border-zinc-700 text-zinc-400 hover:text-red-300 hover:border-red-800 text-[10px] font-bold transition-colors"
                  title="Cancel GM task"
                >
                  Cancel
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (entryType === 'task_cancelled') {
    return (
      <div className="px-3 py-2 flex flex-col gap-1 text-xs opacity-70">
        <div className="flex items-center justify-between gap-2">
          <span className="px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-900 text-zinc-400 font-bold text-[10px] uppercase tracking-wider">
            Cancelled
          </span>
          <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
            {formattedTime}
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
      <div className="px-3 py-2 flex flex-col gap-1 text-xs bg-sky-950/10">
        <div className="flex items-center justify-between gap-2">
          <span className="px-1.5 py-0.5 rounded border border-sky-700/70 bg-sky-950/60 text-sky-300 font-bold text-[10px] uppercase tracking-wider">
            Co-op · {entry.coopKind ? COOP_ACTION_LABELS[entry.coopKind].label : 'Action'}
          </span>
          <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
            {formattedTime}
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
      <div className="px-3 py-2 flex flex-col gap-1 text-xs bg-red-950/20">
        <div className="flex items-center justify-between gap-2">
          <span className="px-1.5 py-0.5 rounded border border-red-700 bg-red-950/70 text-red-300 font-bold text-[10px] uppercase tracking-wider">
            GM Intrusion
          </span>
          <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
            {formattedTime}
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

  if (entryType === 'player_intrusion') {
    return (
      <div className="px-3 py-2 flex flex-col gap-1 text-xs bg-amber-950/15">
        <div className="flex items-center justify-between gap-2">
          <span className="px-1.5 py-0.5 rounded border border-amber-600/80 bg-amber-950/60 text-amber-300 font-bold text-[10px] uppercase tracking-wider">
            Player Intrusion
          </span>
          <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
            {formattedTime}
          </span>
        </div>
        <div className="font-bold text-amber-200">
          {entry.characterName}
          <span className="ml-1.5 text-[10px] font-normal text-zinc-400">(−1 XP)</span>
        </div>
        <div className="text-[11px] text-zinc-300 break-words">{entry.summary}</div>
      </div>
    );
  }

  if (entryType === 'cypher_used') {
    return (
      <div className="px-3 py-2 flex flex-col gap-1 text-xs bg-violet-950/15">
        <div className="flex items-center justify-between gap-2">
          <span className="px-1.5 py-0.5 rounded border border-violet-600/80 bg-violet-950/60 text-violet-300 font-bold text-[10px] uppercase tracking-wider">
            Cypher Used
          </span>
          <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
            {formattedTime}
          </span>
        </div>
        <div className="font-bold text-violet-200">
          {entry.label}{' '}
          <span className="text-[10px] font-normal text-zinc-400">· {entry.characterName}</span>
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
    <div className="px-3 py-2 flex flex-col gap-1 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`px-1.5 py-0.5 rounded border font-bold text-[11px] shrink-0 ${badgeColor}`}>
            {entry.d20 !== undefined
              ? entry.rawD20 !== undefined
                ? `d20: ${entry.rawD20}→${entry.d20}`
                : `d20: ${entry.d20}`
              : entry.dieLabel
                ? `${entry.dieLabel}: ${entry.dieValue}`
                : 'ROLL'}
          </span>
          <span className="text-[11px] font-medium text-zinc-300 truncate">
            {entry.characterName}
          </span>
          {entry.initiativeTotal !== undefined && (
            <span className="px-1.5 py-0.5 rounded border border-sky-700/70 bg-sky-950/60 text-sky-200 font-bold text-[10px] shrink-0">
              Init {entry.initiativeTotal}
            </span>
          )}
        </div>
        <span className="text-[10px] text-zinc-600 tabular-nums shrink-0">
          {formattedTime}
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
}

export function RollLog({
  entries,
  pendingTasks = [],
  isLoading = false,
  onClear,
  onAddNote,
  onQuickRollD20,
  onSelectTask,
  onCancelTask,
  variant = 'inline',
  fullHeight = false,
  onCollapse,
}: RollLogProps) {
  const isSidebar = variant === 'sidebar';
  const isExpandedHeight = isSidebar || fullHeight;
  const downloadDateId = useId();
  const [noteText, setNoteText] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [showDownloadPanel, setShowDownloadPanel] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayLocalDateKey);
  const [archiveEntries, setArchiveEntries] = useState<DiceRollLogEntry[] | null>(null);
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const pendingTaskMap = new Map(pendingTasks.map((t) => [t.id, t]));
  const pendingCount = pendingTasks.length;

  useEffect(() => {
    if (!showDownloadPanel || !selectedDate) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    setIsLoadingArchive(true);
    setArchiveError(null);

    fetchArchiveForDay(selectedDate, controller.signal)
      .then((results) => {
        if (cancelled) return;
        setArchiveEntries(results);
      })
      .catch((err) => {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.error('Failed to fetch Firebase archive:', err);
        setArchiveEntries(null);
        setArchiveError(
          err instanceof Error ? err.message : 'Failed to load archive from Firebase.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingArchive(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [showDownloadPanel, selectedDate]);

  const entriesForSelectedDate = archiveEntries ?? [];
  const privateCountForSelectedDate = entriesForSelectedDate.filter(
    (entry) => entry.isPrivate
  ).length;

  const handleDownload = async () => {
    if (!selectedDate || isDownloading) return;
    setIsDownloading(true);
    setArchiveError(null);
    try {
      const freshEntries = await fetchArchiveForDay(selectedDate);
      setArchiveEntries(freshEntries);
      if (freshEntries.length === 0) return;

      const privateCount = freshEntries.filter((entry) => entry.isPrivate).length;
      const header = `Cypher Game Log — ${selectedDate} (${freshEntries.length} entries${
        privateCount > 0 ? `, ${privateCount} private` : ''
      })\n${'='.repeat(64)}\n\n`;
      const body = freshEntries.map(formatEntryForDownload).join('\n\n');
      const blob = new Blob([`${header}${body}\n`], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cypher-game-log-${selectedDate}.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download Firebase archive:', err);
      setArchiveError(
        err instanceof Error ? err.message : 'Failed to download archive from Firebase.'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const submitNote = async (isPrivate: boolean) => {
    const trimmed = noteText.trim();
    if (!trimmed || !onAddNote || isSavingNote) return;
    setNoteText('');
    setIsSavingNote(true);
    try {
      await onAddNote(trimmed, isPrivate);
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleQuickRollD20 = async () => {
    if (!onQuickRollD20 || isSavingNote) return;
    const trimmed = noteText.trim();
    if (trimmed) {
      setNoteText('');
    }
    setIsSavingNote(true);
    try {
      await onQuickRollD20(trimmed || undefined);
    } finally {
      setIsSavingNote(false);
    }
  };

  const downloadPanel = showDownloadPanel && (
    <div className="px-3 py-2 bg-zinc-950/90 border-b border-zinc-800 flex flex-col gap-2 text-[11px] shrink-0">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={downloadDateId}
          className="text-[10px] font-bold uppercase tracking-wider text-zinc-400"
        >
          Download Day
        </label>
        <input
          id={downloadDateId}
          type="date"
          value={selectedDate}
          onChange={(e) => {
            setSelectedDate(e.target.value);
            setArchiveEntries(null);
            setArchiveError(null);
          }}
          className="bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 text-[11px] text-zinc-100 focus:outline-none focus:border-violet-500"
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[10px] ${archiveError ? 'text-red-400' : 'text-zinc-500'}`}
        >
          {archiveError
            ? archiveError
            : !selectedDate
              ? 'Select a date.'
              : isLoadingArchive
                ? 'Checking Firebase archive...'
                : entriesForSelectedDate.length === 0
                  ? 'No archived entries for this day.'
                  : `${entriesForSelectedDate.length} entr${entriesForSelectedDate.length === 1 ? 'y' : 'ies'}${
                      privateCountForSelectedDate > 0
                        ? ` (${privateCountForSelectedDate} private)`
                        : ''
                    }`}
        </span>
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={
            !selectedDate ||
            isLoadingArchive ||
            isDownloading ||
            (!archiveError && entriesForSelectedDate.length === 0)
          }
          className="px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-[10px] font-bold transition-colors shrink-0"
        >
          {isDownloading ? 'Downloading...' : 'Download .txt'}
        </button>
      </div>
    </div>
  );

  const entryList =
    isLoading && entries.length === 0 ? (
      <div
        className={`px-3 py-8 flex items-center justify-center gap-2 text-xs text-zinc-400 ${
          isExpandedHeight ? 'flex-1 min-h-0' : ''
        }`}
      >
        <span
          className="h-3 w-3 rounded-full border-2 border-zinc-600 border-t-violet-400 animate-spin"
          aria-hidden="true"
        />
        <span>Loading game log...</span>
      </div>
    ) : entries.length === 0 ? (
      <div
        className={`px-3 py-6 text-center text-xs text-zinc-600 ${
          isExpandedHeight ? 'flex-1 min-h-0' : ''
        }`}
      >
        No game log entries yet.
      </div>
    ) : (
      <div
        className={`divide-y divide-zinc-800/60 overflow-y-auto ${
          isExpandedHeight ? 'flex-1 min-h-0' : 'max-h-64'
        }`}
      >
        {entries.map((entry) => (
          <RollLogEntryRow
            key={entry.id}
            entry={entry}
            matchingTask={entry.taskId ? pendingTaskMap.get(entry.taskId) : undefined}
            onSelectTask={onSelectTask}
            onCancelTask={onCancelTask}
          />
        ))}
      </div>
    );

  const noteComposer = onAddNote && (
    <div className="p-2.5 bg-zinc-900 border-t border-zinc-800 flex flex-col gap-1.5 shrink-0">
      <textarea
        value={noteText}
        onChange={(e) => setNoteText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            submitNote(false);
          }
        }}
        rows={2}
        placeholder="Add a game log note..."
        className="w-full resize-none rounded-md bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
      />
      <div className="flex items-center justify-end gap-1.5">
        {onQuickRollD20 && (
          <button
            type="button"
            onClick={() => void handleQuickRollD20()}
            disabled={isSavingNote}
            className="mr-auto px-2 py-1 rounded border border-violet-700/70 bg-violet-950/60 hover:bg-violet-900/70 disabled:opacity-40 disabled:cursor-not-allowed text-violet-200 text-[10px] font-bold transition-colors"
            title="Roll a straight d20 and post to the game log (includes any comment in the input)"
          >
            Roll d20
          </button>
        )}
        <button
          type="button"
          onClick={() => submitNote(true)}
          disabled={!noteText.trim() || isSavingNote}
          className="px-2 py-1 rounded border border-purple-700/70 bg-purple-950/60 hover:bg-purple-900/70 disabled:opacity-40 disabled:cursor-not-allowed text-purple-200 text-[10px] font-bold transition-colors"
          title="Save as a private note (stored in Firebase, marked private)"
        >
          Save Private
        </button>
        <button
          type="button"
          onClick={() => submitNote(false)}
          disabled={!noteText.trim() || isSavingNote}
          className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-bold transition-colors"
          title="Post publicly to the game log (Ctrl/Cmd+Enter)"
        >
          Post
        </button>
      </div>
    </div>
  );

  if (isSidebar) {
    return (
      <div className="h-full flex flex-col bg-zinc-900/60 border-l border-zinc-800">
        <div className="px-3 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 truncate flex items-center gap-1.5">
            <span>Game Log ({isLoading ? '…' : entries.length})</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[9px] font-bold">
                {pendingCount}
              </span>
            )}
          </h3>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDownloadPanel((prev) => !prev)}
              className={`text-[10px] transition-colors ${
                showDownloadPanel ? 'text-violet-300' : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Download game log for a selected day"
            >
              Download
            </button>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                Clear
              </button>
            )}
            {onCollapse && (
              <button
                type="button"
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
        {downloadPanel}
        {entryList}
        {noteComposer}
      </div>
    );
  }

  return (
    <div className={fullHeight ? 'w-full h-full flex flex-col' : 'w-full mt-3'}>
      <div
        className={`bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden ${
          fullHeight ? 'flex-1 min-h-0 flex flex-col' : ''
        }`}
      >
        <div className="px-3 py-1.5 bg-zinc-800/70 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 flex items-center gap-1.5">
            <span>Game Log ({isLoading ? '…' : entries.length})</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[9px] font-bold">
                {pendingCount} pending
              </span>
            )}
          </h3>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDownloadPanel((prev) => !prev)}
              className={`text-[10px] transition-colors ${
                showDownloadPanel ? 'text-violet-300' : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Download game log for a selected day"
            >
              Download
            </button>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                Clear Log
              </button>
            )}
          </div>
        </div>
        {downloadPanel}
        {entryList}
        {noteComposer}
      </div>
    </div>
  );
}
