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
  const [showRollSidebar, setShowRollSidebar] = useState(true);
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
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100 font-[family-name:var(--font-geist-mono)]">
      {/* Condensed Top Bar: Character Quick Switcher + Actions */}
      <header className="sticky top-0 z-30 h-11 bg-zinc-950/95 backdrop-blur border-b border-zinc-800 px-2 flex items-center gap-2">
        {/* Character Name Quick Switcher */}
        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto scrollbar-hide">
          {activeCharacters.length === 0 ? (
            <span className="text-[11px] text-zinc-600 px-1 whitespace-nowrap">
              No active characters
            </span>
          ) : (
            activeCharacters.map((char) => {
              const dead = isCharacterDead(char.wounds);
              const isSelected = expandedId === char.id;
              return (
                <div
                  key={char.id}
                  onClick={() => {
                    setIsCreating(false);
                    setExpandedId(char.id === expandedId ? null : char.id);
                  }}
                  className={`flex-shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer transition-colors text-xs ${
                    isSelected
                      ? 'bg-zinc-800 border-violet-500 text-zinc-100 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
                      : dead
                        ? 'bg-red-950/30 border-red-900 text-red-200 hover:border-red-700'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                  }`}
                >
                  <span className="font-medium truncate max-w-[140px]">
                    {char.name}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleActive(char.id);
                    }}
                    className="text-zinc-600 hover:text-red-400 transition-colors leading-none"
                    title="Hide character"
                    aria-label={`Hide ${char.name}`}
                  >
                    ×
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex-shrink-0 flex items-center gap-1.5 relative">
          <button
            onClick={() => setShowHidden(!showHidden)}
            className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors whitespace-nowrap ${
              showHidden
                ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
                : 'border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
            }`}
          >
            {showHidden ? 'Close Hidden' : `Hidden (${hiddenCharacters.length})`}
          </button>
          <button
            onClick={handleCreateNew}
            className="px-2.5 py-1 rounded-md border border-zinc-800 text-[11px] text-zinc-300 hover:text-zinc-100 hover:border-zinc-700 transition-colors whitespace-nowrap"
          >
            New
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
              className="px-2.5 py-1 rounded-md bg-violet-600/90 hover:bg-violet-500 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
            >
              Roll d20
            </button>
          )}

          {/* Hidden Characters Drawer */}
          {showHidden && (
            <div className="absolute top-full right-0 mt-1.5 z-40 w-64 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl p-3 overflow-y-auto max-h-[70vh]">
              <h2 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">
                Hidden Characters
              </h2>
              {hiddenCharacters.length === 0 && (
                <p className="text-xs text-zinc-600">No hidden characters.</p>
              )}
              <div className="space-y-1">
                {hiddenCharacters.map((c) => (
                  <div
                    key={c.id}
                    className="flex justify-between items-center p-1.5 rounded hover:bg-zinc-800 group"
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
        </div>
      </header>

      {/* Main Content + Desktop Collapsible Activity Sidebar */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Character Sheet Area */}
        <main className="flex-1 min-w-0 p-2 pb-8 lg:pb-4">
          {error && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300">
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

          {expandedChar || isCreating ? (
            <div className="w-full bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden shadow-2xl">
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
          ) : (
            <div className="flex items-center justify-center h-48 rounded-lg border border-dashed border-zinc-800 text-xs text-zinc-500">
              Select a character from the top bar or click New.
            </div>
          )}

          {/* Mobile / Tablet Inline Roll Log */}
          <div className="lg:hidden">
            <RollLog entries={rollLog} onClear={() => setRollLog([])} variant="inline" />
          </div>
        </main>

        {/* Desktop Right Collapsible Activity Rolls Sidebar */}
        <div className="hidden lg:flex flex-shrink-0 sticky top-11 h-[calc(100vh-2.75rem)]">
          {showRollSidebar ? (
            <aside className="w-80 h-full">
              <RollLog
                entries={rollLog}
                onClear={() => setRollLog([])}
                variant="sidebar"
                onCollapse={() => setShowRollSidebar(false)}
              />
            </aside>
          ) : (
            <button
              onClick={() => setShowRollSidebar(true)}
              className="w-9 h-full border-l border-zinc-800 bg-zinc-900/50 hover:bg-zinc-900 text-zinc-400 hover:text-zinc-200 flex flex-col items-center justify-start pt-3 gap-2 transition-colors"
              title="Expand activity rolls"
              aria-label="Expand activity rolls sidebar"
            >
              <span className="text-xs leading-none">«</span>
              <span className="text-[10px] font-bold uppercase tracking-widest [writing-mode:vertical-rl]">
                Rolls{rollLog.length > 0 ? ` (${rollLog.length})` : ''}
              </span>
            </button>
          )}
        </div>
      </div>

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
