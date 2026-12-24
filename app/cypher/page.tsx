'use client';

import { useState, useEffect, useCallback } from 'react';
import { Character, DamageTrack, SkillLevel, StatType } from '../types/cypher';

export default function CypherDashboard() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [activeIds, setActiveIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchCharacters = useCallback(async () => {
    try {
      const res = await fetch('/api/characters');
      const data = await res.json();
      if (!res.ok || !Array.isArray(data)) {
        const message = typeof data?.error === 'string' ? data.error : `Failed to load characters (${res.status})`;
        console.error('Failed to fetch characters:', message);
        setError(message);
        return;
      }
      setError(null);
      setCharacters(data);
      // Initially, make all characters active if it's the first load
      if (activeIds.size === 0 && data.length > 0) {
        setActiveIds(new Set(data.map((c: Character) => c.id)));
      }
    } catch (error) {
      console.error('Failed to fetch characters:', error);
      setError('Failed to fetch characters.');
    }
  }, [activeIds.size]);

  useEffect(() => {
    fetchCharacters();
  }, [fetchCharacters]);

  const handleCreateNew = () => {
    setExpandedId(null);
    setEditingId(null);
    setIsCreating(true);
  };

  const cancelCreate = () => {
    setIsCreating(false);
  };

  const createCharacter = async (char: Character) => {
    try {
      const res = await fetch('/api/characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(char),
      });
      const newChar = await res.json();
      if (!res.ok) {
        setError(typeof newChar?.error === 'string' ? newChar.error : `Failed to create character (${res.status})`);
        return;
      }
      setError(null);
      setCharacters([...characters, newChar]);
      setActiveIds(new Set([...Array.from(activeIds), newChar.id]));
      setIsCreating(false);
      setExpandedId(newChar.id);
    } catch (error) {
      console.error('Failed to create character:', error);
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
        setError(typeof data?.error === 'string' ? data.error : `Failed to delete character (${res.status})`);
        return;
      }
      setError(null);
      setCharacters(characters.filter(c => c.id !== id));
      const next = new Set(activeIds);
      next.delete(id);
      setActiveIds(next);
      if (expandedId === id) setExpandedId(null);
    } catch (error) {
      console.error('Failed to delete character:', error);
      setError('Failed to delete character.');
    }
  };

  const saveCharacter = async (char: Character) => {
    try {
      const res = await fetch(`/api/characters/${char.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(char),
      });
      const updated = await res.json();
      if (!res.ok) {
        setError(typeof updated?.error === 'string' ? updated.error : `Failed to update character (${res.status})`);
        return;
      }
      setError(null);
      setCharacters(characters.map(c => c.id === updated.id ? updated : c));
      setEditingId(null);
    } catch (error) {
      console.error('Failed to update character:', error);
      setError('Failed to update character.');
    }
  };

  const removeCypher = async (characterId: string, cypherId: string) => {
    const character = characters.find(c => c.id === characterId);
    if (!character || !character.cyphers) return;

    const updatedCyphers = character.cyphers.filter(c => c.id !== cypherId);
    const updatedChar = { ...character, cyphers: updatedCyphers };

    try {
      const res = await fetch(`/api/characters/${characterId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedChar),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(typeof data?.error === 'string' ? data.error : `Failed to remove cypher (${res.status})`);
        return;
      }
      setError(null);
      setCharacters(characters.map(c => c.id === data.id ? data : c));
    } catch (error) {
      console.error('Failed to remove cypher:', error);
      setError('Failed to remove cypher.');
    }
  };

  const removeArtifact = async (characterId: string, artifactId: string) => {
    const character = characters.find(c => c.id === characterId);
    if (!character || !character.artifacts) return;

    const updatedArtifacts = character.artifacts.filter(a => a.id !== artifactId);
    const updatedChar = { ...character, artifacts: updatedArtifacts };

    try {
      const res = await fetch(`/api/characters/${characterId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedChar),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(typeof data?.error === 'string' ? data.error : `Failed to remove artifact (${res.status})`);
        return;
      }
      setError(null);
      setCharacters(characters.map(c => c.id === data.id ? data : c));
    } catch (error) {
      console.error('Failed to remove artifact:', error);
      setError('Failed to remove artifact.');
    }
  };

  const removeItem = async (characterId: string, itemId: string) => {
    const character = characters.find(c => c.id === characterId);
    if (!character || !character.inventory) return;

    const updatedInventory = character.inventory.filter(i => i.id !== itemId);
    const updatedChar = { ...character, inventory: updatedInventory };

    try {
      const res = await fetch(`/api/characters/${characterId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedChar),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(typeof data?.error === 'string' ? data.error : `Failed to remove item (${res.status})`);
        return;
      }
      setError(null);
      setCharacters(characters.map(c => c.id === data.id ? data : c));
    } catch (error) {
      console.error('Failed to remove item:', error);
      setError('Failed to remove item.');
    }
  };

  const activeCharacters = characters.filter(c => activeIds.has(c.id));
  const hiddenCharacters = characters.filter(c => !activeIds.has(c.id));
  const expandedChar = characters.find(c => c.id === expandedId);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-[family-name:var(--font-geist-mono)]">
      {error && (
        <div className="mx-2 mt-2 flex items-center justify-between gap-2 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-200">×</button>
        </div>
      )}
      {/* Hidden Characters List */}
      {showHidden && (
        <div className="fixed top-2 right-2 z-50 w-64 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl p-4 overflow-y-auto max-h-[70vh]">
          <h2 className="text-sm font-bold text-zinc-500 uppercase tracking-widest mb-4">Hidden Characters</h2>
          {hiddenCharacters.length === 0 && <p className="text-xs text-zinc-600">No hidden characters.</p>}
          <div className="space-y-2">
            {hiddenCharacters.map(c => (
              <div key={c.id} className="flex justify-between items-center p-2 rounded hover:bg-zinc-800 group">
                <span className="text-sm">{c.name}</span>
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
      <div className="flex gap-1 overflow-x-auto p-1 scrollbar-hide items-start">
        {activeCharacters.map(char => (
          <div
            key={char.id}
            onClick={() => setExpandedId(char.id === expandedId ? null : char.id)}
            className={`flex-shrink-0 w-44 p-2 rounded-lg border cursor-pointer transition-all duration-300 ${
              expandedId === char.id
                ? 'bg-zinc-800 border-violet-500 shadow-[0_0_15px_rgba(139,92,246,0.2)]'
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
              >
                ×
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1 text-[11px] uppercase tracking-tighter text-zinc-500 mb-0.5">
              <div>MGT</div>
              <div>SPD</div>
              <div>INT</div>
            </div>
            <div className="grid grid-cols-3 gap-1 text-sm font-bold mb-1.5">
              <div className="text-orange-400">{char.mightPool}</div>
              <div className="text-emerald-400">{char.speedPool}</div>
              <div className="text-sky-400">{char.intellectPool}</div>
            </div>
            <div className="flex justify-between items-center text-[11px] text-zinc-500">
              <span>XP: {char.xp}</span>
              <span>T{char.tier}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Management Buttons below row */}
      <div className="px-2 mb-2 flex gap-2">
        <button
          onClick={() => setShowHidden(!showHidden)}
          className="px-2 py-0.5 rounded border border-zinc-800 text-[11px] text-zinc-500 hover:text-zinc-300 hover:border-zinc-700 transition-all"
        >
          {showHidden ? 'Close Hidden' : `Hidden (${hiddenCharacters.length})`}
        </button>
        <button
          onClick={handleCreateNew}
          className="px-2 py-0.5 rounded border border-zinc-800 text-[11px] text-zinc-500 hover:text-zinc-300 hover:border-zinc-700 transition-all"
        >
          New Character
        </button>
      </div>

      {/* Expanded View / Creation Form */}
      {(expandedChar || isCreating) && (
        <div className="max-w-6xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500 p-1">
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden shadow-2xl">
            {/* Title Bar */}
            <div className="bg-zinc-800 px-3 py-1.5 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-bold">{isCreating ? 'New Character' : expandedChar?.name}</h2>
                {!isCreating && expandedChar && (
                  <p className="text-sm text-zinc-400">
                    A {expandedChar.descriptor} {expandedChar.type} who {expandedChar.focus}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                {isCreating ? (
                  <button
                    onClick={cancelCreate}
                    className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
                  >
                    Cancel
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => expandedChar && setEditingId(editingId === expandedChar.id ? null : expandedChar.id)}
                      className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
                    >
                      {editingId === expandedChar?.id ? 'Cancel' : 'Edit'}
                    </button>
                    <button
                      onClick={() => expandedChar && deleteCharacter(expandedChar.id)}
                      className="px-3 py-1 rounded-full border border-red-900 text-red-400 text-xs hover:bg-red-950/30 transition-colors"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="p-3">
              {isCreating ? (
                <CharacterEditForm 
                  character={{
                    id: '',
                    name: '',
                    descriptor: '',
                    type: '',
                    focus: '',
                    tier: 1,
                    effort: 1,
                    xp: 0,
                    mightPool: 10,
                    mightMax: 10,
                    mightEdge: 0,
                    speedPool: 10,
                    speedMax: 10,
                    speedEdge: 0,
                    intellectPool: 10,
                    intellectMax: 10,
                    intellectEdge: 0,
                    recoveryRollsUsed: 0,
                    damageTrack: DamageTrack.HALE,
                    armor: 0,
                    createdAt: '',
                    updatedAt: '',
                    skills: [],
                    abilities: [],
                    cyphers: [],
                    artifacts: [],
                    inventory: []
                  }} 
                  onSave={createCharacter} 
                  isNew={true}
                />
              ) : (
                editingId === expandedChar?.id ? (
                  <CharacterEditForm character={expandedChar!} onSave={saveCharacter} />
                ) : (
                  <CharacterDetails 
                    character={expandedChar!} 
                    onRemoveCypher={removeCypher} 
                    onRemoveArtifact={removeArtifact}
                    onRemoveItem={removeItem}
                  />
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CharacterDetails({ 
  character, 
  onRemoveCypher, 
  onRemoveArtifact,
  onRemoveItem
}: { 
  character: Character, 
  onRemoveCypher: (charId: string, cypherId: string) => void,
  onRemoveArtifact: (charId: string, artifactId: string) => void,
  onRemoveItem: (charId: string, itemId: string) => void
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Column 1: Stats & Core */}
      <div className="space-y-4">
        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Stats & Pools</h3>
          <div className="space-y-2">
            <StatRow label="Might" pool={character.mightPool} max={character.mightMax} edge={character.mightEdge} color="text-orange-400" />
            <StatRow label="Speed" pool={character.speedPool} max={character.speedMax} edge={character.speedEdge} color="text-emerald-400" />
            <StatRow label="Intellect" pool={character.intellectPool} max={character.intellectMax} edge={character.intellectEdge} color="text-sky-400" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <InfoBox label="Tier" value={character.tier} />
          <InfoBox label="Effort" value={character.effort} />
          <InfoBox label="XP" value={character.xp} />
        </div>

        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">State</h3>
          <div className="grid grid-cols-2 gap-2">
            <InfoBox label="Damage Track" value={character.damageTrack} />
            <InfoBox label="Armor" value={character.armor} />
          </div>
        </div>
      </div>

      {/* Column 2: Skills & Abilities */}
      <div className="space-y-4">
        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Skills</h3>
          <div className="flex flex-wrap gap-1">
            {character.skills?.map(s => (
              <span key={s.id} className="px-2 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-xs">
                {s.name} <span className="text-[9px] text-violet-400 ml-1">{s.level}</span>
              </span>
            ))}
            {(!character.skills || character.skills.length === 0) && <p className="text-zinc-600 italic text-xs">No skills listed.</p>}
          </div>
        </div>

        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Special Abilities</h3>
          <div className="space-y-2">
            {character.abilities?.map(a => (
              <div key={a.id} className="p-2 bg-zinc-800/50 border border-zinc-800 rounded">
                <div className="flex justify-between items-start mb-0.5">
                  <h4 className="font-bold text-xs text-zinc-100">{a.name}</h4>
                  {a.cost > 0 && <span className="text-[9px] bg-zinc-700 px-1.5 py-0.2 rounded text-zinc-300">{a.cost} {a.statType}</span>}
                </div>
                <p className="text-xs text-zinc-400">{a.description}</p>
              </div>
            ))}
            {(!character.abilities || character.abilities.length === 0) && <p className="text-zinc-600 italic text-xs">No special abilities listed.</p>}
          </div>
        </div>

        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Cyphers</h3>
          <div className="space-y-2">
            {character.cyphers?.map(c => (
              <div key={c.id} className="p-2 bg-zinc-800/50 border border-zinc-800 rounded group relative">
                <div className="flex justify-between items-start mb-0.5">
                  <h4 className="font-bold text-xs text-zinc-100">{c.name} <span className="text-zinc-500 font-normal ml-1">Lvl {c.level}</span></h4>
                  <button
                    onClick={() => onRemoveCypher(character.id, c.id)}
                    className="text-[9px] bg-zinc-700 hover:bg-zinc-600 px-1.5 py-0.5 rounded text-zinc-400 hover:text-red-400 transition-colors"
                  >
                    Use/Discard
                  </button>
                </div>
                <p className="text-xs text-zinc-400">{c.effect}</p>
              </div>
            ))}
            {(!character.cyphers || character.cyphers.length === 0) && <p className="text-zinc-600 italic text-xs">No cyphers listed.</p>}
          </div>
        </div>

        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Artifacts</h3>
          <div className="space-y-2">
            {character.artifacts?.map(art => (
              <div key={art.id} className="p-2 bg-zinc-800/50 border border-zinc-800 rounded group relative">
                <div className="flex justify-between items-start mb-0.5">
                  <h4 className="font-bold text-xs text-zinc-100">{art.name} <span className="text-zinc-500 font-normal ml-1">Lvl {art.level}</span></h4>
                  <button
                    onClick={() => onRemoveArtifact(character.id, art.id)}
                    className="text-[9px] bg-zinc-700 hover:bg-zinc-600 px-1.5 py-0.5 rounded text-zinc-400 hover:text-red-400 transition-colors"
                  >
                    Remove
                  </button>
                </div>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-[9px] bg-red-950/30 px-1.5 py-0.2 rounded text-red-400 border border-red-900/30">Depletion: {art.depletion}</span>
                </div>
                <p className="text-xs text-zinc-400">{art.effect}</p>
              </div>
            ))}
            {(!character.artifacts || character.artifacts.length === 0) && <p className="text-zinc-600 italic text-xs">No artifacts listed.</p>}
          </div>
        </div>

        <div>
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Inventory</h3>
          <div className="space-y-1">
            {character.inventory?.map(item => (
              <div key={item.id} className="flex justify-between items-center p-1.5 bg-zinc-800/30 border border-zinc-800 rounded group">
                <div>
                  <h4 className="font-bold text-xs text-zinc-100">{item.name}</h4>
                  {item.description && <p className="text-[10px] text-zinc-400">{item.description}</p>}
                </div>
                <button
                  onClick={() => onRemoveItem(character.id, item.id)}
                  className="text-[9px] bg-zinc-700 hover:bg-zinc-600 px-1.5 py-0.5 rounded text-zinc-400 hover:text-red-400 transition-colors"
                >
                  Remove
                </button>
              </div>
            ))}
            {(!character.inventory || character.inventory.length === 0) && <p className="text-zinc-600 italic text-xs">Inventory is empty.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatRow({ label, pool, max, edge, color }: { label: string, pool: number, max: number, edge: number, color: string }) {
  const percentage = Math.min(100, (pool / max) * 100);
  return (
    <div className="space-y-1">
      <div className="flex justify-between items-end">
        <span className="text-sm font-bold text-zinc-300">{label}</span>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-zinc-500 uppercase">Edge: {edge}</span>
          <span className={`text-lg font-bold ${color}`}>{pool}<span className="text-zinc-600 text-xs">/{max}</span></span>
        </div>
      </div>
      <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ${color.replace('text', 'bg')}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

function InfoBox({ label, value }: { label: string, value: string | number }) {
  return (
    <div className="bg-zinc-800/30 border border-zinc-800 p-3 rounded-xl text-center">
      <p className="text-[10px] text-zinc-500 uppercase tracking-tighter mb-1">{label}</p>
      <p className="text-lg font-bold text-zinc-100">{value}</p>
    </div>
  );
}

function CharacterEditForm({ character, onSave, isNew = false }: { character: Character, onSave: (char: Character) => void, isNew?: boolean }) {
  const [formData, setFormData] = useState<Character>(character);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setFormData({
      ...formData,
      [name]: type === 'number' ? parseInt(value) : value,
    });
  };

  const updateList = (key: keyof Character, index: number, field: string, value: string | number | null) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list = [...((formData[key] as { [key: string]: any }[]) || [])];
    list[index] = { ...list[index], [field]: value };
    setFormData({ ...formData, [key]: list });
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const addListItem = (key: keyof Character, newItem: Record<string, any>) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list = [...((formData[key] as any[]) || [])];
    setFormData({
      ...formData,
      [key]: [...list, { ...newItem, id: crypto.randomUUID() }]
    });
  };

  const removeListItem = (key: keyof Character, index: number) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list = [...((formData[key] as any[]) || [])];
    list.splice(index, 1);
    setFormData({ ...formData, [key]: list });
  };

  return (
    <div className="space-y-4">
      {/* Form Sections */}
      <div className="flex flex-wrap gap-4">
        {/* Core Info */}
        <div className="space-y-2 flex-1 min-w-[300px]">
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Identity</h3>
          <div className="grid grid-cols-2 gap-2">
            <InputField label="Name" name="name" value={formData.name} onChange={handleChange} />
            <InputField label="Descriptor" name="descriptor" value={formData.descriptor} onChange={handleChange} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <InputField label="Type" name="type" value={formData.type} onChange={handleChange} />
            <InputField label="Focus" name="focus" value={formData.focus} onChange={handleChange} />
          </div>
        </div>

        {/* Stats */}
        <div className="space-y-2">
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Stat Pools & Edges</h3>
          <div className="flex gap-2">
            <div className="space-y-1">
              <div className="flex gap-1">
                <InputField label="Mgt Pool" name="mightPool" value={formData.mightPool} type="number" onChange={handleChange} className="w-16" />
                <InputField label="Max" name="mightMax" value={formData.mightMax} type="number" onChange={handleChange} className="w-16" />
                <InputField label="Edge" name="mightEdge" value={formData.mightEdge} type="number" onChange={handleChange} className="w-12" />
              </div>
              <div className="flex gap-1">
                <InputField label="Spd Pool" name="speedPool" value={formData.speedPool} type="number" onChange={handleChange} className="w-16" />
                <InputField label="Max" name="speedMax" value={formData.speedMax} type="number" onChange={handleChange} className="w-16" />
                <InputField label="Edge" name="speedEdge" value={formData.speedEdge} type="number" onChange={handleChange} className="w-12" />
              </div>
              <div className="flex gap-1">
                <InputField label="Int Pool" name="intellectPool" value={formData.intellectPool} type="number" onChange={handleChange} className="w-16" />
                <InputField label="Max" name="intellectMax" value={formData.intellectMax} type="number" onChange={handleChange} className="w-16" />
                <InputField label="Edge" name="intellectEdge" value={formData.intellectEdge} type="number" onChange={handleChange} className="w-12" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-4">
         <div className="space-y-2">
          <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Progress & State</h3>
          <div className="flex gap-2">
            <InputField label="Tier" name="tier" value={formData.tier} type="number" onChange={handleChange} className="w-12" />
            <InputField label="Effort" name="effort" value={formData.effort} type="number" onChange={handleChange} className="w-12" />
            <InputField label="XP" name="xp" value={formData.xp} type="number" onChange={handleChange} className="w-12" />
            <div className="space-y-0.5">
              <label className="text-[9px] text-zinc-500 uppercase tracking-tighter px-1">Damage Track</label>
              <select
                name="damageTrack"
                value={formData.damageTrack}
                onChange={handleChange}
                className="w-28 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500 transition-colors"
              >
                {Object.values(DamageTrack).map(dt => <option key={dt} value={dt}>{dt}</option>)}
              </select>
            </div>
            <InputField label="Armor" name="armor" value={formData.armor} type="number" onChange={handleChange} className="w-12" />
          </div>
        </div>
      </div>

      {/* Skills, Abilities, Cyphers, Artifacts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Skills */}
        <div className="space-y-2">
          <div className="flex justify-between items-center mb-1">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Skills</h3>
            <button onClick={() => addListItem('skills', { name: '', level: SkillLevel.TRAINED })} className="text-[10px] text-violet-400 hover:text-violet-300">+ Add Skill</button>
          </div>
          <div className="space-y-1">
            {formData.skills?.map((s, i) => (
              <div key={s.id} className="flex gap-1 items-end">
                <input
                  value={s.name}
                  onChange={(e) => updateList('skills', i, 'name', e.target.value)}
                  placeholder="Skill Name"
                  className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                />
                <select
                  value={s.level}
                  onChange={(e) => updateList('skills', i, 'level', e.target.value)}
                  className="bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-[10px] text-zinc-300 focus:outline-none focus:border-violet-500"
                >
                  {Object.values(SkillLevel).map(l => <option key={l} value={l}>{l}</option>)}
                </select>
                <button onClick={() => removeListItem('skills', i)} className="text-zinc-600 hover:text-red-400 px-1 text-lg leading-none">&times;</button>
              </div>
            ))}
          </div>
        </div>

        {/* Abilities */}
        <div className="space-y-2">
          <div className="flex justify-between items-center mb-1">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Abilities</h3>
            <button onClick={() => addListItem('abilities', { name: '', description: '', cost: 0, statType: StatType.INTELLECT })} className="text-[10px] text-violet-400 hover:text-violet-300">+ Add Ability</button>
          </div>
          <div className="space-y-2">
            {formData.abilities?.map((a, i) => (
              <div key={a.id} className="p-2 bg-zinc-800/30 border border-zinc-800 rounded relative">
                <button onClick={() => removeListItem('abilities', i)} className="absolute top-1 right-1 text-zinc-600 hover:text-red-400 text-lg leading-none">&times;</button>
                <div className="grid grid-cols-4 gap-1 mb-1">
                  <input
                    value={a.name}
                    onChange={(e) => updateList('abilities', i, 'name', e.target.value)}
                    placeholder="Name"
                    className="col-span-2 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                  <input
                    type="number"
                    value={a.cost}
                    onChange={(e) => updateList('abilities', i, 'cost', parseInt(e.target.value))}
                    className="bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500 w-12"
                  />
                   <select
                    value={a.statType || StatType.INTELLECT}
                    onChange={(e) => updateList('abilities', i, 'statType', e.target.value)}
                    className="bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-[10px] text-zinc-300 focus:outline-none focus:border-violet-500"
                  >
                    {Object.values(StatType).map(st => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
                <textarea
                  value={a.description || ''}
                  onChange={(e) => updateList('abilities', i, 'description', e.target.value)}
                  placeholder="Description"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[10px] text-zinc-400 h-10 resize-none focus:outline-none focus:border-violet-500"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Cyphers */}
        <div className="space-y-2">
          <div className="flex justify-between items-center mb-1">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Cyphers</h3>
            <button onClick={() => addListItem('cyphers', { name: '', level: 1, effect: '' })} className="text-[10px] text-violet-400 hover:text-violet-300">+ Add Cypher</button>
          </div>
          <div className="space-y-2">
            {formData.cyphers?.map((c, i) => (
              <div key={c.id} className="p-2 bg-zinc-800/30 border border-zinc-800 rounded relative">
                <button onClick={() => removeListItem('cyphers', i)} className="absolute top-1 right-1 text-zinc-600 hover:text-red-400 text-lg leading-none">&times;</button>
                <div className="flex gap-1 mb-1">
                  <input
                    value={c.name}
                    onChange={(e) => updateList('cyphers', i, 'name', e.target.value)}
                    placeholder="Cypher Name"
                    className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                  <input
                    type="number"
                    value={c.level || 1}
                    onChange={(e) => updateList('cyphers', i, 'level', parseInt(e.target.value))}
                    className="w-12 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                </div>
                <textarea
                  value={c.effect || ''}
                  onChange={(e) => updateList('cyphers', i, 'effect', e.target.value)}
                  placeholder="Effect"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[10px] text-zinc-400 h-8 resize-none focus:outline-none focus:border-violet-500"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Artifacts */}
        <div className="space-y-2">
          <div className="flex justify-between items-center mb-1">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Artifacts</h3>
            <button onClick={() => addListItem('artifacts', { name: '', level: 1, effect: '', depletion: '' })} className="text-[10px] text-violet-400 hover:text-violet-300">+ Add Artifact</button>
          </div>
          <div className="space-y-2">
            {formData.artifacts?.map((art, i) => (
              <div key={art.id} className="p-2 bg-zinc-800/30 border border-zinc-800 rounded relative">
                <button onClick={() => removeListItem('artifacts', i)} className="absolute top-1 right-1 text-zinc-600 hover:text-red-400 text-lg leading-none">&times;</button>
                <div className="flex gap-1 mb-1">
                  <input
                    value={art.name}
                    onChange={(e) => updateList('artifacts', i, 'name', e.target.value)}
                    placeholder="Artifact Name"
                    className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                  <input
                    type="number"
                    value={art.level || 1}
                    onChange={(e) => updateList('artifacts', i, 'level', parseInt(e.target.value))}
                    className="w-12 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                </div>
                <div className="flex gap-1">
                  <textarea
                    value={art.effect || ''}
                    onChange={(e) => updateList('artifacts', i, 'effect', e.target.value)}
                    placeholder="Effect"
                    className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[10px] text-zinc-400 h-10 resize-none focus:outline-none focus:border-violet-500"
                  />
                  <input
                    value={art.depletion || ''}
                    onChange={(e) => updateList('artifacts', i, 'depletion', e.target.value)}
                    placeholder="Depletion"
                    className="w-20 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[10px] text-zinc-400 h-10 focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          onClick={() => onSave(formData)}
          className="px-6 py-2 rounded-full bg-violet-600 text-white text-xs font-bold hover:bg-violet-500 transition-colors shadow-lg shadow-violet-900/10"
        >
          {isNew ? 'Create Character' : 'Save Character Changes'}
        </button>
      </div>
    </div>
  );
}

function InputField({ label, name, value, type = 'text', onChange, className = 'w-full' }: { label: string, name: string, value: string | number, type?: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void, className?: string }) {
  return (
    <div className={`space-y-1 ${className}`}>
      <label className="text-[10px] text-zinc-500 uppercase tracking-tighter px-2">{label}</label>
      <input
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-colors"
      />
    </div>
  );
}
