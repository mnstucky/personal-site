'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  CoopAction,
  CypherCharacter,
  DiceRollLogEntry,
  DiceRollPreset,
  GmTask,
  GmTaskSubmission,
  NpcTarget,
} from '../types/cypher';
import {
  COOP_ACTION_LABELS,
  GENRE_OPTIONS,
  GM_TASK_TYPE_META,
  buildDiegeticDifficultyCue,
  buildGmTaskPreset,
  createDefaultCypherCharacter,
  formatCharacterSentence,
  formatDefenseConsequence,
  isCharacterDead,
  isNpcDefeated,
  makeId,
  taskTypeToRollKind,
} from '../lib/cypherRules';
import { CharacterSheetView } from './components/CharacterSheetView';
import { CharacterSheetEditor } from './components/CharacterSheetEditor';
import { DiceRollerModal } from './components/DiceRollerModal';
import { GmTaskModal } from './components/GmTaskModal';
import { NpcCreateModal } from './components/NpcCreateModal';
import { NpcSheetView } from './components/NpcSheetView';
import { RollLog } from './components/RollLog';
import { EntitySyncQueue } from '../lib/entitySyncQueue';

const TASKS_STORAGE_KEY = 'cypher-gm-tasks-v1';

export default function CypherDashboard() {
  const [characters, setCharacters] = useState<CypherCharacter[]>([]);
  const [activeIds, setActiveIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [showRollSidebar, setShowRollSidebar] = useState(true);
  const [showGmModal, setShowGmModal] = useState(false);
  const [rollerPreset, setRollerPreset] = useState<DiceRollPreset | null>(null);
  const [rollLog, setRollLog] = useState<DiceRollLogEntry[]>([]);
  const [tasks, setTasks] = useState<GmTask[]>([]);
  const [npcs, setNpcs] = useState<NpcTarget[]>([]);
  const [expandedNpcId, setExpandedNpcId] = useState<string | null>(null);
  const [showNpcModal, setShowNpcModal] = useState(false);
  const [isLoadingCharacters, setIsLoadingCharacters] = useState(true);
  const [isLoadingLog, setIsLoadingLog] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const storageHydratedRef = useRef(false);
  const isMountedRef = useRef(true);
  const characterSyncRef = useRef<EntitySyncQueue<CypherCharacter> | null>(null);
  const npcSyncRef = useRef<EntitySyncQueue<NpcTarget> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const getCharacterSyncQueue = useCallback(() => {
    if (!characterSyncRef.current) {
      characterSyncRef.current = new EntitySyncQueue<CypherCharacter>({
        persist: async (char, signal) => {
          const res = await fetch(`/api/characters/${char.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(char),
            signal,
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(
              typeof data?.error === 'string' ? data.error : 'Failed to update character.'
            );
          }
          return data as CypherCharacter;
        },
        onConfirmed: (updated) => {
          if (!isMountedRef.current) return;
          setError(null);
          setCharacters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        },
        onError: (id, err, lastConfirmed) => {
          console.error('Failed to update character:', err);
          if (!isMountedRef.current) return;
          setError(err.message || 'Failed to update character.');
          if (lastConfirmed) {
            setCharacters((prev) => prev.map((c) => (c.id === id ? lastConfirmed : c)));
          }
        },
      });
    }
    return characterSyncRef.current;
  }, []);

  const getNpcSyncQueue = useCallback(() => {
    if (!npcSyncRef.current) {
      npcSyncRef.current = new EntitySyncQueue<NpcTarget>({
        persist: async (npc, signal) => {
          const res = await fetch(`/api/npcs/${npc.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(npc),
            signal,
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(
              typeof data?.error === 'string' ? data.error : 'Failed to update NPC.'
            );
          }
          return data as NpcTarget;
        },
        onConfirmed: (saved) => {
          if (!isMountedRef.current) return;
          setError(null);
          setNpcs((prev) => prev.map((n) => (n.id === saved.id ? saved : n)));
        },
        onError: (id, err, lastConfirmed) => {
          console.error('Failed to update NPC:', err);
          if (!isMountedRef.current) return;
          setError(err.message || 'Failed to update NPC.');
          if (lastConfirmed) {
            setNpcs((prev) => prev.map((n) => (n.id === id ? lastConfirmed : n)));
          }
        },
      });
    }
    return npcSyncRef.current;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/characters', { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          setError(
            typeof data?.error === 'string' ? data.error : 'Failed to load characters.'
          );
          return;
        }
        setError(null);
        getCharacterSyncQueue().seedMany(data);
        setCharacters((prev) => {
          if (prev.length === 0) return data;
          const fetchedIds = new Set(data.map((c: CypherCharacter) => c.id));
          return [...data, ...prev.filter((c) => !fetchedIds.has(c.id))];
        });
        setActiveIds((prev) =>
          prev.size === 0 && data.length > 0
            ? new Set(data.map((c: CypherCharacter) => c.id))
            : prev
        );
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to fetch characters:', err);
        setError('Failed to load characters.');
      } finally {
        if (!cancelled) setIsLoadingCharacters(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getCharacterSyncQueue]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/npcs', { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          setError(
            typeof data?.error === 'string' ? data.error : 'Failed to load NPCs.'
          );
          return;
        }
        getNpcSyncQueue().seedMany(data);
        setNpcs((prev) => {
          if (prev.length === 0) return data;
          const fetchedIds = new Set(data.map((n: NpcTarget) => n.id));
          return [...data, ...prev.filter((n) => !fetchedIds.has(n.id))];
        });
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to fetch NPCs:', err);
        setError('Failed to load NPCs.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getNpcSyncQueue]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/game-log', { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          setError(
            typeof data?.error === 'string' ? data.error : 'Failed to load game log.'
          );
          return;
        }
        setRollLog((prev) => {
          if (prev.length === 0) return data;
          const fetchedIds = new Set(data.map((e: DiceRollLogEntry) => e.id));
          return [...prev.filter((e) => !fetchedIds.has(e.id)), ...data];
        });
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to fetch game log:', err);
        setError('Failed to load game log.');
      } finally {
        if (!cancelled) setIsLoadingLog(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate GM tasks from localStorage
  useEffect(() => {
    let cancelled = false;
    let parsedTasks: GmTask[] | null = null;
    try {
      const savedTasks = localStorage.getItem(TASKS_STORAGE_KEY);
      if (savedTasks) {
        const parsed = JSON.parse(savedTasks);
        if (Array.isArray(parsed)) parsedTasks = parsed;
      }
    } catch {
      // Ignore storage parse errors
    }
    storageHydratedRef.current = true;
    queueMicrotask(() => {
      if (cancelled) return;
      if (parsedTasks) setTasks(parsedTasks);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!storageHydratedRef.current) return;
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks.slice(0, 60)));
    } catch {
      // Ignore quota errors
    }
  }, [tasks]);

  const handleCreateNpc = useCallback(
    async (npc: NpcTarget) => {
      try {
        const res = await fetch('/api/npcs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(npc),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(
            typeof data?.error === 'string' ? data.error : 'Failed to create NPC.'
          );
          return;
        }
        setError(null);
        const created = data as NpcTarget;
        getNpcSyncQueue().seed(created);
        setNpcs((prev) => [...prev, created]);
        setShowNpcModal(false);
      } catch (err) {
        console.error('Failed to create NPC:', err);
        setError('Failed to create NPC.');
      }
    },
    [getNpcSyncQueue]
  );

  const handleUpdateNpc = useCallback(
    (updated: NpcTarget) => {
      setNpcs((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      return getNpcSyncQueue().enqueue(updated);
    },
    [getNpcSyncQueue]
  );

  const handleDeleteNpc = useCallback(
    async (id: string) => {
      getNpcSyncQueue().cancel(id);
      try {
        const res = await fetch(`/api/npcs/${id}`, { method: 'DELETE' });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          setError(
            typeof data?.error === 'string' ? data.error : 'Failed to delete NPC.'
          );
          return;
        }
        setError(null);
        setNpcs((prev) => prev.filter((n) => n.id !== id));
        setExpandedNpcId((prev) => (prev === id ? null : prev));
      } catch (err) {
        console.error('Failed to delete NPC:', err);
        setError('Failed to delete NPC.');
      }
    },
    [getNpcSyncQueue]
  );

  const persistLogEntries = useCallback(async (entries: DiceRollLogEntry[]) => {
    if (entries.length === 0) return;
    setRollLog((prev) => [...entries, ...prev]);
    const entryIds = new Set(entries.map((e) => e.id));
    try {
      const res = await fetch('/api/game-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entries.length === 1 ? entries[0] : { entries }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setRollLog((prev) => prev.filter((e) => !entryIds.has(e.id)));
        setError(
          typeof data?.error === 'string' ? data.error : 'Failed to save game log entry.'
        );
        return;
      }
      setError(null);
    } catch (err) {
      console.error('Failed to save game log entry:', err);
      setRollLog((prev) => prev.filter((e) => !entryIds.has(e.id)));
      setError('Failed to save game log entry.');
    }
  }, []);

  const handleLogRoll = useCallback(
    (entry: DiceRollLogEntry) => {
      void persistLogEntries([entry]);
    },
    [persistLogEntries]
  );

  const handleAddNote = useCallback(
    async (text: string, isPrivate: boolean) => {
      const entry: DiceRollLogEntry = {
        id: makeId('note'),
        timestamp: new Date().toISOString(),
        entryType: 'note',
        isPrivate,
        characterId: '',
        characterName: isPrivate ? 'GM (Private)' : 'Note',
        kind: 'custom',
        label: isPrivate ? 'Private Note' : 'Note',
        summary: text,
      };
      await persistLogEntries([entry]);
    },
    [persistLogEntries]
  );

  const handleClearLog = useCallback(async () => {
    if (!confirm('Clear all game log entries? This will remove them from Firebase.')) return;
    try {
      const res = await fetch('/api/game-log', { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(
          typeof data?.error === 'string' ? data.error : 'Failed to clear game log.'
        );
        return;
      }
      setError(null);
      setRollLog([]);
    } catch (err) {
      console.error('Failed to clear game log:', err);
      setError('Failed to clear game log.');
    }
  }, []);

  const handleAssignTasks = useCallback(
    (newTasks: GmTask[]) => {
      if (newTasks.length === 0) return;
      setTasks((prev) => [...newTasks, ...prev].slice(0, 60));
      setActiveIds((prev) => {
        const next = new Set(prev);
        for (const t of newTasks) next.add(t.assignedPcId);
        return next;
      });
      const logEntries: DiceRollLogEntry[] = newTasks.map((t) => {
        const cue = t.revealTarget
          ? `Diff ${t.baseDifficulty} (TN ${t.baseDifficulty * 3})`
          : buildDiegeticDifficultyCue(t.baseDifficulty).split(' — ')[0];
        const modText =
          t.gmModifiers.length > 0
            ? ` · Mods: ${t.gmModifiers.map((m) => `${m.label} ${m.steps > 0 ? `+${m.steps}` : m.steps}`).join(', ')}`
            : '';
        const label = t.title ?? GM_TASK_TYPE_META[t.taskType].label;
        const summaryPrefix =
          t.description && t.description !== label ? `${t.description} ` : '';
        const consequence = formatDefenseConsequence(t);
        const extraTags: string[] = [];
        if (t.isAreaAttack) extraTags.push('Area');
        if (t.defenseAutoHit) extraTags.push('Auto-hit');
        if (consequence) extraTags.push(`On fail: ${consequence}`);
        const extraText = extraTags.length > 0 ? ` · ${extraTags.join(' · ')}` : '';
        return {
          id: makeId('log'),
          timestamp: t.createdAt,
          entryType: 'task_assigned',
          taskId: t.id,
          characterId: t.assignedPcId,
          characterName: t.assignedPcName,
          kind: taskTypeToRollKind(t.taskType),
          taskType: t.taskType,
          stat: t.stat,
          label,
          description: t.description,
          revealTarget: t.revealTarget,
          baseDifficulty: t.baseDifficulty,
          isAreaAttack: t.isAreaAttack,
          summary: `${summaryPrefix}(${cue}${modText}${extraText})`,
        };
      });
      void persistLogEntries(logEntries);
    },
    [persistLogEntries]
  );

  const handleResolveTask = useCallback((taskId: string, submission: GmTaskSubmission) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'resolved',
              submission,
              resolvedAt: submission.resolvedAt,
            }
          : t
      )
    );
  }, []);

  const handleCancelTask = useCallback(
    (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: 'cancelled' } : t))
      );
      if (target) {
        handleLogRoll({
          id: makeId('log'),
          timestamp: new Date().toISOString(),
          entryType: 'task_cancelled',
          taskId: target.id,
          characterId: target.assignedPcId,
          characterName: target.assignedPcName,
          kind: 'task',
          label: target.title ?? GM_TASK_TYPE_META[target.taskType].label,
          summary: 'GM task cancelled.',
        });
      }
    },
    [tasks, handleLogRoll]
  );

  const handleAddCoopAction = useCallback(
    (taskId: string, action: CoopAction) => {
      const target = tasks.find((t) => t.id === taskId);
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, coopActions: [...t.coopActions, action] } : t
        )
      );
      if (target) {
        const detail =
          action.kind === 'help'
            ? `Helping ${target.assignedPcName} (+${action.helperTrained ? 2 : action.assetGrant ?? 1} asset${action.helperTrained ? ', trained' : ''})`
            : `${COOP_ACTION_LABELS[action.kind].label} on ${target.assignedPcName}'s task`;
        handleLogRoll({
          id: makeId('log'),
          timestamp: action.timestamp,
          entryType: 'coop_action',
          taskId,
          characterId: action.actorPcId,
          characterName: action.actorName,
          kind: 'task',
          coopKind: action.kind,
          label: COOP_ACTION_LABELS[action.kind].label,
          summary: detail,
        });
      }
    },
    [tasks, handleLogRoll]
  );

  const handleSelectTaskFromLog = useCallback(
    (task: GmTask) => {
      const pc = characters.find((c) => c.id === task.assignedPcId);
      if (!pc) return;
      setIsCreating(false);
      setEditingId(null);
      setActiveIds((prev) => new Set([...Array.from(prev), pc.id]));
      setExpandedId(pc.id);
      setRollerPreset(buildGmTaskPreset(task, pc));
    },
    [characters]
  );

  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.status === 'pending'),
    [tasks]
  );

  const pendingCountByPc = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of pendingTasks) {
      map.set(t.assignedPcId, (map.get(t.assignedPcId) ?? 0) + 1);
    }
    return map;
  }, [pendingTasks]);

  const handleCreateNew = () => {
    setExpandedId(null);
    setExpandedNpcId(null);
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
      getCharacterSyncQueue().seed(newChar);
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
    getCharacterSyncQueue().cancel(id);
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

  const persistCharacter = useCallback(
    (char: CypherCharacter) => {
      // Optimistically update local state so rapid pool/wound/roll actions feel instantaneous.
      // Persistence is serialized & coalesced per character ID so stale DB responses never
      // overwrite newer local edits or race out-of-order in Firestore.
      setCharacters((prev) => prev.map((c) => (c.id === char.id ? char : c)));
      return getCharacterSyncQueue().enqueue(char);
    },
    [getCharacterSyncQueue]
  );

  const handleTriggerIntrusion = useCallback(
    async ({
      targetPcId,
      allyPcId,
      description,
      awardXp,
    }: {
      targetPcId: string;
      allyPcId?: string;
      description: string;
      awardXp: boolean;
    }) => {
      const target = characters.find((c) => c.id === targetPcId);
      const ally = allyPcId ? characters.find((c) => c.id === allyPcId) : undefined;
      if (!target) return;

      if (awardXp) {
        const updatedTarget: CypherCharacter = {
          ...target,
          advancement: {
            ...target.advancement,
            xpCurrent: target.advancement.xpCurrent + 1,
            xpTotalEarned: target.advancement.xpTotalEarned + 1,
          },
        };
        const saves: Array<Promise<boolean>> = [persistCharacter(updatedTarget)];
        if (ally && ally.id !== target.id) {
          const updatedAlly: CypherCharacter = {
            ...ally,
            advancement: {
              ...ally.advancement,
              xpCurrent: ally.advancement.xpCurrent + 1,
              xpTotalEarned: ally.advancement.xpTotalEarned + 1,
            },
          };
          saves.push(persistCharacter(updatedAlly));
        }
        await Promise.all(saves);
      }

      handleLogRoll({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        entryType: 'gm_intrusion',
        characterId: target.id,
        characterName: target.name,
        kind: 'custom',
        label: 'GM Intrusion',
        intrusionXpAwarded: awardXp ? 1 : 0,
        intrusionTargetName: target.name,
        intrusionAllyName: awardXp ? ally?.name : undefined,
        summary: description,
      });
    },
    [characters, persistCharacter, handleLogRoll]
  );

  const saveCharacterFromEditor = async (char: CypherCharacter) => {
    await persistCharacter(char);
    setEditingId(null);
  };

  const activeCharacters = characters.filter((c) => activeIds.has(c.id));
  const hiddenCharacters = characters.filter((c) => !activeIds.has(c.id));
  const expandedChar = characters.find((c) => c.id === expandedId) ?? null;
  const expandedNpc = npcs.find((n) => n.id === expandedNpcId) ?? null;

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100 font-[family-name:var(--font-geist-mono)]">
      {/* Condensed Top Bar: Character Quick Switcher + Actions */}
      <header className="sticky top-0 z-30 h-11 bg-zinc-950/95 backdrop-blur border-b border-zinc-800 px-2 flex items-center gap-2">
        {/* Character & NPC Quick Switcher */}
        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto scrollbar-hide">
          {isLoadingCharacters && activeCharacters.length === 0 ? (
            <span className="flex items-center gap-1.5 text-[11px] text-zinc-400 px-1 whitespace-nowrap">
              <span
                className="h-3 w-3 rounded-full border-2 border-zinc-600 border-t-violet-400 animate-spin"
                aria-hidden="true"
              />
              Loading characters...
            </span>
          ) : activeCharacters.length === 0 && npcs.length === 0 ? (
            <span className="text-[11px] text-zinc-600 px-1 whitespace-nowrap">
              No active characters
            </span>
          ) : (
            activeCharacters.map((char) => {
              const dead = isCharacterDead(char.wounds);
              const isSelected = expandedId === char.id;
              const charPending = pendingCountByPc.get(char.id) ?? 0;
              return (
                <div
                  key={char.id}
                  onClick={() => {
                    setIsCreating(false);
                    setExpandedNpcId(null);
                    setExpandedId(char.id === expandedId ? null : char.id);
                  }}
                  className={`flex-shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer transition-colors text-xs ${
                    isSelected
                      ? 'bg-zinc-800 border-violet-500 text-zinc-100 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
                      : charPending > 0
                        ? 'bg-amber-950/35 border-amber-500/80 text-amber-100 hover:border-amber-400'
                        : dead
                          ? 'bg-red-950/30 border-red-900 text-red-200 hover:border-red-700'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                  }`}
                >
                  <span className="font-medium truncate max-w-[140px]">
                    {char.name}
                  </span>
                  {charPending > 0 && (
                    <span
                      className="px-1.5 py-0 rounded-full bg-amber-500 text-zinc-950 text-[9px] font-extrabold leading-4 animate-pulse"
                      title={`${charPending} pending GM task${charPending > 1 ? 's' : ''}`}
                    >
                      {charPending}
                    </span>
                  )}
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

          {/* NPC / Object Target Pills */}
          {npcs.length > 0 && (
            <>
              <div className="h-5 w-px bg-zinc-800 mx-1 shrink-0" aria-hidden="true" />
              {npcs.map((npc) => {
                const defeated = isNpcDefeated(npc);
                const isSelected = expandedNpcId === npc.id;
                const isObject = npc.kind === 'object';
                return (
                  <div
                    key={npc.id}
                    onClick={() => {
                      setIsCreating(false);
                      setExpandedId(null);
                      setEditingId(null);
                      setExpandedNpcId(npc.id === expandedNpcId ? null : npc.id);
                    }}
                    className={`flex-shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer transition-colors text-xs ${
                      isSelected
                        ? isObject
                          ? 'bg-amber-950/60 border-amber-400 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                          : 'bg-rose-950/60 border-rose-400 text-rose-100 shadow-[0_0_12px_rgba(244,63,94,0.2)]'
                        : defeated
                          ? 'bg-zinc-950/60 border-zinc-800 text-zinc-500 line-through'
                          : isObject
                            ? 'bg-amber-950/20 border-amber-900/60 text-amber-200 hover:border-amber-700'
                            : 'bg-rose-950/20 border-rose-900/60 text-rose-200 hover:border-rose-700'
                    }`}
                  >
                    <span className="font-medium truncate max-w-[120px]">{npc.name}</span>
                    <span className="text-[10px] opacity-75">L{npc.level}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteNpc(npc.id);
                      }}
                      className="text-zinc-600 hover:text-red-400 transition-colors leading-none"
                      title={`Remove ${npc.name}`}
                      aria-label={`Remove ${npc.name}`}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </>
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
          <button
            onClick={() => setShowNpcModal(true)}
            className="px-2.5 py-1 rounded-md bg-rose-700/80 hover:bg-rose-600 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
            title="GM: Add a basic NPC or Object target"
          >
            + NPC
          </button>
          <button
            onClick={() => setShowGmModal(true)}
            className="px-2.5 py-1 rounded-md bg-amber-600/90 hover:bg-amber-500 text-white text-[11px] font-bold transition-colors whitespace-nowrap flex items-center gap-1"
            title="GM: Request a roll or trigger an intrusion"
          >
            <span>GM Task</span>
            {pendingTasks.length > 0 && (
              <span className="px-1 rounded-full bg-zinc-950/70 text-amber-200 text-[9px] font-extrabold">
                {pendingTasks.length}
              </span>
            )}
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
                        {editingId === expandedChar.id ? (
                          <>
                            <button
                              type="submit"
                              form="character-sheet-editor-form"
                              className="px-3 py-1 rounded-full bg-violet-600 text-white text-xs font-bold hover:bg-violet-500 transition-colors"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingId(expandedChar.id)}
                            className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
                          >
                            Edit
                          </button>
                        )}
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
                    key={expandedChar.id}
                    formId="character-sheet-editor-form"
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
                      pendingTasks={pendingTasks.filter(
                        (t) => t.assignedPcId === expandedChar.id
                      )}
                      allCharacters={characters}
                      onAddCoopAction={handleAddCoopAction}
                      onCancelTask={handleCancelTask}
                    />
                  )
                )}
              </div>
            </div>
          ) : expandedNpc ? (
            <NpcSheetView
              target={expandedNpc}
              characters={characters}
              onAssignTasks={handleAssignTasks}
              onUpdate={handleUpdateNpc}
              onDelete={handleDeleteNpc}
              onClose={() => setExpandedNpcId(null)}
            />
          ) : (
            <div className="flex items-center justify-center h-48 text-xs text-zinc-500">
              Select a character or target from the top bar, or click New / + NPC.
            </div>
          )}

          {/* Mobile / Tablet Inline Game Log */}
          <div className="lg:hidden">
            <RollLog
              entries={rollLog}
              pendingTasks={pendingTasks}
              isLoading={isLoadingLog}
              onClear={handleClearLog}
              onAddNote={handleAddNote}
              onSelectTask={handleSelectTaskFromLog}
              variant="inline"
            />
          </div>
        </main>

        {/* Desktop Right Collapsible Game Log Sidebar */}
        <div className="hidden lg:flex flex-shrink-0 sticky top-11 h-[calc(100vh-2.75rem)]">
          {showRollSidebar ? (
            <aside className="w-80 h-full">
              <RollLog
                entries={rollLog}
                pendingTasks={pendingTasks}
                isLoading={isLoadingLog}
                onClear={handleClearLog}
                onAddNote={handleAddNote}
                onSelectTask={handleSelectTaskFromLog}
                variant="sidebar"
                onCollapse={() => setShowRollSidebar(false)}
              />
            </aside>
          ) : (
            <button
              onClick={() => setShowRollSidebar(true)}
              className="w-9 h-full border-l border-zinc-800 bg-zinc-900/50 hover:bg-zinc-900 text-zinc-400 hover:text-zinc-200 flex flex-col items-center justify-start pt-3 gap-2 transition-colors"
              title="Expand game log"
              aria-label="Expand game log sidebar"
            >
              <span className="text-xs leading-none">«</span>
              <span className="text-[10px] font-bold uppercase tracking-widest [writing-mode:vertical-rl]">
                Log{rollLog.length > 0 ? ` (${rollLog.length})` : ''}
                {pendingTasks.length > 0 ? ` · ${pendingTasks.length}!` : ''}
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
          targets={npcs}
          onUpdateTarget={handleUpdateNpc}
          onClose={() => setRollerPreset(null)}
          onLogRoll={handleLogRoll}
          onUpdateCharacter={persistCharacter}
          onResolveTask={handleResolveTask}
        />
      )}

      {/* GM Task Request & Intrusion Modal */}
      {showGmModal && (
        <GmTaskModal
          characters={characters}
          defaultSelectedIds={expandedChar ? [expandedChar.id] : undefined}
          onClose={() => setShowGmModal(false)}
          onAssignTasks={handleAssignTasks}
          onTriggerIntrusion={handleTriggerIntrusion}
        />
      )}

      {/* Quick-Create NPC / Object Modal */}
      {showNpcModal && (
        <NpcCreateModal
          onClose={() => setShowNpcModal(false)}
          onCreate={handleCreateNpc}
        />
      )}
    </div>
  );
}
