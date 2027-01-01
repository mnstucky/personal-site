'use client';

import { useState } from 'react';
import {
  CoopAction,
  CoopActionKind,
  CypherCharacter,
  DiceRollPreset,
  GmTask,
} from '../../../types/cypher';
import {
  COOP_ACTION_LABELS,
  GM_TASK_TYPE_META,
  buildDiegeticDifficultyCue,
  buildGmTaskPreset,
  formatDefenseConsequence,
  formatEaseStepDelta,
  gmModifierToEaseSteps,
  makeId,
} from '../../../lib/cypherRules';
import { getInitiativeSummary } from '../../../lib/enablerModifiers';
import type { ComputedSheetModifiers } from '../../../lib/sheetModifiers';

import { STAT_META } from '../../constants';

interface PendingGmTasksPanelProps {
  character: CypherCharacter;
  sheetMods?: ComputedSheetModifiers;
  allCharacters?: CypherCharacter[];
  pendingTasks: GmTask[];
  focusedTask: GmTask | null;
  onSelectFocusedTask: (taskId: string) => void;
  onOpenRoller: (preset: DiceRollPreset) => void;
  onAddCoopAction?: (taskId: string, action: CoopAction) => void;
  onCancelTask?: (taskId: string) => void;
}

export function PendingGmTasksPanel({
  character,
  sheetMods,
  allCharacters = [],
  pendingTasks,
  focusedTask,
  onSelectFocusedTask,
  onOpenRoller,
  onAddCoopAction,
  onCancelTask,
}: PendingGmTasksPanelProps) {
  const [coopTaskId, setCoopTaskId] = useState<string | null>(null);
  const [coopKind, setCoopKind] = useState<CoopActionKind>('help');
  const [coopActorId, setCoopActorId] = useState<string>('');
  const [coopTrained, setCoopTrained] = useState<boolean>(false);
  const [coopNote, setCoopNote] = useState<string>('');

  if (pendingTasks.length === 0) return null;

  const helperOptions = allCharacters.filter((c) => c.id !== character.id);

  const openCoopComposer = (taskId: string) => {
    if (coopTaskId === taskId) {
      setCoopTaskId(null);
      return;
    }
    setCoopTaskId(taskId);
    setCoopKind('help');
    setCoopActorId(helperOptions[0]?.id ?? '');
    setCoopTrained(false);
    setCoopNote('');
  };

  const submitCoopAction = (task: GmTask) => {
    if (!onAddCoopAction) return;
    const actor =
      helperOptions.find((c) => c.id === coopActorId) ??
      allCharacters.find((c) => c.id === coopActorId);
    const actorName = actor?.name ?? (coopActorId.trim() || 'Ally');
    const action: CoopAction = {
      id: makeId('coop'),
      kind: coopKind,
      actorPcId: actor?.id ?? 'ally',
      actorName,
      ...(coopKind === 'help'
        ? { helperTrained: coopTrained, assetGrant: coopTrained ? 2 : 1 }
        : {}),
      ...(coopNote.trim() ? { note: coopNote.trim() } : {}),
      timestamp: new Date().toISOString(),
    };
    onAddCoopAction(task.id, action);
    setCoopTaskId(null);
    setCoopNote('');
  };

  const hasInitiativeTask = pendingTasks.some((t) => t.taskType === 'initiative');
  const initiativeSummary = hasInitiativeTask
    ? getInitiativeSummary(character, sheetMods)
    : null;

  return (
    <div className="rounded-lg border border-amber-500/70 bg-amber-950/25 shadow-[0_0_20px_rgba(245,158,11,0.12)] overflow-hidden">
      <div className="px-3 py-1.5 bg-amber-900/40 border-b border-amber-600/40 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          <span className="text-[11px] font-bold uppercase tracking-widest text-amber-200">
            Action Required — {pendingTasks.length} Pending GM Task
            {pendingTasks.length > 1 ? 's' : ''}
          </span>
        </div>
        <span className="text-[10px] text-amber-300/80 hidden sm:inline">
          Highlighted items below match the selected task
        </span>
      </div>
      <div className="divide-y divide-amber-800/30">
        {pendingTasks.map((task) => {
          const isFocused = focusedTask?.id === task.id;
          const taskStatCfg = STAT_META[task.stat];
          const modTotal = task.gmModifiers.reduce((sum, m) => sum + m.steps, 0);
          const isDefenseTask = task.taskType.startsWith('defense_');
          const isInitiativeTask = task.taskType === 'initiative';
          const consequence = formatDefenseConsequence(task);
          const coopOpen = coopTaskId === task.id;
          return (
            <div
              key={task.id}
              onClick={() => onSelectFocusedTask(task.id)}
              className={`p-3 space-y-2 transition-colors cursor-pointer ${
                isFocused
                  ? isInitiativeTask
                    ? 'bg-sky-950/35'
                    : 'bg-amber-950/35'
                  : isInitiativeTask
                    ? 'hover:bg-sky-950/20'
                    : 'hover:bg-amber-950/20'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border font-bold ${
                        isDefenseTask
                          ? 'bg-rose-500/20 border-rose-500/60 text-rose-200'
                          : isInitiativeTask
                            ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                            : 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                      }`}
                    >
                      {task.isConventionalAttack
                        ? 'Defense: Block or Dodge'
                        : GM_TASK_TYPE_META[task.taskType].label}
                    </span>
                    {task.sourceNpcName && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                          isInitiativeTask
                            ? 'bg-sky-950/60 border-sky-800/70 text-sky-200'
                            : 'bg-rose-950/60 border-rose-800/70 text-rose-200'
                        }`}
                      >
                        {isInitiativeTask ? 'vs' : 'from'} {task.sourceNpcName}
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
                    <div
                      className={`text-sm font-bold ${
                        isInitiativeTask ? 'text-sky-100' : 'text-amber-100'
                      }`}
                    >
                      {task.title}
                    </div>
                  )}
                  {task.description &&
                    task.description !== task.title &&
                    task.description !== GM_TASK_TYPE_META[task.taskType].label && (
                      <p className="text-xs text-zinc-200">{task.description}</p>
                    )}
                  {isInitiativeTask &&
                    initiativeSummary &&
                    (initiativeSummary.sources.length > 0 ||
                      initiativeSummary.optionalSources.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${
                            initiativeSummary.netAutoSteps > 0
                              ? 'bg-emerald-950/50 border-emerald-700/70 text-emerald-200'
                              : initiativeSummary.netAutoSteps < 0
                                ? 'bg-red-950/50 border-red-800/70 text-red-200'
                                : 'bg-sky-950/50 border-sky-700/60 text-sky-200'
                          }`}
                        >
                          Linked Init:{' '}
                          {initiativeSummary.netAutoSteps > 0
                            ? `+${initiativeSummary.netAutoSteps}`
                            : initiativeSummary.netAutoSteps}{' '}
                          (
                          {initiativeSummary.convenienceBonus >= 0
                            ? `+${initiativeSummary.convenienceBonus}`
                            : initiativeSummary.convenienceBonus}
                          )
                          {initiativeSummary.minRoll !== undefined &&
                            ` · Min ${initiativeSummary.minRoll}`}
                        </span>
                        {initiativeSummary.sources.map((src) => (
                          <span
                            key={`init-src-${src.sourceId}`}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/40 border border-sky-800/60 text-sky-200"
                          >
                            {src.label}
                          </span>
                        ))}
                        {initiativeSummary.optionalSources.length > 0 && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded bg-violet-950/40 border border-violet-800/60 text-violet-200"
                            title={initiativeSummary.optionalSources
                              .map((s) => s.label)
                              .join(' · ')}
                          >
                            +{initiativeSummary.optionalSources.length} optional in roller
                          </span>
                        )}
                      </div>
                    )}
                  {(task.gmModifiers.length > 0 || task.coopActions.length > 0) && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {task.gmModifiers.map((m) => {
                        const easeSteps = gmModifierToEaseSteps(m.steps);
                        return (
                          <span
                            key={m.id}
                            className={`text-[10px] px-1.5 py-0.5 rounded border ${
                              easeSteps > 0
                                ? 'bg-emerald-950/50 border-emerald-800 text-emerald-300'
                                : 'bg-red-950/50 border-red-800 text-red-300'
                            }`}
                          >
                            {m.label} ({formatEaseStepDelta(easeSteps)})
                          </span>
                        );
                      })}
                      {modTotal !== 0 && task.revealTarget && (
                        <span className="text-[10px] text-zinc-400 self-center">
                          (adj. Diff {Math.max(0, Math.min(10, task.baseDifficulty + modTotal))})
                        </span>
                      )}
                      {task.coopActions.map((ca) => (
                        <span
                          key={ca.id}
                          className="text-[10px] px-1.5 py-0.5 rounded border bg-sky-950/50 border-sky-700/70 text-sky-200"
                          title={ca.note || COOP_ACTION_LABELS[ca.kind].summary}
                        >
                          {COOP_ACTION_LABELS[ca.kind].label}: {ca.actorName}
                          {ca.kind === 'help'
                            ? ` (+${ca.helperTrained ? 2 : ca.assetGrant ?? 1} asset)`
                            : ca.kind === 'take_attack'
                              ? ' (+1 minor wound if hit)'
                              : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className="flex flex-wrap items-center gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {onAddCoopAction && (
                    <button
                      type="button"
                      onClick={() => openCoopComposer(task.id)}
                      className={`px-2 py-1 rounded border text-[11px] font-bold transition-colors ${
                        coopOpen
                          ? 'bg-sky-700 border-sky-400 text-white'
                          : 'bg-sky-950/40 border-sky-700/70 text-sky-200 hover:bg-sky-900/50'
                      }`}
                      title="Log a Cooperative Action (Help, Distraction, Draw or Take the Attack)"
                    >
                      Co-op
                    </button>
                  )}
                  {task.isConventionalAttack && !task.defenseAutoHit ? (
                    <>
                      <button
                        type="button"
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
                        type="button"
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
                      type="button"
                      onClick={() => onOpenRoller(buildGmTaskPreset(task, character))}
                      className={`px-3 py-1 rounded text-white text-xs font-bold shadow ${
                        task.defenseAutoHit
                          ? 'bg-red-700 hover:bg-red-600'
                          : isDefenseTask
                            ? 'bg-rose-600 hover:bg-rose-500'
                            : isInitiativeTask
                              ? 'bg-sky-600 hover:bg-sky-500'
                              : 'bg-amber-600 hover:bg-amber-500'
                      }`}
                    >
                      {task.defenseAutoHit
                        ? 'Apply Hit'
                        : isInitiativeTask
                          ? 'Roll Initiative'
                          : 'Resolve Roll'}
                    </button>
                  )}
                  {onCancelTask && (
                    <button
                      type="button"
                      onClick={() => onCancelTask(task.id)}
                      className="px-1.5 py-1 rounded border border-zinc-700 text-zinc-400 hover:text-red-300 hover:border-red-800 text-[10px]"
                      title="Cancel GM task"
                    >
                      &times;
                    </button>
                  )}
                </div>
              </div>

              {coopOpen && onAddCoopAction && (
                <div
                  className="p-2.5 rounded-lg bg-zinc-950/80 border border-sky-700/60 space-y-2 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-widest text-sky-300 font-bold">
                      Cooperative Action (OG-CRD)
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      {COOP_ACTION_LABELS[coopKind].summary}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                    {helperOptions.length > 0 ? (
                      <select
                        value={coopActorId}
                        onChange={(e) => setCoopActorId(e.target.value)}
                        className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
                      >
                        {helperOptions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={coopActorId}
                        onChange={(e) => setCoopActorId(e.target.value)}
                        placeholder="Ally / follower name"
                        className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
                      />
                    )}
                    <input
                      value={coopNote}
                      onChange={(e) => setCoopNote(e.target.value)}
                      placeholder="Note (optional)"
                      className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {coopKind === 'help' ? (
                      <label className="flex items-center gap-1.5 text-[11px] text-sky-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={coopTrained}
                          onChange={(e) => setCoopTrained(e.target.checked)}
                          className="accent-sky-500"
                        />
                        Helper is trained in relevant skill (+2 assets instead of +1)
                      </label>
                    ) : (
                      <span />
                    )}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCoopTaskId(null)}
                        className="px-2 py-1 rounded border border-zinc-700 text-[10px] text-zinc-400 hover:text-zinc-200"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => submitCoopAction(task)}
                        className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold"
                      >
                        Apply Co-op
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
