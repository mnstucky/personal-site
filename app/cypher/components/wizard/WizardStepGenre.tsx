'use client';

import type { GenreId } from '../../../types/cypher';
import { GENRE_OPTIONS } from '../../../lib/cypherRules';
import { WIZARD_INPUT_CLS as inputCls } from '../../constants';
import { SectionHeading } from '../ui/SectionCard';

interface WizardStepGenreProps {
  name: string;
  onNameChange: (value: string) => void;
  playerName: string;
  onPlayerNameChange: (value: string) => void;
  genre: GenreId;
  onGenreChange: (value: GenreId) => void;
  background: string;
  onBackgroundChange: (value: string) => void;
}

export function WizardStepGenre({
  name,
  onNameChange,
  playerName,
  onPlayerNameChange,
  genre,
  onGenreChange,
  background,
  onBackgroundChange,
}: WizardStepGenreProps) {
  return (
    <div className="space-y-3">
      <SectionHeading>Step 1: Identity &amp; Character Genre</SectionHeading>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400">
            Character Name
          </span>
          <input
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            className={inputCls}
            placeholder="e.g. Lira Vance"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400">
            Player Name (Optional)
          </span>
          <input
            value={playerName}
            onChange={(e) => onPlayerNameChange(e.target.value)}
            className={inputCls}
            placeholder="Your name"
          />
        </label>
      </div>

      <div className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wider text-zinc-400">
          Choose Genre (guides matching Types &amp; Species; never locks the group)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {GENRE_OPTIONS.map((g) => {
            const active = genre === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onGenreChange(g.id)}
                className={`p-2.5 rounded-lg border text-left transition-colors ${
                  active
                    ? 'bg-violet-950/50 border-violet-500 text-zinc-100 font-bold'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                <div className="text-xs">{g.label}</div>
              </button>
            );
          })}
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-[10px] uppercase tracking-wider text-zinc-400">
          Background / Concept (Optional)
        </span>
        <textarea
          value={background}
          onChange={(e) => onBackgroundChange(e.target.value)}
          rows={2}
          className={inputCls}
          placeholder="Quick character hook or backstory…"
        />
      </label>
    </div>
  );
}
