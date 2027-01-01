'use client';

import type { CypherItem } from '../../../types/cypher';
import {
  PRESET_EASE_MODIFIERS,
  formatEaseStepDelta,
} from '../../../lib/cypherRules';

interface RollPresetsAndCyphersProps {
  cyphers: CypherItem[];
  showPresetMods: boolean;
  onToggleShowPresetMods: () => void;
  selectedPresetModLabels: string[];
  onTogglePresetModifier: (label: string, easeSteps: number) => void;
  showCyphersDrawer: boolean;
  onToggleShowCyphersDrawer: () => void;
  onUseCypher: (cypherId: string) => void;
}

export function RollPresetsAndCyphers({
  cyphers,
  showPresetMods,
  onToggleShowPresetMods,
  selectedPresetModLabels,
  onTogglePresetModifier,
  showCyphersDrawer,
  onToggleShowCyphersDrawer,
  onUseCypher,
}: RollPresetsAndCyphersProps) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onToggleShowPresetMods}
          className={`px-2 py-1 rounded border text-[10px] font-bold transition-colors ${
            showPresetMods || selectedPresetModLabels.length > 0
              ? 'bg-amber-950/40 border-amber-700/70 text-amber-200'
              : 'bg-zinc-950/50 border-zinc-800 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {showPresetMods ? '▾' : '▸'} Situational Presets
          {selectedPresetModLabels.length > 0 ? ` (${selectedPresetModLabels.length})` : ''}
        </button>
        {cyphers.length > 0 && (
          <button
            type="button"
            onClick={onToggleShowCyphersDrawer}
            className={`px-2 py-1 rounded border text-[10px] font-bold transition-colors ${
              showCyphersDrawer
                ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-200'
                : 'bg-zinc-950/50 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {showCyphersDrawer ? '▾' : '▸'} Carried Cyphers ({cyphers.length})
          </button>
        )}
      </div>

      {showPresetMods && (
        <div className="p-2.5 rounded-lg bg-zinc-950/50 border border-zinc-800 flex flex-wrap gap-1.5">
          {PRESET_EASE_MODIFIERS.map((mod) => {
            const active = selectedPresetModLabels.includes(mod.label);
            const isEase = mod.easeSteps > 0;
            return (
              <button
                key={mod.label}
                type="button"
                onClick={() => onTogglePresetModifier(mod.label, mod.easeSteps)}
                className={`px-2 py-1 rounded border text-[10px] font-semibold transition-colors ${
                  active
                    ? isEase
                      ? 'bg-emerald-700/40 border-emerald-500 text-emerald-100'
                      : 'bg-red-800/40 border-red-500 text-red-100'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-zinc-500'
                }`}
              >
                {mod.label} ({formatEaseStepDelta(mod.easeSteps)})
              </button>
            );
          })}
        </div>
      )}

      {showCyphersDrawer && cyphers.length > 0 && (
        <div className="p-2.5 rounded-lg bg-zinc-950/50 border border-emerald-800/40 space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
            Carried Cyphers (Standard / Subtle are instant — no action)
          </div>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {[...cyphers]
              .sort((a, b) => (a.kind === 'subtle' ? -1 : 1) - (b.kind === 'subtle' ? -1 : 1))
              .map((c) => (
                <div
                  key={c.id}
                  className="flex items-start justify-between gap-2 p-1.5 rounded bg-zinc-900/70 border border-zinc-800 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-zinc-100">{c.name}</span>
                      <span className="text-[9px] px-1 py-0.5 rounded bg-zinc-800 text-zinc-400 capitalize">
                        {c.kind} · Lvl {c.level}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-400 line-clamp-2">{c.effect}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUseCypher(c.id)}
                    className="px-2 py-0.5 rounded bg-emerald-700/80 hover:bg-emerald-600 text-white text-[10px] font-bold shrink-0"
                  >
                    Use
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}
    </>
  );
}
