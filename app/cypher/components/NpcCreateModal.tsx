'use client';

import { useState } from 'react';
import { NpcTarget, NpcTargetKind } from '../../types/cypher';
import { createNpcTarget, getDifficultyMeta } from '../../lib/cypherRules';

interface NpcCreateModalProps {
  onClose: () => void;
  onCreate: (npc: NpcTarget) => void;
}

export function NpcCreateModal({ onClose, onCreate }: NpcCreateModalProps) {
  const [name, setName] = useState('');
  const [level, setLevel] = useState(3);
  const [kind, setKind] = useState<NpcTargetKind>('npc');
  const [revealTarget, setRevealTarget] = useState(false);

  const diffMeta = getDifficultyMeta(level);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = createNpcTarget({
      name: name.trim() || (kind === 'object' ? `Object (Lvl ${level})` : `NPC (Lvl ${level})`),
      level,
      kind,
      revealTarget,
    });
    onCreate(target);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl text-zinc-100 overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 bg-zinc-800/80 border-b border-zinc-700">
          <div>
            <h2 className="text-sm font-bold">New Target</h2>
            <p className="text-[11px] text-zinc-400">
              Defaults set Target Number, Health, and Armor automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white text-xl leading-none px-1"
            aria-label="Close modal"
          >
            &times;
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Kind Toggle */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setKind('npc')}
              className={`py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                kind === 'npc'
                  ? 'bg-rose-950/50 border-rose-500/70 text-rose-200'
                  : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              NPC / Creature
            </button>
            <button
              type="button"
              onClick={() => setKind('object')}
              className={`py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                kind === 'object'
                  ? 'bg-amber-950/50 border-amber-500/70 text-amber-200'
                  : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              Object / Obstacle
            </button>
          </div>

          {/* Name */}
          <div>
            <label className="text-[10px] uppercase tracking-widest text-zinc-500 block mb-1">
              Name
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={kind === 'object' ? 'e.g. Locked Door' : 'e.g. Goblin Raider'}
              className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-rose-500"
            />
          </div>

          {/* Level / Difficulty */}
          <div>
            <div className="flex items-baseline justify-between mb-1">
              <label className="text-[10px] uppercase tracking-widest text-zinc-500">
                Level / Difficulty
              </label>
              <span className="text-xs font-bold text-rose-300">
                Lvl {level} · {level === 0 ? 'Routine' : `TN ${level * 3}`} ({diffMeta.label})
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              value={level}
              onChange={(e) => setLevel(parseInt(e.target.value, 10))}
              className="w-full accent-rose-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
              <span>
                Default Health:{' '}
                <strong className="text-zinc-300">
                  {kind === 'npc' ? level * 3 : '—'}
                </strong>
              </span>
              <span>
                Default Armor:{' '}
                <strong className="text-zinc-300">
                  {kind === 'object' ? level : 0}
                </strong>
              </span>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={revealTarget}
              onChange={(e) => setRevealTarget(e.target.checked)}
              className="accent-rose-500"
            />
            Show target number to PCs
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
            >
              Add to Top Bar
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
