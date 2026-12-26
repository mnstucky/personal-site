export interface BackupPollerOptions {
  /** Base polling interval in milliseconds. */
  intervalMs: number;
  /** Maximum backoff delay in milliseconds on consecutive failures. */
  maxBackoffMs?: number;
  /**
   * Executes a single poll cycle.
   * Return `false` (or throw) to signal a failure and trigger exponential backoff.
   */
  poll: (signal: AbortSignal) => Promise<boolean | void>;
  /**
   * Optional predicate checked before each poll.
   * When it returns `false` (e.g., tab hidden or browser offline), the poll is skipped
   * and the next tick is rescheduled without counting as a failure.
   */
  shouldPoll?: () => boolean;
  /** Injectable timer functions for deterministic testing. */
  setTimeoutFn?: (fn: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

/**
 * Non-overlapping periodic poller used as a fallback when realtime Firestore
 * listeners are unavailable.
 *
 * - Schedules the next tick only after the current poll finishes (no overlapping fetches).
 * - Applies capped exponential backoff on consecutive failures and resets on success.
 * - Supports pausing via `shouldPoll` (e.g., background tabs) and immediate refresh
 *   via `triggerNow` (e.g., tab focus or network reconnect).
 * - Aborts any in-flight request cleanly on `stop()`.
 */
export class BackupPoller {
  private readonly intervalMs: number;
  private readonly maxBackoffMs: number;
  private readonly pollFn: (signal: AbortSignal) => Promise<boolean | void>;
  private readonly shouldPollFn: (() => boolean) | undefined;
  private readonly setTimeoutFn: (
    fn: () => void,
    delayMs: number
  ) => ReturnType<typeof setTimeout>;
  private readonly clearTimeoutFn: (id: ReturnType<typeof setTimeout>) => void;

  private running = false;
  private inFlight = false;
  private pendingImmediate = false;
  private consecutiveFailures = 0;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private abortController: AbortController | null = null;

  constructor(options: BackupPollerOptions) {
    this.intervalMs = Math.max(1, options.intervalMs);
    this.maxBackoffMs = Math.max(
      this.intervalMs,
      options.maxBackoffMs ?? Math.max(this.intervalMs * 4, 60_000)
    );
    this.pollFn = options.poll;
    this.shouldPollFn = options.shouldPoll;
    this.setTimeoutFn =
      options.setTimeoutFn ?? ((fn, delayMs) => setTimeout(fn, delayMs));
    this.clearTimeoutFn = options.clearTimeoutFn ?? ((id) => clearTimeout(id));
  }

  isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.consecutiveFailures = 0;
    this.pendingImmediate = false;
    this.scheduleNext(this.intervalMs);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.pendingImmediate = false;
    this.clearTimer();
    this.abortController?.abort();
    this.abortController = null;
  }

  /**
   * Cancels any waiting timer, resets failure backoff, and runs a poll immediately.
   * If a poll is already in flight, queues one immediate follow-up poll once it finishes.
   */
  triggerNow(): void {
    if (!this.running) return;
    this.consecutiveFailures = 0;
    if (this.inFlight) {
      this.pendingImmediate = true;
      return;
    }
    this.clearTimer();
    void this.runCycle();
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      this.clearTimeoutFn(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    this.clearTimer();
    this.timerId = this.setTimeoutFn(() => {
      this.timerId = null;
      void this.runCycle();
    }, delayMs);
  }

  private computeNextDelay(): number {
    if (this.consecutiveFailures <= 0) {
      return this.intervalMs;
    }
    const multiplier = 2 ** Math.min(this.consecutiveFailures, 6);
    return Math.min(this.intervalMs * multiplier, this.maxBackoffMs);
  }

  private async runCycle(): Promise<void> {
    if (!this.running || this.inFlight) return;

    if (this.shouldPollFn && !this.shouldPollFn()) {
      this.scheduleNext(this.intervalMs);
      return;
    }

    this.inFlight = true;
    const controller = new AbortController();
    this.abortController = controller;

    let succeeded = false;
    try {
      const result = await this.pollFn(controller.signal);
      succeeded = result !== false;
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      succeeded = false;
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
      this.inFlight = false;
    }

    if (!this.running || controller.signal.aborted) {
      return;
    }

    if (succeeded) {
      this.consecutiveFailures = 0;
    } else {
      this.consecutiveFailures += 1;
    }

    if (this.pendingImmediate) {
      this.pendingImmediate = false;
      void this.runCycle();
      return;
    }

    this.scheduleNext(this.computeNextDelay());
  }
}
