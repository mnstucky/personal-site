'use client';

import { useMemo, useState } from 'react';
import {
  CypherCharacter,
  GmModifier,
  GmTask,
  GmTaskType,
  NpcTarget,
  StatName,
  WoundSeverity,
} from '../../types/cypher';
import {
  ensureGmModifier,
  getDifficultyMeta,
  getNpcWoundSeverity,
  makeId,
} from '../../lib/cypherRules';

interface NpcDefenseModalProps {
  npc: NpcTarget;
  characters: CypherCharacter[];
  onClose: () => void;
  onAssignTasks: (tasks: GmTask[]) => void;
}

type DefenseMode =
  | 'conventional'
  | 'block'
  | 'dodge'
  | 'might_endure'
  | 'intellect_resist';

const DEFENSE_MODE_META: Record<
  DefenseMode,
  {
    label: string;
    short: string;
    statLabel: string;
    description: string;
    taskType: GmTaskType;
    stat: StatName;
    isConventional: boolean;
  }
> = {
  conventional: {
    label: 'Conventional Attack (Block or Dodge)',
    short: 'Block / Dodge',
    statLabel: 'Might or Speed',
    description: 'PC chooses to Block (Might, reduce wound 1 step) or Dodge (Speed, avoid hit).',
    taskType: 'defense_dodge',
    stat: 'speed',
    isConventional: true,
  },
  block: {
    label: 'Block Only',
    short: 'Block',
    statLabel: 'Might',
    description: 'Reduce wound severity by 1 step (or direct to shield). Touch effects still apply.',
    taskType: 'defense_block',
    stat: 'might',
    isConventional: false,
  },
  dodge: {
    label: 'Dodge Only',
    short: 'Dodge',
    statLabel: 'Speed',
    description: 'Avoid being hit completely. Hindered by area attacks and unproficient armor.',
    taskType: 'defense_dodge',
    stat: 'speed',
    isConventional: false,
  },
  might_endure: {
    label: 'Might Defense (Physical)',
    short: 'Might Def',
    statLabel: 'Might',
    description: 'Unblockable/undodgeable physical effect (e.g., poison gas, venom).',
    taskType: 'defense_might',
    stat: 'might',
    isConventional: false,
  },
  intellect_resist: {
    label: 'Intellect Defense (Mental)',
    short: 'Intellect Def',
    statLabel: 'Intellect',
    description: 'Unblockable/undodgeable mental effect (e.g., psychic blast, mind control).',
    taskType: 'defense_intellect',
    stat: 'intellect',
    isConventional: false,
  },
};

export function NpcDefenseModal({
  npc,
  characters,
  onClose,
  onAssignTasks,
}: NpcDefenseModalProps) {
  const defaultWound = getNpcWoundSeverity(npc.level);

  const [selectedPcIds, setSelectedPcIds] = useState<string[]>(() =>
    characters.length > 0 ? [characters[0].id] : []
  );
  const [defenseMode, setDefenseMode] = useState<DefenseMode>('conventional');
  const [attackName, setAttackName] = useState('');
  const [difficulty, setDifficulty] = useState<number>(npc.level);
  const [revealTarget, setRevealTarget] = useState<boolean>(!!npc.revealTarget);
  const [isAreaAttack, setIsAreaAttack] = useState(false);
  const [unawareNoEase, setUnawareNoEase] = useState(false);
  const [autoHit, setAutoHit] = useState(false);

  // Failure consequence
  const [damageKind, setDamageKind] = useState<'wound' | 'pool' | 'special'>('wound');
  const [woundSeverity, setWoundSeverity] = useState<WoundSeverity>(defaultWound);
  const [poolStat, setPoolStat] = useState<StatName>('might');
  const [poolAmount, setPoolAmount] = useState<number>(Math.max(1, npc.level));
  const [specialEffect, setSpecialEffect] = useState('');

  // Optional quick modifier
  const [extraModSteps, setExtraModSteps] = useState(0);
  const [extraModLabel, setExtraModLabel] = useState('');

  const selectedPcSet = useMemo(() => new Set(selectedPcIds), [selectedPcIds]);
  const modeMeta = DEFENSE_MODE_META[defenseMode];
  const diffMeta = getDifficultyMeta(difficulty);

  const togglePc = (id: string) => {
    setSelectedPcIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleModeChange = (next: DefenseMode) => {
    setDefenseMode(next);
    if (next === 'might_endure') {
      setPoolStat('might');
    } else if (next === 'intellect_resist') {
      setPoolStat('intellect');
    }
  };

  const handleSubmit = () => {
    if (selectedPcIds.length === 0) return;
    const now = new Date().toISOString();
    const groupId = selectedPcIds.length > 1 ? makeId('grp') : undefined;
    const trimmedAttack = attackName.trim();
    const title = trimmedAttack
      ? `${npc.name}: ${trimmedAttack}`
      : `${npc.name} — ${modeMeta.short}`;

    const gmModifiers: GmModifier[] = [];
    if (extraModSteps !== 0) {
      gmModifiers.push(
        ensureGmModifier(
          extraModLabel.trim() || (extraModSteps > 0 ? 'GM Hinder' : 'GM Ease'),
          extraModSteps
        )
      );
    }

    const descriptionParts: string[] = [];
    if (trimmedAttack) descriptionParts.push(trimmedAttack);
    if (autoHit) descriptionParts.push('Auto-hit (cannot defend / extreme surprise)');
    if (defenseMode === 'conventional') {
      descriptionParts.push('Choose Block (Might) or Dodge (Speed)');
    }
    if (damageKind === 'special' && specialEffect.trim()) {
      descriptionParts.push(`Effect: ${specialEffect.trim()}`);
    }

    const tasks: GmTask[] = selectedPcIds.map((pcId) => {
      const pc = characters.find((c) => c.id === pcId);
      return {
        id: makeId('task'),
        groupId,
        assignedPcId: pcId,
        assignedPcName: pc?.name ?? 'Unknown PC',
        title,
        description:
          descriptionParts.join(' · ') || `${npc.name} calls for a ${modeMeta.short} roll.`,
        taskType: modeMeta.taskType,
        stat: modeMeta.stat,
        baseDifficulty: difficulty,
        gmModifiers,
        revealTarget,
        isAreaAttack,
        isRetry: false,
        isLuckyShot: false,
        sourceNpcId: npc.id,
        sourceNpcName: npc.name,
        isConventionalAttack: modeMeta.isConventional,
        defenseDamageKind: damageKind,
        defenseWoundSeverity: damageKind === 'wound' ? woundSeverity : undefined,
        defensePoolStat: damageKind === 'pool' ? poolStat : undefined,
        defensePoolAmount: damageKind === 'pool' ? Math.max(1, poolAmount) : undefined,
        defenseSpecialEffect:
          specialEffect.trim() ? specialEffect.trim() : undefined,
        defenseAutoHit: autoHit || undefined,
        defenseUnawareNoEase: unawareNoEase || undefined,
        status: 'pending',
        coopActions: [],
        createdAt: now,
      };
    });

    onAssignTasks(tasks);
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
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold shrink-0">
              Defense Roll
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-zinc-100 truncate">
                {npc.name}{' '}
                <span className="text-xs font-normal text-zinc-400">
                  (Lvl {npc.level} · TN {npc.level * 3})
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white text-xl leading-none px-1"
            aria-label="Close defense roll modal"
          >
            &times;
          </button>
        </div>

        <div className="p-4 space-y-4">
          <p className="text-[11px] text-zinc-400">
            The GM never rolls to hit PCs — the defending player rolls d20 vs. the attacker&apos;s
            level (Diff × 3).
          </p>

          {/* Target PCs */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                Target PC(s) ({selectedPcIds.length} selected)
              </label>
              <div className="flex gap-2 text-[10px]">
                <button
                  type="button"
                  onClick={() => setSelectedPcIds(characters.map((c) => c.id))}
                  className="text-rose-400 hover:text-rose-300"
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
                  const active = selectedPcSet.has(pc.id);
                  return (
                    <button
                      type="button"
                      key={pc.id}
                      onClick={() => togglePc(pc.id)}
                      className={`px-2.5 py-1 rounded-md border text-xs font-bold transition-colors ${
                        active
                          ? 'bg-rose-600/20 border-rose-500 text-rose-100'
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

          {/* Defense Type */}
          <div>
            <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold block mb-1.5">
              Attack / Threat Type
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {(Object.keys(DEFENSE_MODE_META) as DefenseMode[]).map((mode) => {
                const meta = DEFENSE_MODE_META[mode];
                const active = defenseMode === mode;
                return (
                  <button
                    type="button"
                    key={mode}
                    onClick={() => handleModeChange(mode)}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      mode === 'conventional' ? 'sm:col-span-2 lg:col-span-2' : ''
                    } ${
                      active
                        ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                        : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold">{meta.short}</span>
                      <span className="text-[10px] opacity-75">{meta.statLabel}</span>
                    </div>
                    <p className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                      {meta.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Attack Name */}
          <div>
            <input
              type="text"
              placeholder="Attack or hazard label (optional, e.g. Claw Swipe, Venomous Bite, Psychic Blast)"
              value={attackName}
              onChange={(e) => setAttackName(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
            />
          </div>

          {/* Difficulty & Scenario Flags */}
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                Difficulty (Defaults to {npc.name} Level {npc.level})
              </label>
              <div className="flex items-center gap-2">
                {difficulty !== npc.level && (
                  <button
                    type="button"
                    onClick={() => setDifficulty(npc.level)}
                    className="text-[10px] text-rose-400 hover:text-rose-300"
                  >
                    Match Lvl {npc.level}
                  </button>
                )}
                <span className="text-xs font-bold text-rose-300">
                  Lvl {difficulty} · {diffMeta.label} (TN {diffMeta.tn})
                </span>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              value={difficulty}
              onChange={(e) => setDifficulty(parseInt(e.target.value, 10))}
              className="w-full accent-rose-500 cursor-pointer"
            />
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] pt-1">
              <label
                className="flex items-center gap-1.5 text-zinc-300 cursor-pointer"
                title="Hinders Dodge rolls by 1 step (does not hinder Block)"
              >
                <input
                  type="checkbox"
                  checked={isAreaAttack}
                  onChange={(e) => setIsAreaAttack(e.target.checked)}
                  className="accent-orange-500"
                />
                Area attack (Dodge −1)
              </label>
              <label
                className="flex items-center gap-1.5 text-zinc-300 cursor-pointer"
                title="Target is unaware of the attacker; GM may disallow easing the difficulty"
              >
                <input
                  type="checkbox"
                  checked={unawareNoEase}
                  onChange={(e) => setUnawareNoEase(e.target.checked)}
                  className="accent-amber-500"
                />
                Unaware (no easing)
              </label>
              <label
                className="flex items-center gap-1.5 text-zinc-300 cursor-pointer"
                title="Unconscious, cannot defend, or extreme surprise — attack automatically hits"
              >
                <input
                  type="checkbox"
                  checked={autoHit}
                  onChange={(e) => setAutoHit(e.target.checked)}
                  className="accent-red-500"
                />
                Auto-hit (no roll)
              </label>
              <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={revealTarget}
                  onChange={(e) => setRevealTarget(e.target.checked)}
                  className="accent-rose-500"
                />
                Reveal Difficulty &amp; TN
              </label>
            </div>
          </div>

          {/* Optional GM Modifier */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="sm:col-span-2">
              <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold block mb-1">
                Situational Modifier Label (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. High ground, flanking, darkness..."
                value={extraModLabel}
                onChange={(e) => setExtraModLabel(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold block mb-1">
                Steps (+Hinder / −Ease)
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setExtraModSteps((s) => s - 1)}
                  className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  −
                </button>
                <span className="flex-1 text-center text-xs font-bold text-zinc-200">
                  {extraModSteps > 0 ? `+${extraModSteps}` : extraModSteps}
                </span>
                <button
                  type="button"
                  onClick={() => setExtraModSteps((s) => s + 1)}
                  className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-700 text-xs hover:bg-zinc-800"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Failure Consequence */}
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                On Failed Defense
              </label>
              <div className="flex gap-1 bg-zinc-900 p-0.5 rounded-md border border-zinc-800">
                {(['wound', 'pool', 'special'] as const).map((k) => (
                  <button
                    type="button"
                    key={k}
                    onClick={() => setDamageKind(k)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize transition-colors ${
                      damageKind === k
                        ? 'bg-rose-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {k === 'wound' ? 'Wound' : k === 'pool' ? 'Pool Dmg' : 'Special'}
                  </button>
                ))}
              </div>
            </div>

            {damageKind === 'wound' && (
              <div className="grid grid-cols-3 gap-1.5">
                {(['minor', 'moderate', 'major'] as WoundSeverity[]).map((sev) => (
                  <button
                    type="button"
                    key={sev}
                    onClick={() => setWoundSeverity(sev)}
                    className={`py-1.5 rounded-lg border text-xs font-bold capitalize transition-colors ${
                      woundSeverity === sev
                        ? sev === 'major'
                          ? 'bg-red-950/60 border-red-500 text-red-200'
                          : sev === 'moderate'
                            ? 'bg-orange-950/60 border-orange-500 text-orange-200'
                            : 'bg-amber-950/60 border-amber-500 text-amber-200'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    {sev}
                    {sev === defaultWound ? ' (Lvl)' : ''}
                  </button>
                ))}
              </div>
            )}

            {damageKind === 'pool' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-zinc-500 block mb-1">Target Stat Pool</label>
                  <select
                    value={poolStat}
                    onChange={(e) => setPoolStat(e.target.value as StatName)}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-100"
                  >
                    <option value="might">Might</option>
                    <option value="speed">Speed</option>
                    <option value="intellect">Intellect</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-zinc-500 block mb-1">Pool Damage Amount</label>
                  <input
                    type="number"
                    min={1}
                    value={poolAmount}
                    onChange={(e) => {
                      const parsed = parseInt(e.target.value, 10);
                      setPoolAmount(Math.max(1, Number.isNaN(parsed) ? 1 : parsed));
                    }}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-100"
                  />
                </div>
              </div>
            )}

            <input
              type="text"
              placeholder={
                damageKind === 'special'
                  ? 'Describe special effect (e.g. Paralyzed, knocked prone, poison)'
                  : 'Optional follow-up effect (e.g. Venom: make a Might defense roll, or grabbed)'
              }
              value={specialEffect}
              onChange={(e) => setSpecialEffect(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600"
            />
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
              onClick={handleSubmit}
              disabled={selectedPcIds.length === 0}
              className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg shadow-rose-900/20"
            >
              Call for Defense{selectedPcIds.length > 1 ? ` (${selectedPcIds.length} PCs)` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
