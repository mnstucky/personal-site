import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeEntitySnapshot,
  mergeGmTasks,
  mergeLogEntries,
  upsertById,
} from './realtimeMerge';
import type { DiceRollLogEntry, GmTask } from '../types/cypher';

interface Item {
  id: string;
  name: string;
  val: number;
}

describe('realtimeMerge', () => {
  it('accepts remote updates, adds, and deletes while preserving pending local edits', () => {
    const current: Item[] = [
      { id: 'a', name: 'Local Optimistic A', val: 9 },
      { id: 'b', name: 'Old B', val: 2 },
      { id: 'c', name: 'Deleted Remotely C', val: 3 },
      { id: 'd', name: 'Deleting D', val: 4 },
    ];

    const snapshot: Item[] = [
      { id: 'a', name: 'Stale Server A', val: 11 },
      { id: 'b', name: 'Updated Remote B', val: 20 },
      { id: 'd', name: 'Still In DB D', val: 4 },
      { id: 'e', name: 'New Remote E', val: 5 },
    ];

    const pending = new Set(['a']);
    const deleting = new Set(['d']);

    const merged = mergeEntitySnapshot(current, snapshot, {
      isPending: (id) => pending.has(id),
      isDeleting: (id) => deleting.has(id),
      sort: (x, y) => x.id.localeCompare(y.id),
    });

    assert.deepEqual(merged, [
      { id: 'a', name: 'Local Optimistic A', val: 9 },
      { id: 'b', name: 'Updated Remote B', val: 20 },
      { id: 'e', name: 'New Remote E', val: 5 },
    ]);
  });

  it('merges game log entries without duplicates and sorts newest first', () => {
    const snapshot: DiceRollLogEntry[] = [
      {
        id: 'log_2',
        timestamp: '2026-12-25T10:02:00.000Z',
        characterId: 'pc1',
        characterName: 'Alice',
        kind: 'task',
        label: 'Server Confirmed',
        summary: 'd20 15',
      },
      {
        id: 'log_1',
        timestamp: '2026-12-25T10:01:00.000Z',
        characterId: 'pc2',
        characterName: 'Bob',
        kind: 'custom',
        label: 'Earlier Roll',
        summary: 'd20 8',
      },
    ];

    const pending: DiceRollLogEntry[] = [
      {
        id: 'log_2',
        timestamp: '2026-12-25T10:02:00.000Z',
        characterId: 'pc1',
        characterName: 'Alice',
        kind: 'task',
        label: 'Optimistic Copy',
        summary: 'd20 15',
      },
      {
        id: 'log_3',
        timestamp: '2026-12-25T10:03:00.000Z',
        characterId: 'pc1',
        characterName: 'Alice',
        kind: 'attack',
        label: 'Pending Roll',
        summary: 'd20 19',
      },
    ];

    const merged = mergeLogEntries(snapshot, pending);
    assert.deepEqual(
      merged.map((e) => ({ id: e.id, label: e.label })),
      [
        { id: 'log_3', label: 'Pending Roll' },
        { id: 'log_2', label: 'Server Confirmed' },
        { id: 'log_1', label: 'Earlier Roll' },
      ]
    );
  });

  it('merges GM tasks keeping pending mutations and sorting newest first', () => {
    const makeTask = (id: string, createdAt: string, status: GmTask['status']): GmTask => ({
      id,
      assignedPcId: 'pc1',
      assignedPcName: 'Alice',
      description: 'Test',
      taskType: 'action',
      stat: 'speed',
      baseDifficulty: 3,
      gmModifiers: [],
      revealTarget: false,
      isAreaAttack: false,
      isRetry: false,
      isLuckyShot: false,
      status,
      coopActions: [],
      createdAt,
    });

    const snapshot = [
      makeTask('t1', '2026-12-25T10:00:00.000Z', 'pending'),
      makeTask('t2', '2026-12-25T10:01:00.000Z', 'pending'),
    ];
    const pending = new Map<string, GmTask>([
      ['t1', makeTask('t1', '2026-12-25T10:00:00.000Z', 'resolved')],
      ['t3', makeTask('t3', '2026-12-25T10:02:00.000Z', 'pending')],
    ]);

    const merged = mergeGmTasks(snapshot, pending);
    assert.deepEqual(
      merged.map((t) => ({ id: t.id, status: t.status })),
      [
        { id: 't3', status: 'pending' },
        { id: 't2', status: 'pending' },
        { id: 't1', status: 'resolved' },
      ]
    );
  });

  it('upserts without creating duplicates', () => {
    const base: Item[] = [{ id: 'a', name: 'Old', val: 1 }];
    assert.deepEqual(upsertById(base, { id: 'a', name: 'New', val: 2 }), [
      { id: 'a', name: 'New', val: 2 },
    ]);
    assert.deepEqual(upsertById(base, { id: 'b', name: 'Added', val: 3 }), [
      { id: 'a', name: 'Old', val: 1 },
      { id: 'b', name: 'Added', val: 3 },
    ]);
  });
});
