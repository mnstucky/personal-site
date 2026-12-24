'use client';

import { useSyncExternalStore } from 'react';
import {
  CoopAction,
  DiceRollLogEntry,
  GmTask,
  GmTaskSubmission,
} from '../../types/cypher';
import {
  COOP_ACTION_LABELS,
  GM_TASK_TYPE_META,
  buildDiegeticDifficultyCue,
  formatDefenseConsequence,
  makeId,
  taskTypeToRollKind,
} from '../../lib/cypherRules';

const TASKS_STORAGE_KEY = 'cypher-gm-tasks-v1';
const EMPTY_TASKS: GmTask[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedTasks: GmTask[] = EMPTY_TASKS;

function emitStoreChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getTasksSnapshot(): GmTask[] {
  if (typeof window === 'undefined') return EMPTY_TASKS;
  try {
    const raw = window.localStorage.getItem(TASKS_STORAGE_KEY);
    if (raw === cachedRaw) return cachedTasks;
    cachedRaw = raw;
    if (!raw) {
      cachedTasks = EMPTY_TASKS;
      return cachedTasks;
    }
    const parsed = JSON.parse(raw);
    cachedTasks = Array.isArray(parsed) ? (parsed as GmTask[]) : EMPTY_TASKS;
    return cachedTasks;
  } catch {
    return cachedTasks;
  }
}

function getServerTasksSnapshot(): GmTask[] {
  return EMPTY_TASKS;
}

function subscribeTasks(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === TASKS_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function updateStoredTasks(updater: (prev: GmTask[]) => GmTask[]) {
  const current = getTasksSnapshot();
  const next = updater(current).slice(0, 60);
  cachedTasks = next;
  try {
    const serialized = JSON.stringify(next);
    cachedRaw = serialized;
    window.localStorage.setItem(TASKS_STORAGE_KEY, serialized);
  } catch {
    // Ignore quota / storage errors while keeping in-memory state updated
  }
  emitStoreChange();
}

interface UseGmTasksOptions {
  onPersistLogEntries: (entries: DiceRollLogEntry[]) => Promise<void>;
  onLogRoll: (entry: DiceRollLogEntry) => void;
  onActivateCharacters: (ids: string[]) => void;
}

export function useGmTasks({
  onPersistLogEntries,
  onLogRoll,
  onActivateCharacters,
}: UseGmTasksOptions) {
  const tasks = useSyncExternalStore(
    subscribeTasks,
    getTasksSnapshot,
    getServerTasksSnapshot
  );

  const assignTasks = (newTasks: GmTask[]) => {
    if (newTasks.length === 0) return;
    updateStoredTasks((prev) => [...newTasks, ...prev]);
    onActivateCharacters(newTasks.map((t) => t.assignedPcId));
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
    void onPersistLogEntries(logEntries);
  };

  const resolveTask = (taskId: string, submission: GmTaskSubmission) => {
    updateStoredTasks((prev) =>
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
  };

  const cancelTask = (taskId: string) => {
    const target = getTasksSnapshot().find((t) => t.id === taskId);
    updateStoredTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: 'cancelled' } : t))
    );
    if (target) {
      onLogRoll({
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
  };

  const addCoopAction = (taskId: string, action: CoopAction) => {
    const target = getTasksSnapshot().find((t) => t.id === taskId);
    updateStoredTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, coopActions: [...t.coopActions, action] } : t
      )
    );
    if (target) {
      const detail =
        action.kind === 'help'
          ? `Helping ${target.assignedPcName} (+${action.helperTrained ? 2 : action.assetGrant ?? 1} asset${action.helperTrained ? ', trained' : ''})`
          : `${COOP_ACTION_LABELS[action.kind].label} on ${target.assignedPcName}'s task`;
      onLogRoll({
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
  };

  const pendingTasks = tasks.filter((t) => t.status === 'pending');

  const pendingCountByPc = new Map<string, number>();
  for (const t of pendingTasks) {
    pendingCountByPc.set(t.assignedPcId, (pendingCountByPc.get(t.assignedPcId) ?? 0) + 1);
  }

  return {
    tasks,
    pendingTasks,
    pendingCountByPc,
    assignTasks,
    resolveTask,
    cancelTask,
    addCoopAction,
  };
}
