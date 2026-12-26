export interface EntitySyncQueueOptions<T extends { id: string }> {
  /** Persists a single entity snapshot to the backend and returns the server-confirmed entity. */
  persist: (entity: T, signal: AbortSignal) => Promise<T>;
  /** Called when the server confirms the latest local revision for an entity. */
  onConfirmed: (entity: T) => void;
  /** Called when persistence fails and no newer local revision supersedes the failed write. */
  onError: (id: string, error: Error, lastConfirmed: T | undefined) => void;
}

interface QueueEntry<T> {
  revision: number;
  pending: T | null;
  inFlight: boolean;
  abortController: AbortController | null;
  lastConfirmed: T | undefined;
  waiters: Array<{ targetRevision: number; resolve: (ok: boolean) => void }>;
  cancelled: boolean;
}

/**
 * Serializes and coalesces persistence requests per entity ID.
 *
 * - At most one network write is in flight per entity ID at any time, preventing
 *   out-of-order overwrites in the database.
 * - Rapid updates while a write is in flight are coalesced so only the latest
 *   snapshot is sent next.
 * - Stale responses from superseded revisions never overwrite newer optimistic
 *   UI state.
 * - If a write fails and no newer local edit exists, the caller is notified with
 *   the last server-confirmed snapshot so UI state can roll back cleanly.
 */
export class EntitySyncQueue<T extends { id: string }> {
  private readonly entries = new Map<string, QueueEntry<T>>();
  private readonly options: EntitySyncQueueOptions<T>;

  constructor(options: EntitySyncQueueOptions<T>) {
    this.options = options;
  }

  /** Records a server-confirmed snapshot without triggering a write. */
  seed(entity: T): void {
    const existing = this.entries.get(entity.id);
    if (existing) {
      if (!existing.inFlight && existing.pending === null) {
        existing.lastConfirmed = entity;
      }
      return;
    }
    this.entries.set(entity.id, {
      revision: 0,
      pending: null,
      inFlight: false,
      abortController: null,
      lastConfirmed: entity,
      waiters: [],
      cancelled: false,
    });
  }

  /** Records multiple server-confirmed snapshots without triggering writes. */
  seedMany(entities: T[]): void {
    for (const entity of entities) {
      this.seed(entity);
    }
  }

  /** Returns true if an entity ID currently has a queued or in-flight write. */
  hasPending(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry || entry.cancelled) return false;
    return entry.inFlight || entry.pending !== null;
  }

  /**
   * Queues an optimistic entity snapshot for persistence.
   * Resolves to `true` once the server has persisted at least this revision,
   * or `false` if the write failed or was cancelled.
   */
  enqueue(entity: T): Promise<boolean> {
    let entry = this.entries.get(entity.id);
    if (!entry) {
      entry = {
        revision: 0,
        pending: null,
        inFlight: false,
        abortController: null,
        lastConfirmed: undefined,
        waiters: [],
        cancelled: false,
      };
      this.entries.set(entity.id, entry);
    }

    entry.cancelled = false;
    entry.revision += 1;
    entry.pending = entity;
    const targetRevision = entry.revision;

    const promise = new Promise<boolean>((resolve) => {
      entry!.waiters.push({ targetRevision, resolve });
    });

    if (!entry.inFlight) {
      void this.flush(entity.id, entry);
    }

    return promise;
  }

  /**
   * Cancels any queued or in-flight writes for an entity ID (e.g., before deletion).
   * Prevents stale responses or 404 errors from affecting UI state.
   */
  cancel(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;

    entry.cancelled = true;
    entry.revision += 1;
    entry.pending = null;
    entry.abortController?.abort();
    entry.abortController = null;

    const waiters = entry.waiters.splice(0);
    for (const waiter of waiters) {
      waiter.resolve(false);
    }

    this.entries.delete(id);
  }

  /** Cancels all queued or in-flight writes across all entity IDs. */
  cancelAll(): void {
    for (const id of Array.from(this.entries.keys())) {
      this.cancel(id);
    }
  }

  private resolveWaitersUpTo(entry: QueueEntry<T>, revision: number, ok: boolean): void {
    const remaining: QueueEntry<T>['waiters'] = [];
    for (const waiter of entry.waiters) {
      if (waiter.targetRevision <= revision) {
        waiter.resolve(ok);
      } else {
        remaining.push(waiter);
      }
    }
    entry.waiters = remaining;
  }

  private async flush(id: string, entry: QueueEntry<T>): Promise<void> {
    entry.inFlight = true;

    try {
      while (!entry.cancelled && entry.pending !== null) {
        const payload = entry.pending;
        const sentRevision = entry.revision;
        entry.pending = null;

        const abortController = new AbortController();
        entry.abortController = abortController;

        try {
          const confirmed = await this.options.persist(payload, abortController.signal);
          if (entry.cancelled || this.entries.get(id) !== entry) {
            return;
          }

          entry.lastConfirmed = confirmed;
          this.resolveWaitersUpTo(entry, sentRevision, true);

          // Only reconcile React state if no newer local edit arrived while in flight.
          if (entry.revision === sentRevision && entry.pending === null) {
            this.options.onConfirmed(confirmed);
          }
        } catch (err) {
          if (entry.cancelled || this.entries.get(id) !== entry) {
            return;
          }

          const error = err instanceof Error ? err : new Error(String(err));

          // If a newer local edit is already queued, continue flushing it rather than
          // rolling back the UI to an older snapshot.
          if (entry.revision !== sentRevision || entry.pending !== null) {
            this.resolveWaitersUpTo(entry, sentRevision, false);
            continue;
          }

          this.resolveWaitersUpTo(entry, sentRevision, false);
          this.options.onError(id, error, entry.lastConfirmed);
        } finally {
          if (entry.abortController === abortController) {
            entry.abortController = null;
          }
        }
      }
    } finally {
      entry.inFlight = false;
      // Defensive: if a new edit arrived right as the loop exited, restart flush.
      if (!entry.cancelled && entry.pending !== null && this.entries.get(id) === entry) {
        void this.flush(id, entry);
      }
    }
  }
}
