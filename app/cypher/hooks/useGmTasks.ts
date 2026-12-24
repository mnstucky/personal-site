'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const [tasks, setTasks] = useState<GmTask[]>([]);
  const storageHydratedRef = useRef(false);
  const tasksRef = useRef(tasks);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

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

  const assignTasks = useCallback(
    (newTasks: GmTask[]) => {
      if (newTasks.length === 0) return;
      setTasks((prev) => [...newTasks, ...prev].slice(0, 60));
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
    },
    [onActivateCharacters, onPersistLogEntries]
  );

  const resolveTask = useCallback((taskId: string, submission: GmTaskSubmission) => {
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

  const cancelTask = useCallback(
    (taskId: string) => {
      const target = tasksRef.current.find((t) => t.id === taskId);
      setTasks((prev) =>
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
    },
    [onLogRoll]
  );

  const addCoopAction = useCallback(
    (taskId: string, action: CoopAction) => {
      const target = tasksRef.current.find((t) => t.id === taskId);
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
    },
    [onLogRoll]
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
