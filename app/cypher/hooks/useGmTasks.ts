'use client';

import { useEffect, useRef, useState } from 'react';
import { collection, limit, orderBy, query } from 'firebase/firestore';
import {
  CoopAction,
  DiceRollLogEntry,
  GmTask,
  GmTaskSubmission,
} from '../../types/cypher';
import { GM_TASKS_COLLECTION } from '../../lib/cypherCollections';
import { MAX_GM_TASKS_LIMIT } from '../../lib/cypherShared';
import {
  buildCoopActionLogEntry,
  buildTaskAssignedLogEntries,
  buildTaskCancelledLogEntry,
} from '../../lib/gmTaskLogs';
import { mergeGmTasks } from '../../lib/realtimeMerge';
import { broadcastTabSync } from '../../lib/tabSync';
import { GM_TASKS_POLL_INTERVAL_MS } from './useBackupPolling';
import { useRealtimeCollection } from './useRealtimeCollection';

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

  const tasksRef = useRef<GmTask[]>([]);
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
    // Guard against stale out-of-order responses overwriting newer local edits.
    if (mutationVersionRef.current.get(taskId) !== version) {
      return;
    }
    if (confirmed) {
      lastServerTasksRef.current = mergeGmTasks(
        lastServerTasksRef.current,
        new Map([[confirmed.id, confirmed]]),
        MAX_GM_TASKS_LIMIT
      );
    }
    pendingByIdRef.current.delete(taskId);
    commitMergedTasks();
  };

  useRealtimeCollection<GmTask>({
    endpoint: '/api/gm-tasks',
    label: 'GM tasks',
    pollIntervalMs: GM_TASKS_POLL_INTERVAL_MS,
    buildQuery: (db) =>
      query(
        collection(db, GM_TASKS_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(MAX_GM_TASKS_LIMIT)
      ),
    mapSnapshotDoc: (doc) => ({
      ...(doc.data() as Omit<GmTask, 'id'>),
      id: doc.id,
    }),
    onRemoteData: (serverTasks) => {
      lastServerTasksRef.current = serverTasks;
      commitMergedTasks();
    },
    onTabSync: (message) => {
      if (message.type !== 'gm_tasks:upsert') return;
      lastServerTasksRef.current = mergeGmTasks(
        lastServerTasksRef.current,
        new Map(message.tasks.map((task) => [task.id, task])),
        MAX_GM_TASKS_LIMIT
      );
      commitMergedTasks();
    },
  });

  const assignTasks = (newTasks: GmTask[]) => {
    if (newTasks.length === 0) return;

    const versions = newTasks.map((task) => ({
      task,
      version: recordPendingTask(task),
    }));

    onActivateCharacters(newTasks.map((t) => t.assignedPcId));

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
        // Only log after persistence succeeds so failed requests never leave phantom entries.
        void onPersistLogEntries(buildTaskAssignedLogEntries(savedList));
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
      | { action: 'add_coop'; coopAction: CoopAction },
    onSuccess?: (savedTask: GmTask) => void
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
        onSuccess?.(savedTask);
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
    patchTask(taskId, optimistic, { action: 'cancel' }, (savedTask) => {
      onLogRoll(buildTaskCancelledLogEntry(savedTask));
    });
  };

  const addCoopAction = (taskId: string, action: CoopAction) => {
    const target = tasksRef.current.find((t) => t.id === taskId);
    if (!target) return;
    const optimistic: GmTask = {
      ...target,
      coopActions: [...target.coopActions, action],
    };
    patchTask(
      taskId,
      optimistic,
      { action: 'add_coop', coopAction: action },
      (savedTask) => {
        onLogRoll(buildCoopActionLogEntry(savedTask, action));
      }
    );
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
