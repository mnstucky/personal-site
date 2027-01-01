import type { DiceRollLogEntry, GmTask } from '../types/cypher';
import { MAX_GM_TASKS_LIMIT } from './cypherShared';

export interface MergeEntitySnapshotOptions<T extends { id: string }> {
  isPending: (id: string) => boolean;
  isDeleting: (id: string) => boolean;
  sort?: (a: T, b: T) => number;
}

/**
 * Reconciles an incoming Firestore snapshot with local optimistic entity state.
 * - Preserves local state for entities with queued or in-flight writes.
 * - Prevents locally deleting entities from resurrecting before DELETE finishes.
 * - Drops entities removed remotely once no local write is pending.
 */
export function mergeEntitySnapshot<T extends { id: string }>(
  current: T[],
  snapshot: T[],
  options: MergeEntitySnapshotOptions<T>
): T[] {
  const currentById = new Map<string, T>();
  for (const item of current) {
    currentById.set(item.id, item);
  }

  const snapshotIds = new Set<string>();
  const merged: T[] = [];

  for (const incoming of snapshot) {
    snapshotIds.add(incoming.id);
    if (options.isDeleting(incoming.id)) {
      continue;
    }
    if (options.isPending(incoming.id)) {
      const local = currentById.get(incoming.id);
      merged.push(local ?? incoming);
      continue;
    }
    merged.push(incoming);
  }

  for (const existing of current) {
    if (snapshotIds.has(existing.id)) continue;
    if (options.isDeleting(existing.id)) continue;
    if (options.isPending(existing.id)) {
      merged.push(existing);
    }
  }

  if (options.sort) {
    merged.sort(options.sort);
  }

  return merged;
}

export function sortLogEntriesDesc(a: DiceRollLogEntry, b: DiceRollLogEntry): number {
  const timeCompare = (b.timestamp || '').localeCompare(a.timestamp || '');
  if (timeCompare !== 0) return timeCompare;
  return b.id.localeCompare(a.id);
}

/**
 * Merges a server game log snapshot with locally submitted entries that are
 * still in flight to the API. Once an ID appears in the server snapshot, the
 * server version wins.
 */
export function mergeLogEntries(
  snapshot: DiceRollLogEntry[],
  pendingInserts: DiceRollLogEntry[]
): DiceRollLogEntry[] {
  const byId = new Map<string, DiceRollLogEntry>();
  for (const entry of snapshot) {
    byId.set(entry.id, entry);
  }
  for (const pending of pendingInserts) {
    if (!byId.has(pending.id)) {
      byId.set(pending.id, pending);
    }
  }
  return Array.from(byId.values()).sort(sortLogEntriesDesc);
}

export function sortGmTasksDesc(a: GmTask, b: GmTask): number {
  const timeCompare = (b.createdAt || '').localeCompare(a.createdAt || '');
  if (timeCompare !== 0) return timeCompare;
  return b.id.localeCompare(a.id);
}

/**
 * Merges a server GM task snapshot with locally pending task mutations
 * (newly assigned tasks or optimistic resolve/cancel/co-op updates).
 */
export function mergeGmTasks(
  snapshot: GmTask[],
  pendingById: ReadonlyMap<string, GmTask>,
  limit = MAX_GM_TASKS_LIMIT
): GmTask[] {
  const byId = new Map<string, GmTask>();
  for (const task of snapshot) {
    byId.set(task.id, pendingById.get(task.id) ?? task);
  }
  for (const [id, pending] of pendingById) {
    if (!byId.has(id)) {
      byId.set(id, pending);
    }
  }
  return Array.from(byId.values()).sort(sortGmTasksDesc).slice(0, limit);
}

export function upsertById<T extends { id: string }>(
  items: T[],
  next: T,
  sort?: (a: T, b: T) => number
): T[] {
  const exists = items.some((item) => item.id === next.id);
  const updated = exists
    ? items.map((item) => (item.id === next.id ? next : item))
    : [...items, next];
  if (sort) {
    return [...updated].sort(sort);
  }
  return updated;
}
