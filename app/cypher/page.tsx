'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  CypherCharacter,
  DiceRollLogEntry,
  DiceRollPreset,
} from '../types/cypher';
import {
  GENRE_OPTIONS,
  createDefaultCypherCharacter,
  formatCharacterSentence,
  isCharacterDead,
} from '../lib/cypherRules';
import { CharacterSheetView } from './components/CharacterSheetView';
import { CharacterSheetEditor } from './components/CharacterSheetEditor';
import { DiceRollerModal } from './components/DiceRollerModal';
import { RollLog } from './components/RollLog';

export default function CypherDashboard() {
  const [characters, setCharacters] = useState<CypherCharacter[]>([]);
  const [activeIds, setActiveIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [rollerPreset, setRollerPreset] = useState<DiceRollPreset | null>(null);
  const [rollLog, setRollLog] = useState<DiceRollLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const fetchCharacters = useCallback(async () => {
    try {
      const res = await fetch('/api/characters');
      const data = await res.json();
      if (!res.ok || !Array.isArray(data)) {
        setError(
          typeof data?.error === 'string' ? data.error : 'Failed to load characters.'
        );
        return;
      }
      setError(null);
      setCharacters(data);
      setActiveIds((prev) =>
        prev.size === 0 && data.length > 0
          ? new Set(data.map((c: CypherCharacter) => c.id))
          : prev
      );
    } catch (err) {
      console.error('Failed to fetch characters:', err);
      setError('Failed to load characters.');
    }
  }, []);

  useEffect(() => {
    fetchCharacters();
  }, [fetchCharacters]);

  const handleLogRoll = useCallback((entry: DiceRollLogEntry) => {
    setRollLog((prev) => [entry, ...prev].slice(0, 40));
  }, []);

  const handleCreateNew = () => {
    setExpandedId(null);
    setEditingId(null);
    setIsCreating(true);
  };

  const createCharacter = async (char: CypherCharacter) => {
    try {
      const res = await fetch('/api/characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(char),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          typeof data?.error === 'string' ? data.error : 'Failed to create character.'
        );
        return;
      }
      setError(null);
      const newChar: CypherCharacter = data;
      setCharacters((prev) => [...prev, newChar]);
      setActiveIds((prev) => new Set([...Array.from(prev), newChar.id]));
      setIsCreating(false);
      setExpandedId(newChar.id);
    } catch (err) {
      console.error('Failed to create character:', err);
      setError('Failed to create character.');
    }
  };

  const toggleActive = (id: string) => {
    const next = new Set(activeIds);
    if (next.has(id)) {
      next.delete(id);
      if (expandedId === id) setExpandedId(null);
    } else {
      next.add(id);
    }
    setActiveIds(next);
  };

  const deleteCharacter = async (id: string) => {
    if (!confirm('Are you sure you want to delete this character?')) return;
    try {
      const res = await fetch(`/api/characters/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(
          typeof data?.error === 'string' ? data.error : 'Failed to delete character.'
        );
        return;
      }
      setError(null);
      setCharacters((prev) => prev.filter((c) => c.id !== id));
      setActiveIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      if (expandedId === id) setExpandedId(null);
    } catch (err) {
      console.error('Failed to delete character:', err);
      setError('Failed to delete character.');
    }
  };

  const persistCharacter = useCallback(async (char: CypherCharacter) => {
    // Optimistically update local state so rapid pool/wound/roll actions feel instantaneous
    setCharacters((prev) => prev.map((c) => (c.id === char.id ? char : c)));
    try {
      const res = await fetch(`/api/characters/${char.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(char),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          typeof data?.error === 'string' ? data.error : 'Failed to update character.'
        );
        return;
      }
      setError(null);
      const updated: CypherCharacter = data;
      setCharacters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      console.error('Failed to update character:', err);
      setError('Failed to update character.');
    }
  }, []);

  const saveCharacterFromEditor = async (char: CypherCharacter) => {
    await persistCharacter(char);
    setEditingId(null);
  };

  const activeCharacters = characters.filter((c) => activeIds.has(c.id));
  const hiddenCharacters = characters.filter((c) => !activeIds.has(c.id));
  const expandedChar = characters.find((c) => c.id === expandedId) ?? null;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-[family-name:var(--font-geist-mono)] pb-8">
      {error && (
        <div className="mx-2 mt-2 flex items-center justify-between gap-2 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300">
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="text-red-400 hover:text-red-200"
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}
      {/* Hidden Characters Drawer */}
      {showHidden && (
        <div className="fixed top-2 right-2 z-40 w-64 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl p-4 overflow-y-auto max-h-[70vh]">
          <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-3">
            Hidden Characters
          </h2>
          {hiddenCharacters.length === 0 && (
            <p className="text-xs text-zinc-600">No hidden characters.</p>
          )}
          <div className="space-y-1.5">
            {hiddenCharacters.map((c) => (
              <div
                key={c.id}
                className="flex justify-between items-center p-2 rounded hover:bg-zinc-800 group"
              >
                <span className="text-xs truncate">{c.name}</span>
                <button
                  onClick={() => toggleActive(c.id)}
                  className="text-xs text-violet-400 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  Activate
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Characters Row */}
      <div className="flex gap-1.5 overflow-x-auto p-1.5 scrollbar-hide items-start">
        {activeCharacters.map((char) => {
          const dead = isCharacterDead(char.wounds);
          return (
            <div
              key={char.id}
              onClick={() => {
                setIsCreating(false);
                setExpandedId(char.id === expandedId ? null : char.id);
              }}
              className={`flex-shrink-0 w-48 p-2 rounded-lg border cursor-pointer transition-all duration-200 ${
                expandedId === char.id
                  ? 'bg-zinc-800 border-violet-500 shadow-[0_0_15px_rgba(139,92,246,0.2)]'
                  : dead
                    ? 'bg-red-950/30 border-red-900 hover:border-red-700'
                    : 'bg-zinc-900 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <div className="flex justify-between items-start mb-1">
                <h3 className="font-bold truncate pr-2 text-sm">{char.name}</h3>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleActive(char.id);
                  }}
                  className="text-zinc-600 hover:text-red-400 transition-colors"
                  title="Hide character"
                >
                  ×
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1 text-[10px] uppercase tracking-tighter text-zinc-500">
                <div>MGT</div>
                <div>SPD</div>
                <div>INT</div>
              </div>
              <div className="grid grid-cols-3 gap-1 text-sm font-bold mb-1.5">
                <div className="text-orange-400">{char.stats.might.currentPool}</div>
                <div className="text-emerald-400">{char.stats.speed.currentPool}</div>
                <div className="text-sky-400">{char.stats.intellect.currentPool}</div>
              </div>
              <div className="flex justify-between items-center text-[10px] text-zinc-500">
                <span>
                  W:{' '}
                  <span className="text-amber-400">{char.wounds.minor.current}</span>/
                  <span className="text-orange-400">{char.wounds.moderate.current}</span>/
                  <span className="text-red-400">{char.wounds.major.current}</span>
                </span>
                <span>
                  XP:{char.advancement.xpCurrent} · T{char.tier}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Management Buttons */}
      <div className="px-2 mb-2 flex flex-wrap gap-2 items-center">
        <button
          onClick={() => setShowHidden(!showHidden)}
          className="px-2.5 py-0.5 rounded border border-zinc-800 text-[11px] text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 transition-all"
        >
          {showHidden ? 'Close Hidden' : `Hidden (${hiddenCharacters.length})`}
        </button>
        <button
          onClick={handleCreateNew}
          className="px-2.5 py-0.5 rounded border border-zinc-800 text-[11px] text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 transition-all"
        >
          + New Character
        </button>
        {expandedChar && (
          <button
            onClick={() =>
              setRollerPreset({
                label: 'Custom d20 Task Roll',
                kind: 'custom',
                stat: 'speed',
                baseDifficulty: 3,
              })
            }
            className="px-2.5 py-0.5 rounded bg-violet-600/90 hover:bg-violet-500 text-white text-[11px] font-bold transition-all"
          >
            Roll d20
          </button>
        )}
        <span className="ml-auto text-[10px] text-zinc-600">OG-CRD 2026 v1</span>
      </div>

      {/* Expanded View / Creation Form */}
      {(expandedChar || isCreating) && (
        <div className="max-w-6xl mx-auto p-1">
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden shadow-2xl">
            {/* Title Bar */}
            <div className="bg-zinc-800/90 px-3 py-2 flex flex-wrap justify-between items-center gap-2 border-b border-zinc-700">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold">
                    {isCreating ? 'New 2026 Cypher Character' : expandedChar?.name}
                  </h2>
                  {!isCreating && expandedChar && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-zinc-400">
                      {GENRE_OPTIONS.find((g) => g.id === expandedChar.genre)?.label ??
                        expandedChar.genre}
                    </span>
                  )}
                </div>
                {!isCreating && expandedChar && (
                  <p className="text-xs text-zinc-400">
                    {formatCharacterSentence(expandedChar)}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                {isCreating ? (
                  <button
                    onClick={() => setIsCreating(false)}
                    className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
                  >
                    Cancel
                  </button>
                ) : (
                  expandedChar && (
                    <>
                      <button
                        onClick={() =>
                          setRollerPreset({
                            label: 'Custom d20 Task Roll',
                            kind: 'custom',
                            stat: 'speed',
                            baseDifficulty: 3,
                          })
                        }
                        className="px-3 py-1 rounded-full bg-violet-600 text-white text-xs font-bold hover:bg-violet-500 transition-colors"
                      >
                        Roll d20
                      </button>
                      <button
                        onClick={() =>
                          setEditingId(editingId === expandedChar.id ? null : expandedChar.id)
                        }
                        className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
                      >
                        {editingId === expandedChar.id ? 'Done' : 'Edit'}
                      </button>
                      <button
                        onClick={() => deleteCharacter(expandedChar.id)}
                        className="px-3 py-1 rounded-full border border-red-900 text-red-400 text-xs hover:bg-red-950/30 transition-colors"
                      >
                        Delete
                      </button>
                    </>
                  )
                )}
              </div>
            </div>

            <div className="p-3">
              {isCreating ? (
                <CharacterSheetEditor
                  character={createDefaultCypherCharacter()}
                  onSave={createCharacter}
                  isNew={true}
                />
              ) : expandedChar && editingId === expandedChar.id ? (
                <CharacterSheetEditor
                  character={expandedChar}
                  onSave={saveCharacterFromEditor}
                />
              ) : (
                expandedChar && (
                  <CharacterSheetView
                    character={expandedChar}
                    onUpdate={persistCharacter}
                    onOpenRoller={setRollerPreset}
                    onLogRoll={handleLogRoll}
                  />
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* Roll History Log */}
      <RollLog entries={rollLog} onClear={() => setRollLog([])} />

      {/* Interactive Dice Roller Modal */}
      {expandedChar && rollerPreset && (
        <DiceRollerModal
          character={expandedChar}
          preset={rollerPreset}
          onClose={() => setRollerPreset(null)}
          onLogRoll={handleLogRoll}
          onUpdateCharacter={persistCharacter}
        />
      )}
    </div>
  );
}
