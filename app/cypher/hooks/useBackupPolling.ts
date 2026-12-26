'use client';

import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';
import { BackupPoller } from '../../lib/backupPoller';
import {
  getRealtimeStatusSnapshot,
  getServerRealtimeStatusSnapshot,
  subscribeRealtimeStatus,
} from '../../lib/firebaseClient';

export const GAME_LOG_POLL_INTERVAL_MS = 5_000;
export const GM_TASKS_POLL_INTERVAL_MS = 5_000;
export const CHARACTERS_POLL_INTERVAL_MS = 15_000;
export const NPCS_POLL_INTERVAL_MS = 15_000;

interface UseBackupPollingOptions {
  /** Base polling interval in milliseconds. */
  intervalMs: number;
  /** Force polling active even if global realtime status reports live (e.g. this listener errored). */
  forceActive?: boolean;
  /** Disable polling even in fallback mode if needed. */
  enabled?: boolean;
  /** Performs one poll fetch. Return false on non-OK response to trigger backoff. */
  onPoll: (signal: AbortSignal) => Promise<boolean | void>;
}

function canPollNow(): boolean {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  return true;
}

/**
 * Runs periodic HTTP polling whenever realtime Firestore sync is unavailable
 * (`fallback` or `disabled`) or the hook's own realtime listener errored.
 * Pauses automatically while the tab is hidden or the browser is offline, and
 * refreshes immediately when the tab regains visibility or connectivity returns.
 */
export function useBackupPolling({
  intervalMs,
  forceActive = false,
  enabled = true,
  onPoll,
}: UseBackupPollingOptions): void {
  const realtimeStatus = useSyncExternalStore(
    subscribeRealtimeStatus,
    getRealtimeStatusSnapshot,
    getServerRealtimeStatusSnapshot
  );

  const shouldRun =
    enabled &&
    (forceActive ||
      realtimeStatus === 'fallback' ||
      realtimeStatus === 'disabled');

  const runPoll = useEffectEvent((signal: AbortSignal) => onPoll(signal));

  useEffect(() => {
    if (!shouldRun) return;

    const poller = new BackupPoller({
      intervalMs,
      poll: (signal) => runPoll(signal),
      shouldPoll: canPollNow,
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && canPollNow()) {
        poller.triggerNow();
      }
    };

    const handleOnline = () => {
      if (canPollNow()) {
        poller.triggerNow();
      }
    };

    poller.start();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      poller.stop();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [shouldRun, intervalMs]);
}
