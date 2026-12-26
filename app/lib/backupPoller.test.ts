import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BackupPoller } from './backupPoller';

interface FakeTimer {
  id: number;
  delayMs: number;
  fn: () => void;
  cleared: boolean;
}

function createFakeClock() {
  let nextId = 1;
  const timers: FakeTimer[] = [];

  const setTimeoutFn = (fn: () => void, delayMs: number) => {
    const entry: FakeTimer = { id: nextId++, delayMs, fn, cleared: false };
    timers.push(entry);
    return entry.id as unknown as ReturnType<typeof setTimeout>;
  };

  const clearTimeoutFn = (id: ReturnType<typeof setTimeout>) => {
    const numericId = id as unknown as number;
    const found = timers.find((t) => t.id === numericId);
    if (found) found.cleared = true;
  };

  const activeTimers = () => timers.filter((t) => !t.cleared);

  const fireNext = async () => {
    const next = activeTimers()[0];
    assert.ok(next, 'Expected an active timer to fire');
    next.cleared = true;
    next.fn();
    // Flush microtasks so async runCycle completes.
    await new Promise((resolve) => setImmediate(resolve));
  };

  return { setTimeoutFn, clearTimeoutFn, activeTimers, fireNext };
}

describe('BackupPoller', () => {
  it('polls on the configured interval without overlapping requests', async () => {
    const clock = createFakeClock();
    let pollCount = 0;
    let resolveFirst: (() => void) | null = null;

    const poller = new BackupPoller({
      intervalMs: 5_000,
      poll: () => {
        pollCount += 1;
        if (pollCount === 1) {
          return new Promise<boolean>((resolve) => {
            resolveFirst = () => resolve(true);
          });
        }
        return Promise.resolve(true);
      },
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
    });

    poller.start();
    assert.equal(pollCount, 0);
    assert.equal(clock.activeTimers().length, 1);
    assert.equal(clock.activeTimers()[0].delayMs, 5_000);

    // First poll starts and stays in-flight: no new timer should be scheduled yet.
    await clock.fireNext();
    assert.equal(pollCount, 1);
    assert.equal(clock.activeTimers().length, 0);

    // Once first poll resolves, next timer is scheduled.
    resolveFirst!();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(clock.activeTimers().length, 1);
    assert.equal(clock.activeTimers()[0].delayMs, 5_000);

    // Second poll runs and reschedules.
    await clock.fireNext();
    assert.equal(pollCount, 2);
    assert.equal(clock.activeTimers().length, 1);
    assert.equal(clock.activeTimers()[0].delayMs, 5_000);

    poller.stop();
    assert.equal(clock.activeTimers().length, 0);
  });

  it('applies capped exponential backoff on failures and resets on success', async () => {
    const clock = createFakeClock();
    const outcomes: Array<boolean | 'throw'> = [false, 'throw', false, false, true];
    let index = 0;

    const poller = new BackupPoller({
      intervalMs: 5_000,
      maxBackoffMs: 30_000,
      poll: async () => {
        const outcome = outcomes[index++];
        if (outcome === 'throw') {
          throw new Error('network down');
        }
        return outcome;
      },
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
    });

    poller.start();
    assert.equal(clock.activeTimers()[0].delayMs, 5_000);

    await clock.fireNext(); // failure 1 -> 10s
    assert.equal(clock.activeTimers()[0].delayMs, 10_000);

    await clock.fireNext(); // failure 2 (throw) -> 20s
    assert.equal(clock.activeTimers()[0].delayMs, 20_000);

    await clock.fireNext(); // failure 3 -> capped at 30s
    assert.equal(clock.activeTimers()[0].delayMs, 30_000);

    await clock.fireNext(); // failure 4 -> still capped at 30s
    assert.equal(clock.activeTimers()[0].delayMs, 30_000);

    await clock.fireNext(); // success -> resets to 5s
    assert.equal(clock.activeTimers()[0].delayMs, 5_000);

    poller.stop();
  });

  it('skips polls when shouldPoll returns false without incrementing backoff', async () => {
    const clock = createFakeClock();
    let visible = false;
    let pollCount = 0;

    const poller = new BackupPoller({
      intervalMs: 15_000,
      shouldPoll: () => visible,
      poll: async () => {
        pollCount += 1;
        return true;
      },
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
    });

    poller.start();
    await clock.fireNext();
    assert.equal(pollCount, 0);
    assert.equal(clock.activeTimers()[0].delayMs, 15_000);

    visible = true;
    await clock.fireNext();
    assert.equal(pollCount, 1);
    assert.equal(clock.activeTimers()[0].delayMs, 15_000);

    poller.stop();
  });

  it('supports triggerNow for immediate refresh and resets backoff', async () => {
    const clock = createFakeClock();
    let shouldSucceed = false;
    let pollCount = 0;

    const poller = new BackupPoller({
      intervalMs: 5_000,
      poll: async () => {
        pollCount += 1;
        return shouldSucceed;
      },
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
    });

    poller.start();
    await clock.fireNext(); // fails -> backoff 10s
    assert.equal(pollCount, 1);
    assert.equal(clock.activeTimers()[0].delayMs, 10_000);

    shouldSucceed = true;
    poller.triggerNow();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(pollCount, 2);
    assert.equal(clock.activeTimers()[0].delayMs, 5_000);

    poller.stop();
  });

  it('aborts in-flight poll and clears timers on stop', async () => {
    const clock = createFakeClock();
    let aborted = false;

    const poller = new BackupPoller({
      intervalMs: 5_000,
      poll: (signal) =>
        new Promise<boolean>((resolve) => {
          signal.addEventListener('abort', () => {
            aborted = true;
            resolve(false);
          });
        }),
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
    });

    poller.start();
    await clock.fireNext();
    assert.equal(aborted, false);

    poller.stop();
    assert.equal(aborted, true);
    assert.equal(poller.isRunning(), false);
    assert.equal(clock.activeTimers().length, 0);
  });
});
