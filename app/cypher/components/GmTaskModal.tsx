'use client';

import { useState } from 'react';
import {
  CypherCharacter,
  GmTask,
  GmTaskType,
  StatName,
} from '../../types/cypher';
import {
  GM_TASK_TYPE_META,
  getDifficultyMeta,
  makeId,
} from '../../lib/cypherRules';

interface GmTaskModalProps {
  characters: CypherCharacter[];
  defaultSelectedIds?: string[];
  onClose: () => void;
  onAssignTasks: (tasks: GmTask[]) => void;
  onTriggerIntrusion: (payload: {
    targetPcId: string;
    allyPcId?: string;
    description: string;
    awardXp: boolean;
  }) => void;
}

const STAT_META: Record<StatName, { label: string; color: string; bg: string; border: string }> = {
  might: {
    label: 'Might',
    color: 'text-orange-400',
    bg: 'bg-orange-500/10',
    border: 'border-orange-500/60',
  },
  speed: {
    label: 'Speed',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/60',
  },
  intellect: {
    label: 'Intellect',
    color: 'text-sky-400',
    bg: 'bg-sky-500/10',
    border: 'border-sky-500/60',
  },
};

export function GmTaskModal({
  characters,
  defaultSelectedIds,
  onClose,
  onAssignTasks,
  onTriggerIntrusion,
}: GmTaskModalProps) {
  const [tab, setTab] = useState<'task' | 'intrusion'>('task');

  // Task Form State
  const [selectedPcIds, setSelectedPcIds] = useState<string[]>(() => {
    if (defaultSelectedIds && defaultSelectedIds.length > 0) {
      return defaultSelectedIds;
    }
    return characters.length > 0 ? [characters[0].id] : [];
  });
  const [taskType, setTaskType] = useState<GmTaskType>('action');
  const [stat, setStat] = useState<StatName>('intellect');
  const [title, setTitle] = useState('');
  const [baseDifficulty, setBaseDifficulty] = useState(3);
  const [revealTarget, setRevealTarget] = useState(false);
  const [abilityCost, setAbilityCost] = useState(0);
  const [isAreaAttack, setIsAreaAttack] = useState(false);
  const [isRetry, setIsRetry] = useState(false);
  const [isLuckyShot, setIsLuckyShot] = useState(false);
  const [objectArmor, setObjectArmor] = useState<number>(3);

  // Intrusion Form State
  const [intrusionTargetId, setIntrusionTargetId] = useState<string>(
    defaultSelectedIds?.[0] ?? characters[0]?.id ?? ''
  );
  const [intrusionAllyId, setIntrusionAllyId] = useState<string>(
    characters.find((c) => c.id !== (defaultSelectedIds?.[0] ?? characters[0]?.id))?.id ?? ''
  );
  const [intrusionDescription, setIntrusionDescription] = useState('');
  const [intrusionAwardXp, setIntrusionAwardXp] = useState(true);

  const diffMeta = getDifficultyMeta(baseDifficulty);

  const togglePc = (id: string) => {
    setSelectedPcIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleTaskTypeChange = (nextType: GmTaskType) => {
    setTaskType(nextType);
    setStat(GM_TASK_TYPE_META[nextType].defaultStat);
    if (nextType === 'object_damage') {
      setObjectArmor(baseDifficulty);
    }
  };

  const handleSubmitTask = () => {
    if (selectedPcIds.length === 0) return;
    const now = new Date().toISOString();
    const groupId = selectedPcIds.length > 1 ? makeId('grp') : undefined;
    const taskLabel = title.trim() || GM_TASK_TYPE_META[taskType].label;
    const tasks: GmTask[] = selectedPcIds.map((pcId) => {
      const pc = characters.find((c) => c.id === pcId);
      return {
        id: makeId('task'),
        groupId,
        assignedPcId: pcId,
        assignedPcName: pc?.name ?? 'Unknown PC',
        title: title.trim() || undefined,
        description: taskLabel,
        taskType,
        stat,
        baseDifficulty,
        gmModifiers: [],
        revealTarget,
        abilityCost: abilityCost > 0 ? abilityCost : undefined,
        isAreaAttack,
        isRetry,
        isLuckyShot,
        objectArmor: taskType === 'object_damage' ? objectArmor : undefined,
        status: 'pending',
        coopActions: [],
        createdAt: now,
      };
    });

    onAssignTasks(tasks);
    onClose();
  };

  const handleSubmitIntrusion = () => {
    if (!intrusionTargetId || !intrusionDescription.trim()) return;
    onTriggerIntrusion({
      targetPcId: intrusionTargetId,
      allyPcId: intrusionAwardXp && intrusionAllyId ? intrusionAllyId : undefined,
      description: intrusionDescription.trim(),
      awardXp: intrusionAwardXp,
    });
    onClose();
  };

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
        <div className="flex items-center justify-between px-4 py-3 bg-zinc-800/80 border-b border-zinc-700">
          <div className="flex items-center gap-3">
            <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
              GM
            </span>
            <div className="flex items-center gap-1 bg-zinc-950/60 p-0.5 rounded-lg border border-zinc-800">
              <button
                onClick={() => setTab('task')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                  tab === 'task'
                    ? 'bg-amber-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Request Roll
              </button>
              <button
                onClick={() => setTab('intrusion')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                  tab === 'intrusion'
                    ? 'bg-red-700 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                GM Intrusion
              </button>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white text-xl leading-none px-1"
            aria-label="Close GM modal"
          >
            &times;
          </button>
        </div>

        {tab === 'task' ? (
          <div className="p-4 space-y-4">
            <p className="text-[11px] text-zinc-400">
              The player always rolls. Assign a Task to one or more PCs — each assigned character gets its own Task instance and sheet alert.
            </p>

            {/* Target PCs */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                  Assign to PC(s) ({selectedPcIds.length} selected)
                </label>
                <div className="flex gap-2 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setSelectedPcIds(characters.map((c) => c.id))}
                    className="text-amber-400 hover:text-amber-300"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPcIds([])}
                    className="text-zinc-500 hover:text-zinc-300"
                  >
                    Clear
                  </button>
                </div>
              </div>
              {characters.length === 0 ? (
                <p className="text-xs text-zinc-500 italic">No characters available.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {characters.map((pc) => {
                    const active = selectedPcIds.includes(pc.id);
                    return (
                      <button
                        type="button"
                        key={pc.id}
                        onClick={() => togglePc(pc.id)}
                        className={`px-2.5 py-1 rounded-md border text-xs font-bold transition-colors ${
                          active
                            ? 'bg-amber-600/20 border-amber-500 text-amber-200'
                            : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-600'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {pc.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Task Type & Stat */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold block mb-1.5">
                  Task Type
                </label>
                <select
                  value={taskType}
                  onChange={(e) => handleTaskTypeChange(e.target.value as GmTaskType)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  {(Object.keys(GM_TASK_TYPE_META) as GmTaskType[]).map((t) => (
                    <option key={t} value={t}>
                      {GM_TASK_TYPE_META[t].label}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-zinc-500 mt-1">
                  {GM_TASK_TYPE_META[taskType].description}
                </p>
              </div>

              <div>
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold block mb-1.5">
                  Stat
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['might', 'speed', 'intellect'] as StatName[]).map((s) => {
                    const meta = STAT_META[s];
                    const active = stat === s;
                    return (
                      <button
                        type="button"
                        key={s}
                        onClick={() => setStat(s)}
                        className={`px-2 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                          active
                            ? `${meta.bg} ${meta.border} ${meta.color}`
                            : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Optional Label */}
            <div>
              <input
                type="text"
                placeholder="Short label (optional, e.g. Dodge Falling Boulder)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
              />
            </div>

            {/* Difficulty Slider & Reveal Toggle */}
            <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                  Base Difficulty (0–10)
                </label>
                <span className="text-xs font-bold text-amber-300">
                  Lvl {baseDifficulty} · {diffMeta.label} (TN {diffMeta.tn})
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={baseDifficulty}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setBaseDifficulty(val);
                  if (taskType === 'object_damage') setObjectArmor(val);
                }}
                className="w-full accent-amber-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-zinc-400">{diffMeta.description}</span>
                <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revealTarget}
                    onChange={(e) => setRevealTarget(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Reveal exact Difficulty &amp; TN
                </label>
              </div>
            </div>

            {/* Flags & Optional Costs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <label className="flex items-center gap-2 p-2 rounded-lg bg-zinc-950/50 border border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAreaAttack}
                  onChange={(e) => setIsAreaAttack(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>
                  <strong className="text-zinc-200">Area Attack</strong>
                  <span className="block text-[10px] text-zinc-500">
                    Effort dmg is +2/lvl (instead of +3)
                  </span>
                </span>
              </label>
              <label className="flex items-center gap-2 p-2 rounded-lg bg-zinc-950/50 border border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRetry}
                  onChange={(e) => setIsRetry(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>
                  <strong className="text-zinc-200">Retry (non-dynamic)</strong>
                  <span className="block text-[10px] text-zinc-500">
                    Requires at least 1 level of Effort
                  </span>
                </span>
              </label>
              <label className="flex items-center gap-2 p-2 rounded-lg bg-zinc-950/50 border border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isLuckyShot}
                  onChange={(e) => setIsLuckyShot(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>
                  <strong className="text-zinc-200">Lucky Shot</strong>
                  <span className="block text-[10px] text-zinc-500">
                    Unseen foe: 1 XP &amp; +4 hinder
                  </span>
                </span>
              </label>
              <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-zinc-950/50 border border-zinc-800">
                <span className="text-zinc-300">
                  {taskType === 'object_damage' ? 'Object Armor:' : 'Ability Cost:'}
                </span>
                {taskType === 'object_damage' ? (
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={objectArmor}
                    onChange={(e) =>
                      setObjectArmor(Math.max(0, parseInt(e.target.value || '0', 10)))
                    }
                    className="w-16 bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 text-right text-xs"
                  />
                ) : (
                  <input
                    type="number"
                    min={0}
                    value={abilityCost}
                    onChange={(e) =>
                      setAbilityCost(Math.max(0, parseInt(e.target.value || '0', 10)))
                    }
                    className="w-16 bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 text-right text-xs"
                  />
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-zinc-700 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitTask}
                disabled={selectedPcIds.length === 0}
                className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg shadow-amber-900/20"
              >
                Send Request{selectedPcIds.length > 1 ? ` (${selectedPcIds.length} PCs)` : ''}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-4">
            <p className="text-[11px] text-zinc-400">
              Per OG-CRD v1.01r, PCs cannot refuse a GM intrusion. Award 1 XP to the target PC and 1 XP to one other PC of their choice (0 XP on a rolled 1).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold block mb-1">
                  Target PC
                </label>
                <select
                  value={intrusionTargetId}
                  onChange={(e) => setIntrusionTargetId(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (XP: {c.advancement.xpCurrent})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold block mb-1">
                  Chosen Ally PC (+1 XP)
                </label>
                <select
                  value={intrusionAllyId}
                  onChange={(e) => setIntrusionAllyId(e.target.value)}
                  disabled={!intrusionAwardXp}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 disabled:opacity-40"
                >
                  <option value="">None selected</option>
                  {characters
                    .filter((c) => c.id !== intrusionTargetId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (XP: {c.advancement.xpCurrent})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={intrusionAwardXp}
                onChange={(e) => setIntrusionAwardXp(e.target.checked)}
                className="accent-red-500"
              />
              Award 1 XP to target PC &amp; 1 XP to chosen ally (uncheck for natural 1 intrusion)
            </label>

            <textarea
              rows={3}
              placeholder="Describe the complication or twist..."
              value={intrusionDescription}
              onChange={(e) => setIntrusionDescription(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-red-500 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none resize-none"
            />

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-zinc-700 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitIntrusion}
                disabled={!intrusionTargetId || !intrusionDescription.trim()}
                className="px-4 py-1.5 rounded-lg bg-red-700 hover:bg-red-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold"
              >
                Trigger Intrusion
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
