'use client';

import { useEffect, useState } from 'react';
import {
  CypherCharacter,
  GmModifier,
  GmTask,
  GmTaskType,
  NpcTarget,
  StatName,
} from '../../types/cypher';
import type { OgCrdReferencePack } from '../../types/cypherCatalog';
import { loadOgCrdReference } from '../../lib/cypherCatalogLoader';
import {
  GM_TASK_TYPE_META,
  PRESET_GM_MODIFIERS,
  ensureGmModifier,
  formatEaseStepDelta,
  getDifficultyMeta,
  gmModifierToEaseSteps,
  makeId,
} from '../../lib/cypherRules';
import { useCypherCatalog } from '../hooks/useCypherCatalog';
import { STAT_META } from '../constants';
import { ModalShell } from './ui/ModalShell';

interface GmTaskModalProps {
  characters: CypherCharacter[];
  activeCharacterIds?: string[];
  npcs?: NpcTarget[];
  defaultSelectedIds?: string[];
  initialTaskType?: GmTaskType;
  initialSourceNpc?: NpcTarget;
  onClose: () => void;
  onAssignTasks: (tasks: GmTask[]) => void;
  onTriggerIntrusion?: (payload: {
    targetPcId: string;
    allyPcId?: string;
    description: string;
    awardXp: boolean;
  }) => void;
}

export function GmTaskModal({
  characters,
  activeCharacterIds,
  npcs = [],
  defaultSelectedIds,
  initialTaskType = 'action',
  initialSourceNpc,
  onClose,
  onAssignTasks,
  onTriggerIntrusion,
}: GmTaskModalProps) {
  const [tab, setTab] = useState<'task' | 'intrusion'>('task');
  const activePcIdList =
    activeCharacterIds && activeCharacterIds.length > 0
      ? activeCharacterIds
      : characters.map((c) => c.id);

  // Task Form State
  const [selectedPcIds, setSelectedPcIds] = useState<string[]>(() => {
    if (defaultSelectedIds && defaultSelectedIds.length > 0) {
      return defaultSelectedIds;
    }
    if (initialTaskType === 'initiative' && activePcIdList.length > 0) {
      return activePcIdList;
    }
    return characters.length > 0 ? [characters[0].id] : [];
  });
  const [hasCustomizedPcs, setHasCustomizedPcs] = useState(false);
  const [taskType, setTaskType] = useState<GmTaskType>(initialTaskType);
  const [previousNonInitType, setPreviousNonInitType] = useState<GmTaskType>(
    initialTaskType === 'initiative' ? 'action' : initialTaskType
  );
  const [stat, setStat] = useState<StatName>(GM_TASK_TYPE_META[initialTaskType].defaultStat);
  const [sourceNpcId, setSourceNpcId] = useState<string>(initialSourceNpc?.id ?? '');
  const [title, setTitle] = useState<string>(
    initialSourceNpc && initialTaskType === 'initiative'
      ? `Initiative vs. ${initialSourceNpc.name}`
      : ''
  );
  const [baseDifficulty, setBaseDifficulty] = useState<number>(initialSourceNpc?.level ?? 3);
  const [revealTarget, setRevealTarget] = useState<boolean>(!!initialSourceNpc?.revealTarget);
  const [isRetry, setIsRetry] = useState(false);
  const [isAreaAttack, setIsAreaAttack] = useState(false);
  const [isLuckyShot, setIsLuckyShot] = useState(false);
  const [selectedPresets, setSelectedPresets] = useState<string[]>([]);
  const [customModLabel, setCustomModLabel] = useState('');
  const [customModSteps, setCustomModSteps] = useState(0);
  const [modifiersExpanded, setModifiersExpanded] = useState(false);

  // Intrusion Form State
  const [intrusionTargetId, setIntrusionTargetId] = useState<string>(
    defaultSelectedIds?.[0] ?? characters[0]?.id ?? ''
  );
  const [intrusionAllyId, setIntrusionAllyId] = useState<string>(
    () =>
      characters.find((c) => c.id !== (defaultSelectedIds?.[0] ?? characters[0]?.id))?.id ?? ''
  );
  const [intrusionDescription, setIntrusionDescription] = useState('');
  const [intrusionAwardXp, setIntrusionAwardXp] = useState(true);
  const [refPack, setRefPack] = useState<OgCrdReferencePack | null>(null);
  const { crdPack } = useCypherCatalog(false);

  useEffect(() => {
    if (tab !== 'intrusion' || refPack) return;
    let active = true;
    loadOgCrdReference()
      .then((pack) => {
        if (active) setRefPack(pack);
      })
      .catch(() => {
        // Non-fatal: GM can still enter custom intrusion text
      });
    return () => {
      active = false;
    };
  }, [tab, refPack]);

  const isInitiative = taskType === 'initiative';
  const selectableNpcs = npcs.filter((n) => n.kind === 'npc');
  const selectedNpc =
    selectableNpcs.find((n) => n.id === sourceNpcId) ??
    (initialSourceNpc && initialSourceNpc.id === sourceNpcId ? initialSourceNpc : undefined);
  const selectedPcSet = new Set(selectedPcIds);
  const diffMeta = getDifficultyMeta(baseDifficulty);

  const togglePc = (id: string) => {
    setHasCustomizedPcs(true);
    setSelectedPcIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const togglePreset = (label: string) => {
    setSelectedPresets((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );
  };

  const applyTaskType = (nextType: GmTaskType) => {
    if (nextType !== 'initiative') {
      setPreviousNonInitType(nextType);
    }
    setTaskType(nextType);
    setStat(GM_TASK_TYPE_META[nextType].defaultStat);
    if (nextType === 'initiative' && !hasCustomizedPcs && activePcIdList.length > 1) {
      setSelectedPcIds(activePcIdList);
    }
  };

  const handleToggleInitiative = (checked: boolean) => {
    if (checked) {
      applyTaskType('initiative');
    } else {
      applyTaskType(previousNonInitType);
      setSourceNpcId('');
    }
  };

  const handleSelectNpc = (npc: NpcTarget | null) => {
    if (!npc) {
      setSourceNpcId('');
      return;
    }
    setSourceNpcId(npc.id);
    setBaseDifficulty(npc.level);
    setRevealTarget(!!npc.revealTarget);
    if (isInitiative && (!title.trim() || /^Initiative vs\./i.test(title.trim()))) {
      setTitle(`Initiative vs. ${npc.name}`);
    }
  };

  const handleSubmitTask = () => {
    if (selectedPcIds.length === 0) return;
    const now = new Date().toISOString();
    const groupId = selectedPcIds.length > 1 ? makeId('grp') : undefined;
    const taskLabel = title.trim() || GM_TASK_TYPE_META[taskType].label;
    const gmModifiers: GmModifier[] = PRESET_GM_MODIFIERS.filter((m) =>
      selectedPresets.includes(m.label)
    ).map((m) => ensureGmModifier(m.label, m.steps));
    if (customModSteps !== 0) {
      gmModifiers.push(
        ensureGmModifier(
          customModLabel.trim() || (customModSteps > 0 ? 'GM Hinder' : 'GM Ease'),
          customModSteps
        )
      );
    }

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
        gmModifiers,
        revealTarget,
        isAreaAttack,
        isRetry,
        isLuckyShot,
        ...(selectedNpc
          ? { sourceNpcId: selectedNpc.id, sourceNpcName: selectedNpc.name }
          : {}),
        status: 'pending',
        coopActions: [],
        createdAt: now,
      };
    });

    onAssignTasks(tasks);
    onClose();
  };

  const handleSubmitIntrusion = () => {
    if (!onTriggerIntrusion || !intrusionTargetId || !intrusionDescription.trim()) return;
    onTriggerIntrusion({
      targetPcId: intrusionTargetId,
      allyPcId: intrusionAwardXp && intrusionAllyId ? intrusionAllyId : undefined,
      description: intrusionDescription.trim(),
      awardXp: intrusionAwardXp,
    });
    onClose();
  };

  return (
    <ModalShell onClose={onClose} ariaLabel={tab === 'intrusion' ? 'Trigger GM Intrusion' : 'Request GM Task'}>
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-zinc-800/80 border-b border-zinc-700">
          <div className="flex items-center gap-3">
            <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
              GM
            </span>
            <div className="flex items-center gap-1 bg-zinc-950/60 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                onClick={() => setTab('task')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                  tab === 'task'
                    ? isInitiative
                      ? 'bg-sky-600 text-white'
                      : 'bg-amber-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {isInitiative ? 'Initiative Roll' : 'Request Roll'}
              </button>
              {onTriggerIntrusion && (
                <button
                  type="button"
                  onClick={() => setTab('intrusion')}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                    tab === 'intrusion'
                      ? 'bg-red-700 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  GM Intrusion
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white text-xl leading-none px-1"
            aria-label="Close GM modal"
          >
            &times;
          </button>
        </div>

        {tab === 'task' ? (
          <div className="p-4 space-y-4">
            {/* Initiative Roll Marker */}
            <label
              className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                isInitiative
                  ? 'bg-sky-950/40 border-sky-500/80 text-sky-100'
                  : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700 text-zinc-300'
              }`}
            >
              <input
                type="checkbox"
                checked={isInitiative}
                onChange={(e) => handleToggleInitiative(e.target.checked)}
                className="accent-sky-500"
              />
              <span className="text-xs font-bold">Initiative roll</span>
            </label>

            {/* Optional NPC Level Match (when marking Initiative or NPCs exist) */}
            {isInitiative && selectableNpcs.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold block">
                  Match NPC Level (Optional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectNpc(null)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-bold transition-colors ${
                      !sourceNpcId
                        ? 'bg-sky-600/20 border-sky-500 text-sky-200'
                        : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-600'
                    }`}
                  >
                    Custom Level
                  </button>
                  {selectableNpcs.map((npc) => {
                    const active = sourceNpcId === npc.id;
                    return (
                      <button
                        key={npc.id}
                        type="button"
                        onClick={() => handleSelectNpc(npc)}
                        className={`px-2 py-1 rounded-md border text-[11px] font-bold transition-colors ${
                          active
                            ? 'bg-sky-600/25 border-sky-400 text-sky-100'
                            : 'bg-zinc-950/60 border-zinc-800 text-zinc-300 hover:border-sky-600/60'
                        }`}
                      >
                        {npc.name} (Lvl {npc.level})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Target PCs */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                  Assign to PC(s) ({selectedPcIds.length} selected)
                </label>
                <div className="flex gap-2 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      setHasCustomizedPcs(true);
                      setSelectedPcIds(characters.map((c) => c.id));
                    }}
                    className="text-amber-400 hover:text-amber-300"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHasCustomizedPcs(true);
                      setSelectedPcIds([]);
                    }}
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
                    const active = selectedPcSet.has(pc.id);
                    return (
                      <button
                        type="button"
                        key={pc.id}
                        onClick={() => togglePc(pc.id)}
                        className={`px-2.5 py-1 rounded-md border text-xs font-bold transition-colors ${
                          active
                            ? isInitiative
                              ? 'bg-sky-600/20 border-sky-500 text-sky-200'
                              : 'bg-amber-600/20 border-amber-500 text-amber-200'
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
                  onChange={(e) => applyTaskType(e.target.value as GmTaskType)}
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
                placeholder={
                  isInitiative
                    ? 'Short label (optional, e.g. Initiative vs. Ambushers)'
                    : 'Short label (optional, e.g. Dodge Falling Boulder)'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
              />
            </div>

            {/* Difficulty Slider & Reveal Toggle */}
            <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                  {isInitiative ? 'Opponent / Encounter Level (0–10)' : 'Base Difficulty (0–10)'}
                </label>
                <span className={`text-xs font-bold ${isInitiative ? 'text-sky-300' : 'text-amber-300'}`}>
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
                }}
                className={`w-full ${isInitiative ? 'accent-sky-500' : 'accent-amber-500'}`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-zinc-400">{diffMeta.description}</span>
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    className="flex items-center gap-1.5 text-zinc-300 cursor-pointer"
                    title="Non-dynamic retry requires at least 1 level of Effort"
                  >
                    <input
                      type="checkbox"
                      checked={isRetry}
                      onChange={(e) => setIsRetry(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Retry (1+ Effort)
                  </label>
                  <label
                    className="flex items-center gap-1.5 text-zinc-300 cursor-pointer"
                    title="Marks the attack as an area effect (still deals half/partial damage or hits multiple targets per OG-CRD)"
                  >
                    <input
                      type="checkbox"
                      checked={isAreaAttack}
                      onChange={(e) => setIsAreaAttack(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Area Attack
                  </label>
                  <label
                    className="flex items-center gap-1.5 text-zinc-300 cursor-pointer"
                    title="OG-CRD Lucky Shot (1 XP): Allows an attack roll against an otherwise unattackable target (darkness, invisible, etc.)"
                  >
                    <input
                      type="checkbox"
                      checked={isLuckyShot}
                      onChange={(e) => setIsLuckyShot(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Lucky Shot
                  </label>
                  <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={revealTarget}
                      onChange={(e) => setRevealTarget(e.target.checked)}
                      className={isInitiative ? 'accent-sky-500' : 'accent-amber-500'}
                    />
                    Reveal exact Difficulty &amp; TN
                  </label>
                </div>
              </div>
            </div>

            {/* Situational Modifiers (Presets + Custom) */}
            <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setModifiersExpanded((prev) => !prev)}
                  aria-expanded={modifiersExpanded}
                  className="flex items-center gap-1.5 text-left text-[10px] uppercase tracking-widest text-zinc-400 hover:text-zinc-200 font-bold transition-colors"
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block text-[9px] transition-transform ${
                      modifiersExpanded ? 'rotate-90' : ''
                    }`}
                  >
                    ▸
                  </span>
                  <span>Situational Modifiers</span>
                  {selectedPresets.length > 0 && (
                    <span className="ml-1 text-[10px] normal-case tracking-normal font-bold text-amber-300">
                      ({selectedPresets.length} selected)
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-1.5">
                  {selectedPresets.length > 0 && (
                    <span className="text-[10px] font-bold text-amber-300 mr-1">
                      {(() => {
                        const presetSum = PRESET_GM_MODIFIERS.filter((m) =>
                          selectedPresets.includes(m.label)
                        ).reduce((acc, m) => acc + m.steps, 0);
                        const netEase = gmModifierToEaseSteps(presetSum + customModSteps);
                        return netEase === 0 ? 'Net 0' : `Net ${formatEaseStepDelta(netEase)}`;
                      })()}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setCustomModSteps((s) => Math.max(-6, s - 1))}
                    className="w-6 h-6 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-emerald-300"
                    title="Ease (+1 ease / −1 difficulty)"
                  >
                    −
                  </button>
                  <span
                    className={`w-20 text-center text-[11px] font-bold tabular-nums ${
                      customModSteps < 0
                        ? 'text-emerald-300'
                        : customModSteps > 0
                          ? 'text-red-300'
                          : 'text-zinc-500'
                    }`}
                  >
                    {customModSteps === 0
                      ? '0 steps'
                      : formatEaseStepDelta(gmModifierToEaseSteps(customModSteps))}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomModSteps((s) => Math.min(6, s + 1))}
                    className="w-6 h-6 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-red-300"
                    title="Hinder (−1 hinder / +1 difficulty)"
                  >
                    +
                  </button>
                </div>
              </div>
              {modifiersExpanded && (
                <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_GM_MODIFIERS.map((m) => {
                      const active = selectedPresets.includes(m.label);
                      const easeSteps = gmModifierToEaseSteps(m.steps);
                      const isEase = easeSteps > 0;
                      return (
                        <button
                          type="button"
                          key={m.label}
                          onClick={() => togglePreset(m.label)}
                          className={`px-2 py-1 rounded-md border text-[10px] font-bold transition-colors ${
                            active
                              ? isEase
                                ? 'bg-emerald-950/70 border-emerald-500 text-emerald-200'
                                : 'bg-red-950/70 border-red-500 text-red-200'
                              : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {m.label}{' '}
                          <span className={isEase ? 'text-emerald-400' : 'text-red-400'}>
                            ({formatEaseStepDelta(easeSteps)})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div>
                    <input
                      type="text"
                      placeholder="Custom modifier label (optional)"
                      value={customModLabel}
                      onChange={(e) => setCustomModLabel(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-2.5 py-1 text-xs text-zinc-100 focus:outline-none"
                    />
                  </div>
                </div>
              )}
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
                className={`px-4 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg ${
                  isInitiative
                    ? 'bg-sky-600 hover:bg-sky-500 shadow-sky-900/20'
                    : 'bg-amber-600 hover:bg-amber-500 shadow-amber-900/20'
                }`}
              >
                {isInitiative ? 'Request Initiative' : 'Send Request'}
                {selectedPcIds.length > 1 ? ` (${selectedPcIds.length} PCs)` : ''}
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

            {(() => {
              const targetPc = characters.find((c) => c.id === intrusionTargetId);
              const focusRef = targetPc?.sentence.focus;
              const matchedFocus =
                focusRef && crdPack
                  ? (crdPack.foci.find((f) => f.id === focusRef.id) ??
                    crdPack.foci.find(
                      (f) => f.name.trim().toLowerCase() === focusRef.name.trim().toLowerCase()
                    ))
                  : undefined;
              const focusGmis = matchedFocus?.gmIntrusions ?? [];
              const generalGmis = refPack?.gmIntrusions ?? [];
              if (focusGmis.length === 0 && generalGmis.length === 0) return null;
              return (
                <div className="space-y-2">
                  {focusGmis.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] uppercase tracking-widest text-violet-300 font-bold">
                        {matchedFocus!.name} Intrusions
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {focusGmis.map((gi, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setIntrusionDescription(gi)}
                            title={gi}
                            className="text-left px-2 py-1 rounded bg-violet-950/40 border border-violet-800/70 hover:border-violet-400 text-[10px] text-violet-200 line-clamp-1 max-w-full"
                          >
                            {gi.length > 84 ? `${gi.slice(0, 84)}…` : gi}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {generalGmis.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold">
                        General OG-CRD Intrusions
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {generalGmis.map((gi, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setIntrusionDescription(gi)}
                            title={gi}
                            className="text-left px-2 py-1 rounded bg-zinc-950/80 border border-zinc-800 hover:border-red-500/60 text-[10px] text-zinc-300 line-clamp-1 max-w-full"
                          >
                            {gi.length > 84 ? `${gi.slice(0, 84)}…` : gi}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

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
    </ModalShell>
  );
}
