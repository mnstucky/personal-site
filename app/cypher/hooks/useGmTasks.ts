'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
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
import { GM_TASKS_COLLECTION } from '../../lib/cypherCollections';
import {
  getRealtimeFirestore,
  markRealtimeSnapshotFallback,
  markRealtimeSnapshotLive,
} from '../../lib/firebaseClient';
import { MAX_GM_TASKS_LIMIT } from '../../lib/cypherShared';
import { mergeGmTasks } from '../../lib/realtimeMerge';
import { broadcastTabSync, subscribeTabSync } from '../../lib/tabSync';
import { GM_TASKS_POLL_INTERVAL_MS, useBackupPolling } from './useBackupPolling';

interface UseGmTasksOptions {
  onPersistLogEntries: (entries: DiceRollLogEntry[]) => Promise<void>;
  onLogRoll: (entry: DiceRollLogEntry) => void;
  onActivateCharacters: (ids: string[]) => void;
  onError?: (message: string | null) => void;
}

export function useGmTasks({
  onPersistLogEntries,
  onLogRoll,
  onActivateCharacters,
  onError,
}: UseGmTasksOptions) {
  const [tasks, setTasks] = useState<GmTask[]>([]);
  const [listenerErrored, setListenerErrored] = useState(false);

  const tasksRef = useRef<GmTask[]>([]);
  const hasReceivedSnapshotRef = useRef(false);
  const isRealtimeLiveRef = useRef(false);
  const lastServerTasksRef = useRef<GmTask[]>([]);
  const pendingByIdRef = useRef<Map<string, GmTask>>(new Map());
  const mutationVersionRef = useRef<Map<string, number>>(new Map());
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  const commitMergedTasks = () => {
    const merged = mergeGmTasks(
      lastServerTasksRef.current,
      pendingByIdRef.current,
      MAX_GM_TASKS_LIMIT
    );
    tasksRef.current = merged;
    setTasks(merged);
  };

  const applyServerTasks = (
    serverTasks: GmTask[],
    source: 'initial' | 'snapshot' | 'poll'
  ) => {
    if (source === 'snapshot') {
      hasReceivedSnapshotRef.current = true;
      isRealtimeLiveRef.current = true;
      setListenerErrored(false);
      markRealtimeSnapshotLive();
    } else if (source === 'initial' && hasReceivedSnapshotRef.current) {
      return;
    } else if (source === 'poll' && isRealtimeLiveRef.current) {
      return;
    }

    lastServerTasksRef.current = serverTasks;
    commitMergedTasks();
  };

  const handleEffectServerTasks = useEffectEvent(applyServerTasks);

  const handleTabSyncTasks = useEffectEvent((incomingTasks: GmTask[]) => {
    lastServerTasksRef.current = mergeGmTasks(
      lastServerTasksRef.current,
      new Map(incomingTasks.map((task) => [task.id, task])),
      MAX_GM_TASKS_LIMIT
    );
    commitMergedTasks();
  });

  const recordPendingTask = (task: GmTask): number => {
    const nextVersion = (mutationVersionRef.current.get(task.id) ?? 0) + 1;
    mutationVersionRef.current.set(task.id, nextVersion);
    pendingByIdRef.current.set(task.id, task);
    commitMergedTasks();
    return nextVersion;
  };

  const settlePendingTask = (
    taskId: string,
    version: number,
    confirmed?: GmTask
  ) => {
    if (confirmed) {
      lastServerTasksRef.current = mergeGmTasks(
        lastServerTasksRef.current,
        new Map([[confirmed.id, confirmed]]),
        MAX_GM_TASKS_LIMIT
      );
    }
    if (mutationVersionRef.current.get(taskId) === version) {
      pendingByIdRef.current.delete(taskId);
    }
    commitMergedTasks();
  };

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let unsubscribeSnapshot: (() => void) | null = null;
    hasReceivedSnapshotRef.current = false;
    isRealtimeLiveRef.current = false;

    (async () => {
      try {
        const res = await fetch('/api/gm-tasks', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !Array.isArray(data)) {
          console.warn(
            'Failed to load GM tasks:',
            typeof data?.error === 'string' ? data.error : res.statusText
          );
          return;
        }
        handleEffectServerTasks(data as GmTask[], 'initial');
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.warn('Failed to fetch GM tasks:', err);
      }
    })();

    void getRealtimeFirestore().then((db) => {
      if (cancelled || !db) return;
      const tasksQuery = query(
        collection(db, GM_TASKS_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(MAX_GM_TASKS_LIMIT)
      );
      unsubscribeSnapshot = onSnapshot(
        tasksQuery,
        (snapshot) => {
          if (cancelled) return;
          const serverTasks: GmTask[] = snapshot.docs.map((doc) => ({
            ...(doc.data() as Omit<GmTask, 'id'>),
            id: doc.id,
          }));
          handleEffectServerTasks(serverTasks, 'snapshot');
        },
        (err) => {
          if (cancelled) return;
          console.warn('Realtime GM tasks listener error:', err);
          isRealtimeLiveRef.current = false;
          setListenerErrored(true);
          markRealtimeSnapshotFallback();
        }
      );
    });

    const unsubscribeTabSync = subscribeTabSync((message) => {
      if (cancelled || message.type !== 'gm_tasks:upsert') return;
      handleTabSyncTasks(message.tasks);
    });

    return () => {
      cancelled = true;
      controller.abort();
      unsubscribeSnapshot?.();
      unsubscribeTabSync();
    };
  }, []);

  useBackupPolling({
    intervalMs: GM_TASKS_POLL_INTERVAL_MS,
    forceActive: listenerErrored,
    onPoll: async (signal) => {
      const res = await fetch('/api/gm-tasks', {
        cache: 'no-store',
        signal,
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      if (!Array.isArray(data)) return false;
      applyServerTasks(data as GmTask[], 'poll');
      return true;
    },
  });

  const assignTasks = (newTasks: GmTask[]) => {
    if (newTasks.length === 0) return;

    const versions = newTasks.map((task) => ({
      task,
      version: recordPendingTask(task),
    }));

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

    void (async () => {
      try {
        const res = await fetch('/api/gm-tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tasks: newTasks }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            typeof data?.error === 'string' ? data.error : 'Failed to save GM task.'
          );
        }
        const savedList = Array.isArray(data) ? (data as GmTask[]) : newTasks;
        const savedById = new Map(savedList.map((task) => [task.id, task]));
        for (const { task, version } of versions) {
          settlePendingTask(task.id, version, savedById.get(task.id));
        }
        broadcastTabSync({ type: 'gm_tasks:upsert', tasks: savedList });
        onErrorRef.current?.(null);
      } catch (err) {
        console.error('Failed to assign GM tasks:', err);
        for (const { task, version } of versions) {
          settlePendingTask(task.id, version);
        }
        onErrorRef.current?.(
          err instanceof Error ? err.message : 'Failed to save GM task.'
        );
      }
    })();
  };

  const patchTask = (
    taskId: string,
    optimistic: GmTask,
    payload:
      | { action: 'resolve'; submission: GmTaskSubmission }
      | { action: 'cancel' }
      | { action: 'add_coop'; coopAction: CoopAction }
  ) => {
    const version = recordPendingTask(optimistic);
    void (async () => {
      try {
        const res = await fetch(`/api/gm-tasks/${taskId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            typeof data?.error === 'string' ? data.error : 'Failed to update GM task.'
          );
        }
        const savedTask = data as GmTask;
        settlePendingTask(taskId, version, savedTask);
        broadcastTabSync({ type: 'gm_tasks:upsert', tasks: [savedTask] });
        onErrorRef.current?.(null);
      } catch (err) {
        console.error('Failed to update GM task:', err);
        settlePendingTask(taskId, version);
        onErrorRef.current?.(
          err instanceof Error ? err.message : 'Failed to update GM task.'
        );
      }
    })();
  };

  const resolveTask = (taskId: string, submission: GmTaskSubmission) => {
    const target = tasksRef.current.find((t) => t.id === taskId);
    if (!target) return;
    const optimistic: GmTask = {
      ...target,
      status: 'resolved',
      submission,
      resolvedAt: submission.resolvedAt,
    };
    patchTask(taskId, optimistic, { action: 'resolve', submission });
  };

  const cancelTask = (taskId: string) => {
    const target = tasksRef.current.find((t) => t.id === taskId);
    if (!target) return;
    const optimistic: GmTask = { ...target, status: 'cancelled' };
    patchTask(taskId, optimistic, { action: 'cancel' });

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
  };

  const addCoopAction = (taskId: string, action: CoopAction) => {
    const target = tasksRef.current.find((t) => t.id === taskId);
    if (!target) return;
    const optimistic: GmTask = {
      ...target,
      coopActions: [...target.coopActions, action],
    };
    patchTask(taskId, optimistic, { action: 'add_coop', coopAction: action });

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
