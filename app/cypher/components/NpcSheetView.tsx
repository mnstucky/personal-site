'use client';

import { useState } from 'react';
import { CypherCharacter, GmTask, NpcTarget, NpcTargetKind } from '../../types/cypher';
import {
  getDifficultyMeta,
  getNpcWoundConversionLabel,
  isNpcDefeated,
} from '../../lib/cypherRules';
import { NpcDefenseModal } from './NpcDefenseModal';

interface NpcSheetViewProps {
  target: NpcTarget;
  characters?: CypherCharacter[];
  onAssignTasks?: (tasks: GmTask[]) => void;
  onUpdate: (updated: NpcTarget) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function NpcSheetView({
  target,
  characters = [],
  onAssignTasks,
  onUpdate,
  onDelete,
  onClose,
}: NpcSheetViewProps) {
  const [showDefenseModal, setShowDefenseModal] = useState(false);
  const defeated = isNpcDefeated(target);
  const diffMeta = getDifficultyMeta(target.level);
  const defaultWound = getNpcWoundConversionLabel(target.level);

  const patch = (partial: Partial<NpcTarget>) => {
    onUpdate({
      ...target,
      ...partial,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleKindChange = (nextKind: NpcTargetKind) => {
    if (nextKind === target.kind) return;
    if (nextKind === 'object') {
      patch({
        kind: 'object',
        armor: target.level,
      });
    } else {
      const defaultHp = target.level * 3;
      patch({
        kind: 'npc',
        maxHealth: target.maxHealth > 0 ? target.maxHealth : defaultHp,
        currentHealth: target.maxHealth > 0 ? target.currentHealth : defaultHp,
        armor: target.armor === target.level ? 0 : target.armor,
      });
    }
  };

  const handleLevelChange = (nextLevel: number) => {
    const clamped = Math.max(0, Math.min(10, Math.round(nextLevel)));
    const wasDefaultHp = target.maxHealth === target.level * 3;
    const wasFullHp = target.currentHealth === target.maxHealth;
    const wasDefaultObjArmor = target.kind === 'object' && target.armor === target.level;

    const updates: Partial<NpcTarget> = { level: clamped };
    if (target.kind === 'npc' && wasDefaultHp) {
      const nextMax = clamped * 3;
      updates.maxHealth = nextMax;
      updates.currentHealth = wasFullHp ? nextMax : Math.min(target.currentHealth, nextMax);
    }
    if (wasDefaultObjArmor) {
      updates.armor = clamped;
    }
    patch(updates);
  };

  const adjustHealth = (delta: number) => {
    const next = Math.max(0, target.currentHealth + delta);
    patch({ currentHealth: next });
  };

  return (
    <div className="w-full bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden shadow-2xl">
      {/* Header */}
      <div className="bg-zinc-800/90 px-3 py-2 flex flex-wrap justify-between items-center gap-2 border-b border-zinc-700">
        <div className="flex-1 min-w-[200px]">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={target.name}
              onChange={(e) => patch({ name: e.target.value })}
              className="bg-transparent text-lg font-bold text-zinc-100 focus:outline-none border-b border-transparent focus:border-rose-500 min-w-0 max-w-full"
              aria-label="Target name"
            />
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded border font-bold uppercase tracking-wider ${
                target.kind === 'object'
                  ? 'bg-amber-950/60 border-amber-700/60 text-amber-300'
                  : 'bg-rose-950/60 border-rose-700/60 text-rose-300'
              }`}
            >
              {target.kind === 'object' ? 'Object' : 'NPC'}
            </span>
            {defeated && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-950 border border-red-800 text-red-300 font-bold uppercase">
                {target.kind === 'object' ? 'Cleared' : 'Defeated'}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400">
            Level {target.level} ·{' '}
            {target.level === 0 ? 'Routine (Auto)' : `Target Number ${target.level * 3}`} (
            {diffMeta.label})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAssignTasks && (
            <button
              type="button"
              onClick={() => setShowDefenseModal(true)}
              className="px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors shadow shadow-rose-900/30"
              title="Call for a defense roll from one or more PCs using this target's level"
            >
              Call for Defense
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => onDelete(target.id)}
            className="px-3 py-1 rounded-full border border-red-900 text-red-400 text-xs hover:bg-red-950/30 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-3 space-y-4">
        {/* Kind & Core Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Level / Difficulty */}
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Level (Difficulty)
              </span>
              <span className="text-xs font-bold text-rose-300">
                TN {target.level * 3}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleLevelChange(target.level - 1)}
                className="px-2.5 py-1 rounded bg-zinc-900 border border-zinc-700 text-sm hover:bg-zinc-800"
              >
                −
              </button>
              <span className="flex-1 text-center text-2xl font-extrabold text-zinc-100">
                {target.level}
              </span>
              <button
                type="button"
                onClick={() => handleLevelChange(target.level + 1)}
                className="px-2.5 py-1 rounded bg-zinc-900 border border-zinc-700 text-sm hover:bg-zinc-800"
              >
                +
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              value={target.level}
              onChange={(e) => handleLevelChange(parseInt(e.target.value, 10))}
              className="w-full accent-rose-500 cursor-pointer"
            />
            <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={!!target.revealTarget}
                onChange={(e) => patch({ revealTarget: e.target.checked })}
                className="accent-rose-500"
              />
              Show target number to PCs
            </label>
            <div className="flex gap-1 pt-1">
              <button
                type="button"
                onClick={() => handleKindChange('npc')}
                className={`flex-1 py-1 rounded text-[10px] font-bold border ${
                  target.kind === 'npc'
                    ? 'bg-rose-950/50 border-rose-600/70 text-rose-200'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                }`}
              >
                NPC
              </button>
              <button
                type="button"
                onClick={() => handleKindChange('object')}
                className={`flex-1 py-1 rounded text-[10px] font-bold border ${
                  target.kind === 'object'
                    ? 'bg-amber-950/50 border-amber-600/70 text-amber-200'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Object
              </button>
            </div>
          </div>

          {/* Health (NPC) or Integrity note (Object) */}
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                {target.kind === 'object' ? 'Object Damage Rule' : 'Health (Default 3×Lvl)'}
              </span>
              {target.kind === 'npc' && (
                <button
                  type="button"
                  onClick={() =>
                    patch({ maxHealth: target.level * 3, currentHealth: target.level * 3 })
                  }
                  className="text-[10px] text-zinc-500 hover:text-zinc-300"
                >
                  Reset 3×Lvl
                </button>
              )}
            </div>

            {target.kind === 'object' ? (
              <p className="text-xs text-zinc-400 leading-relaxed">
                Objects have Armor equal to their level ({target.armor}). Damage above Armor
                reduces the object&apos;s level until it reaches 0 (clearing it becomes routine).
              </p>
            ) : (
              <>
                <div className="flex items-center justify-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={target.currentHealth}
                    onChange={(e) => {
                      const parsed = parseInt(e.target.value, 10);
                      patch({ currentHealth: Math.max(0, Number.isNaN(parsed) ? 0 : parsed) });
                    }}
                    className={`w-16 text-center text-2xl font-extrabold bg-zinc-900 border rounded px-1 py-0.5 ${
                      defeated
                        ? 'border-red-700 text-red-400'
                        : 'border-zinc-700 text-emerald-300'
                    }`}
                  />
                  <span className="text-zinc-500 text-lg">/</span>
                  <input
                    type="number"
                    min={0}
                    value={target.maxHealth}
                    onChange={(e) => {
                      const parsed = parseInt(e.target.value, 10);
                      patch({ maxHealth: Math.max(0, Number.isNaN(parsed) ? 0 : parsed) });
                    }}
                    className="w-16 text-center text-lg font-bold bg-zinc-900 border border-zinc-700 rounded px-1 py-1 text-zinc-300"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => adjustHealth(-5)}
                    className="py-1 rounded bg-red-950/50 border border-red-900/60 text-red-300 text-xs font-bold hover:bg-red-900/50"
                  >
                    −5
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustHealth(-1)}
                    className="py-1 rounded bg-red-950/40 border border-red-900/50 text-red-300 text-xs font-bold hover:bg-red-900/40"
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustHealth(1)}
                    className="py-1 rounded bg-emerald-950/40 border border-emerald-900/50 text-emerald-300 text-xs font-bold hover:bg-emerald-900/40"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustHealth(5)}
                    className="py-1 rounded bg-emerald-950/50 border border-emerald-900/60 text-emerald-300 text-xs font-bold hover:bg-emerald-900/50"
                  >
                    +5
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => patch({ currentHealth: 0 })}
                    className="flex-1 py-1 rounded border border-zinc-800 text-[10px] text-zinc-400 hover:text-red-300 hover:border-red-900"
                  >
                    Defeat (0)
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ currentHealth: target.maxHealth })}
                    className="flex-1 py-1 rounded border border-zinc-800 text-[10px] text-zinc-400 hover:text-emerald-300 hover:border-emerald-900"
                  >
                    Full Health
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Armor & Guarding */}
          <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Armor
              </span>
              {target.kind === 'object' && (
                <button
                  type="button"
                  onClick={() => patch({ armor: target.level })}
                  className="text-[10px] text-zinc-500 hover:text-zinc-300"
                >
                  Match Lvl
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => patch({ armor: Math.max(0, target.armor - 1) })}
                className="px-2.5 py-1 rounded bg-zinc-900 border border-zinc-700 text-sm hover:bg-zinc-800"
              >
                −
              </button>
              <span className="flex-1 text-center text-2xl font-extrabold text-zinc-100">
                {target.armor}
              </span>
              <button
                type="button"
                onClick={() => patch({ armor: target.armor + 1 })}
                className="px-2.5 py-1 rounded bg-zinc-900 border border-zinc-700 text-sm hover:bg-zinc-800"
              >
                +
              </button>
            </div>
            <p className="text-[10px] text-zinc-500">
              Subtracted from physical damage (min 0). Mental &amp; some unusual attacks ignore
              Armor.
            </p>
            {target.kind === 'npc' && (
              <label className="flex items-start gap-2 pt-1.5 border-t border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!target.guarding}
                  onChange={(e) => patch({ guarding: e.target.checked })}
                  className="mt-0.5 accent-amber-500"
                />
                <span className="text-[11px] text-zinc-300">
                  <strong>Guarding</strong>
                  <span className="block text-[10px] text-zinc-500">
                    PCs must succeed on a hindered Speed task, or their action fails.
                  </span>
                </span>
              </label>
            )}
          </div>
        </div>

        {/* Optional Notes */}
        <div className="p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-1.5">
          <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 block">
            Notes (Optional)
          </label>
          <textarea
            value={target.notes ?? ''}
            onChange={(e) => patch({ notes: e.target.value })}
            rows={2}
            placeholder="Special traits, resistances, conditions, modifications..."
            className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600"
          />
        </div>

        {/* Helper Text Only: Converting Legacy Creature Damage to Wounds */}
        <div className="p-3 rounded-lg bg-zinc-950/40 border border-zinc-800/80 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
              Converting Legacy Creature Damage to Wounds (Reference)
            </h3>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
              Lvl {target.level} → typically <strong>{defaultWound}</strong> wound
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div className="p-2 rounded bg-zinc-900/60 border border-zinc-800 text-center">
              <div className="font-bold text-zinc-200">Lvl 1–3</div>
              <div className="text-zinc-400">1–4 Pool Dmg</div>
              <div className="text-amber-300 font-semibold mt-0.5">Minor Wound</div>
            </div>
            <div className="p-2 rounded bg-zinc-900/60 border border-zinc-800 text-center">
              <div className="font-bold text-zinc-200">Lvl 4–7</div>
              <div className="text-zinc-400">5–8 Pool Dmg</div>
              <div className="text-orange-300 font-semibold mt-0.5">Moderate Wound</div>
            </div>
            <div className="p-2 rounded bg-zinc-900/60 border border-zinc-800 text-center">
              <div className="font-bold text-zinc-200">Lvl 8+</div>
              <div className="text-zinc-400">9+ Pool Dmg</div>
              <div className="text-red-300 font-semibold mt-0.5">Major Wound</div>
            </div>
          </div>
          <p className="text-[10px] text-zinc-500">
            Reference only for converting older Cypher stat blocks. Special attacks (poison,
            psychic blasts) may drain stat Pools directly before overflowing into wounds.
          </p>
        </div>
      </div>

      {showDefenseModal && onAssignTasks && (
        <NpcDefenseModal
          npc={target}
          characters={characters}
          onClose={() => setShowDefenseModal(false)}
          onAssignTasks={onAssignTasks}
        />
      )}
    </div>
  );
}
