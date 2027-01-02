'use client';

import { useState } from 'react';
import type { CharacterArc, CypherCharacter, DiceRollLogEntry } from '../../../types/cypher';
import type { OgCrdReferencePack } from '../../../types/cypherCatalog';
import { makeId } from '../../../lib/cypherRules';
import { SectionCard, SectionHeading } from '../ui/SectionCard';

interface ArcsAndDowntimePanelProps {
  character: CypherCharacter;
  crdRefPack: OgCrdReferencePack | null;
  onUpdate: (char: CypherCharacter) => void;
  onLogRoll: (entry: DiceRollLogEntry) => void;
  onFlashNotice: (msg: string) => void;
}

export function ArcsAndDowntimePanel({
  character,
  crdRefPack,
  onUpdate,
  onLogRoll,
  onFlashNotice,
}: ArcsAndDowntimePanelProps) {
  const [showDowntime, setShowDowntime] = useState(false);
  const [selectedActivityName, setSelectedActivityName] = useState('Craft Cypher');
  const [rpSpend, setRpSpend] = useState(1);
  const [downtimeNote, setDowntimeNote] = useState('');

  const [showAddArc, setShowAddArc] = useState(false);
  const [newArcName, setNewArcName] = useState('');
  const [newArcGoal, setNewArcGoal] = useState('');
  const [payXpForArc, setPayXpForArc] = useState(false);

  const activities = crdRefPack?.resourceActivities ?? [];
  const activeActivity =
    activities.find((a) => a.name === selectedActivityName) ?? activities[0];
  const arcs = character.advancement.arcs ?? [];
  const activeArcCount = arcs.filter((a) => a.status === 'active').length;
  const arcIdeas = crdRefPack?.arcIdeas ?? [];

  const handleSelectActivity = (name: string) => {
    setSelectedActivityName(name);
    const act = activities.find((a) => a.name === name);
    if (act) setRpSpend(act.cost);
  };

  const handleSpendRp = () => {
    if (!activeActivity) return;
    const cost = Math.max(0, Math.floor(rpSpend));
    if (cost > character.advancement.resourcePoints) {
      onFlashNotice(
        `Need ${cost} RP for ${activeActivity.name} (current: ${character.advancement.resourcePoints} RP).`
      );
      return;
    }
    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        resourcePoints: Math.max(0, character.advancement.resourcePoints - cost),
      },
    });
    const note = downtimeNote.trim();
    onFlashNotice(
      cost > 0
        ? `${activeActivity.name}: spent ${cost} RP.`
        : `${activeActivity.name}: logged downtime activity.`
    );
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'custom',
      label: `Downtime: ${activeActivity.name}`,
      summary: `${cost > 0 ? `Spent ${cost} RP` : '0 RP'}${note ? ` — ${note}` : ''}`,
    });
    setDowntimeNote('');
    setShowDowntime(false);
  };

  const handleAddArc = () => {
    const cleanName = newArcName.trim();
    if (!cleanName) return;
    if (activeArcCount >= 4) {
      onFlashNotice('OG-CRD allows up to 4 active Character Arcs at a time.');
      return;
    }
    const xpCost = payXpForArc ? 1 : 0;
    if (xpCost > 0 && character.advancement.xpCurrent < xpCost) {
      onFlashNotice('Need 1 XP to start an additional Character Arc.');
      return;
    }
    const newArc: CharacterArc = {
      id: makeId('arc'),
      name: cleanName,
      ...(newArcGoal.trim() ? { goal: newArcGoal.trim() } : {}),
      stepsCompleted: 0,
      status: 'active',
    };
    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        xpCurrent: character.advancement.xpCurrent - xpCost,
        arcs: [...arcs, newArc],
      },
    });
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'custom',
      label: `Character Arc Started: ${cleanName}`,
      summary: `${xpCost > 0 ? 'Spent 1 XP · ' : ''}${newArcGoal.trim() || 'Active arc'}`,
    });
    setNewArcName('');
    setNewArcGoal('');
    setPayXpForArc(false);
    setShowAddArc(false);
  };

  const handleArcStep = (arcId: string) => {
    const target = arcs.find((a) => a.id === arcId);
    if (!target || target.status !== 'active') return;
    const nextArcs = arcs.map((a) =>
      a.id === arcId ? { ...a, stepsCompleted: a.stepsCompleted + 1 } : a
    );
    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        xpCurrent: character.advancement.xpCurrent + 1,
        xpTotalEarned: character.advancement.xpTotalEarned + 1,
        arcs: nextArcs,
      },
    });
    onFlashNotice(`Arc step logged for "${target.name}" (+1 XP).`);
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'custom',
      label: `Arc Step: ${target.name}`,
      summary: `Step #${target.stepsCompleted + 1} complete (+1 XP)`,
    });
  };

  const handleResolveArc = (arcId: string, outcome: 'succeeded' | 'failed') => {
    const target = arcs.find((a) => a.id === arcId);
    if (!target || target.status !== 'active') return;
    const xpGain = outcome === 'succeeded' ? 4 : 2;
    const nextArcs = arcs.map((a) => (a.id === arcId ? { ...a, status: outcome } : a));
    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        xpCurrent: character.advancement.xpCurrent + xpGain,
        xpTotalEarned: character.advancement.xpTotalEarned + xpGain,
        arcs: nextArcs,
      },
    });
    onFlashNotice(`Arc "${target.name}" ${outcome} (+${xpGain} XP).`);
    onLogRoll({
      id: makeId('roll'),
      timestamp: new Date().toISOString(),
      characterId: character.id,
      characterName: character.name,
      kind: 'custom',
      label: `Arc ${outcome === 'succeeded' ? 'Succeeded' : 'Failed'}: ${target.name}`,
      summary: `Climax resolved (${outcome}) — awarded +${xpGain} XP`,
    });
  };

  const handleRemoveArc = (arcId: string) => {
    onUpdate({
      ...character,
      advancement: {
        ...character.advancement,
        arcs: arcs.filter((a) => a.id !== arcId),
      },
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Resource Point Downtime Activities */}
      <SectionCard>
        <div className="flex items-center justify-between gap-2">
          <SectionHeading>
            Downtime &amp; Resource Points ({character.advancement.resourcePoints} RP)
          </SectionHeading>
          <button
            type="button"
            onClick={() => setShowDowntime((v) => !v)}
            className="text-[10px] px-2 py-0.5 rounded border border-emerald-800/70 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 font-bold"
          >
            {showDowntime ? 'Close' : 'Spend RP'}
          </button>
        </div>

        {showDowntime && activities.length > 0 ? (
          <div className="space-y-2 text-xs">
            <select
              value={activeActivity?.name ?? ''}
              onChange={(e) => handleSelectActivity(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
            >
              {activities.map((a) => (
                <option key={a.name} value={a.name}>
                  {a.name} ({a.cost === 0 ? '0 RP' : `${a.cost}${a.plus ? '+' : ''} RP`})
                </option>
              ))}
            </select>
            {activeActivity && (
              <p className="text-[11px] text-zinc-400">{activeActivity.description}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-[10px] text-zinc-400">
                RP to spend:
                <input
                  type="number"
                  min={0}
                  value={rpSpend}
                  onChange={(e) => setRpSpend(Math.max(0, Number(e.target.value) || 0))}
                  className="w-16 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-zinc-100"
                />
              </label>
              <input
                type="text"
                value={downtimeNote}
                onChange={(e) => setDowntimeNote(e.target.value)}
                placeholder="Item / contact / research goal…"
                className="flex-1 min-w-[140px] bg-zinc-950 border border-zinc-700 rounded px-2 py-0.5 text-xs text-zinc-100"
              />
              <button
                type="button"
                onClick={handleSpendRp}
                disabled={rpSpend > character.advancement.resourcePoints}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold"
              >
                Log
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-zinc-500">
            Spend RP on Craft Cypher (2–4 RP), Craft Artifact (5+ RP), Research (1–3 RP), Befriend (2+ RP), and other OG-CRD downtime activities.
          </p>
        )}
      </SectionCard>

      {/* Character Arcs */}
      <SectionCard>
        <div className="flex items-center justify-between gap-2">
          <SectionHeading>Character Arcs ({activeArcCount} / 4 Active)</SectionHeading>
          <button
            type="button"
            onClick={() => setShowAddArc((v) => !v)}
            disabled={activeArcCount >= 4 && !showAddArc}
            className="text-[10px] px-2 py-0.5 rounded border border-violet-800/70 bg-violet-950/40 hover:bg-violet-900/50 disabled:opacity-40 text-violet-300 font-bold"
          >
            {showAddArc ? 'Close' : '+ Arc'}
          </button>
        </div>

        {showAddArc && (
          <div className="space-y-2 p-2 rounded bg-zinc-950/70 border border-zinc-800 text-xs">
            {arcIdeas.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  const idea = arcIdeas.find((i) => i.name === e.target.value);
                  if (idea) {
                    setNewArcName(idea.name);
                    setNewArcGoal(idea.description.slice(0, 140));
                  }
                }}
                className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200"
              >
                <option value="">Pick an OG-CRD arc idea…</option>
                {arcIdeas.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={newArcName}
              onChange={(e) => setNewArcName(e.target.value)}
              placeholder="Arc name (e.g. Avenge My Mentor)"
              className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
            />
            <input
              type="text"
              value={newArcGoal}
              onChange={(e) => setNewArcGoal(e.target.value)}
              placeholder="Goal / climax (optional)"
              className="w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={payXpForArc}
                  onChange={(e) => setPayXpForArc(e.target.checked)}
                  className="accent-violet-500"
                />
                Spend 1 XP (additional arc)
              </label>
              <button
                type="button"
                onClick={handleAddArc}
                disabled={!newArcName.trim() || (payXpForArc && character.advancement.xpCurrent < 1)}
                className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-[11px] font-bold"
              >
                Add Arc
              </button>
            </div>
          </div>
        )}

        {arcs.length === 0 ? (
          <p className="text-[11px] text-zinc-500">
            No character arcs yet. Each step awards +1 XP; climax grants +4 XP (success) or +2 XP (fail).
          </p>
        ) : (
          <div className="space-y-1.5">
            {arcs.map((arc) => (
              <div
                key={arc.id}
                className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-zinc-100">{arc.name}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded border uppercase font-bold ${
                          arc.status === 'active'
                            ? 'bg-violet-950/50 border-violet-700 text-violet-300'
                            : arc.status === 'succeeded'
                              ? 'bg-emerald-950/50 border-emerald-700 text-emerald-300'
                              : 'bg-amber-950/50 border-amber-700 text-amber-300'
                        }`}
                      >
                        {arc.status === 'active' ? `${arc.stepsCompleted} steps` : arc.status}
                      </span>
                    </div>
                    {arc.goal && (
                      <div className="text-[10px] text-zinc-400 line-clamp-2">{arc.goal}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveArc(arc.id)}
                    className="text-[10px] text-zinc-500 hover:text-red-400 shrink-0"
                    title="Remove arc"
                  >
                    ×
                  </button>
                </div>
                {arc.status === 'active' && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleArcStep(arc.id)}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-violet-950/60 hover:bg-violet-900/70 border border-violet-700 text-violet-200 font-bold"
                    >
                      +1 Step (+1 XP)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveArc(arc.id, 'succeeded')}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-700 text-emerald-200"
                    >
                      Succeed (+4 XP)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveArc(arc.id, 'failed')}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700 text-amber-200"
                    >
                      Fail (+2 XP)
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
