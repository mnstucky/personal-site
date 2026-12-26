import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EntitySyncQueue } from './entitySyncQueue';

interface TestEntity {
  id: string;
  pool: number;
  serverVersion?: number;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('EntitySyncQueue', () => {
  it('serializes writes, coalesces rapid updates, and ignores stale confirmations', async () => {
    const requests: Array<{ entity: TestEntity; deferred: Deferred<TestEntity> }> = [];
    const confirmedEvents: TestEntity[] = [];
    const errors: Array<{ id: string; error: Error; lastConfirmed: TestEntity | undefined }> = [];

    let inFlightCount = 0;
    let maxConcurrent = 0;

    const queue = new EntitySyncQueue<TestEntity>({
      persist: async (entity) => {
        inFlightCount += 1;
        maxConcurrent = Math.max(maxConcurrent, inFlightCount);
        const deferred = createDeferred<TestEntity>();
        requests.push({ entity, deferred });
        try {
          return await deferred.promise;
        } finally {
          inFlightCount -= 1;
        }
      },
      onConfirmed: (entity) => confirmedEvents.push(entity),
      onError: (id, error, lastConfirmed) => errors.push({ id, error, lastConfirmed }),
    });

    queue.seed({ id: 'pc-1', pool: 12, serverVersion: 0 });

    // Simulate 5 rapid "-" clicks on Might Pool: 12 -> 11 -> 10 -> 9 -> 8 -> 7
    const p1 = queue.enqueue({ id: 'pc-1', pool: 11 });
    const p2 = queue.enqueue({ id: 'pc-1', pool: 10 });
    const p3 = queue.enqueue({ id: 'pc-1', pool: 9 });
    const p4 = queue.enqueue({ id: 'pc-1', pool: 8 });
    const p5 = queue.enqueue({ id: 'pc-1', pool: 7 });

    // Only the first request should be in flight; clicks 2..5 are coalesced
    assert.equal(requests.length, 1);
    assert.equal(requests[0].entity.pool, 11);
    assert.equal(maxConcurrent, 1);

    // Resolve first request: because newer edits exist, onConfirmed must NOT fire (no UI jump!)
    requests[0].deferred.resolve({ id: 'pc-1', pool: 11, serverVersion: 1 });
    assert.equal(await p1, true);
    assert.equal(confirmedEvents.length, 0);

    // Second (coalesced) request should now be in flight with the latest value (7)
    assert.equal(requests.length, 2);
    assert.equal(requests[1].entity.pool, 7);
    assert.equal(maxConcurrent, 1);

    // Resolve final request: now onConfirmed fires once with pool=7
    requests[1].deferred.resolve({ id: 'pc-1', pool: 7, serverVersion: 2 });
    const results = await Promise.all([p2, p3, p4, p5]);
    assert.deepEqual(results, [true, true, true, true]);
    assert.deepEqual(confirmedEvents, [{ id: 'pc-1', pool: 7, serverVersion: 2 }]);
    assert.equal(errors.length, 0);
  });

  it('allows concurrent writes for different entity IDs', async () => {
    const requests: Array<{ entity: TestEntity; deferred: Deferred<TestEntity> }> = [];
    const confirmedEvents: TestEntity[] = [];

    const queue = new EntitySyncQueue<TestEntity>({
      persist: (entity) => {
        const deferred = createDeferred<TestEntity>();
        requests.push({ entity, deferred });
        return deferred.promise;
      },
      onConfirmed: (entity) => confirmedEvents.push(entity),
      onError: () => {
        throw new Error('Unexpected error');
      },
    });

    const pA = queue.enqueue({ id: 'pc-a', pool: 10 });
    const pB = queue.enqueue({ id: 'pc-b', pool: 8 });

    assert.equal(requests.length, 2);
    assert.equal(requests[0].entity.id, 'pc-a');
    assert.equal(requests[1].entity.id, 'pc-b');

    requests[1].deferred.resolve({ id: 'pc-b', pool: 8, serverVersion: 1 });
    requests[0].deferred.resolve({ id: 'pc-a', pool: 10, serverVersion: 1 });

    assert.deepEqual(await Promise.all([pA, pB]), [true, true]);
    assert.equal(confirmedEvents.length, 2);
  });

  it('rolls back via onError with lastConfirmed when a write fails and no newer edit exists', async () => {
    const errors: Array<{ id: string; error: Error; lastConfirmed: TestEntity | undefined }> = [];

    const queue = new EntitySyncQueue<TestEntity>({
      persist: async () => {
        throw new Error('Network failure');
      },
      onConfirmed: () => {
        throw new Error('Should not confirm');
      },
      onError: (id, error, lastConfirmed) => errors.push({ id, error, lastConfirmed }),
    });

    queue.seed({ id: 'pc-1', pool: 12, serverVersion: 1 });

    const ok = await queue.enqueue({ id: 'pc-1', pool: 11 });
    assert.equal(ok, false);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].id, 'pc-1');
    assert.equal(errors[0].error.message, 'Network failure');
    assert.deepEqual(errors[0].lastConfirmed, { id: 'pc-1', pool: 12, serverVersion: 1 });
  });

  it('does not roll back on transient failure if a newer edit is already queued', async () => {
    const requests: Array<{ entity: TestEntity; deferred: Deferred<TestEntity> }> = [];
    const confirmedEvents: TestEntity[] = [];
    const errors: Error[] = [];

    const queue = new EntitySyncQueue<TestEntity>({
      persist: (entity) => {
        const deferred = createDeferred<TestEntity>();
        requests.push({ entity, deferred });
        return deferred.promise;
      },
      onConfirmed: (entity) => confirmedEvents.push(entity),
      onError: (_id, error) => errors.push(error),
    });

    queue.seed({ id: 'pc-1', pool: 12 });

    const p1 = queue.enqueue({ id: 'pc-1', pool: 11 });
    const p2 = queue.enqueue({ id: 'pc-1', pool: 10 });

    // First write fails, but second edit (pool=10) is already queued
    requests[0].deferred.reject(new Error('Transient 500'));
    assert.equal(await p1, false);
    assert.equal(errors.length, 0);

    // Second write succeeds and confirms pool=10
    assert.equal(requests.length, 2);
    assert.equal(requests[1].entity.pool, 10);
    requests[1].deferred.resolve({ id: 'pc-1', pool: 10, serverVersion: 2 });

    assert.equal(await p2, true);
    assert.deepEqual(confirmedEvents, [{ id: 'pc-1', pool: 10, serverVersion: 2 }]);
    assert.equal(errors.length, 0);
  });

  it('cancels in-flight and queued writes cleanly on delete', async () => {
    let aborted = false;
    const confirmedEvents: TestEntity[] = [];
    const errors: Error[] = [];
    const deferred = createDeferred<TestEntity>();

    const queue = new EntitySyncQueue<TestEntity>({
      persist: (_entity, signal) => {
        signal.addEventListener('abort', () => {
          aborted = true;
          deferred.reject(new DOMException('Aborted', 'AbortError'));
        });
        return deferred.promise;
      },
      onConfirmed: (entity) => confirmedEvents.push(entity),
      onError: (_id, error) => errors.push(error),
    });

    const p1 = queue.enqueue({ id: 'npc-1', pool: 5 });
    const p2 = queue.enqueue({ id: 'npc-1', pool: 4 });

    queue.cancel('npc-1');

    assert.equal(aborted, true);
    assert.deepEqual(await Promise.all([p1, p2]), [false, false]);
    assert.equal(confirmedEvents.length, 0);
    assert.equal(errors.length, 0);
  });

  it('reports hasPending accurately while writes are queued or in flight', async () => {
    const deferred = createDeferred<TestEntity>();
    const queue = new EntitySyncQueue<TestEntity>({
      persist: () => deferred.promise,
      onConfirmed: () => {},
      onError: () => {},
    });

    queue.seed({ id: 'pc-1', pool: 10 });
    assert.equal(queue.hasPending('pc-1'), false);
    assert.equal(queue.hasPending('missing'), false);

    const p = queue.enqueue({ id: 'pc-1', pool: 9 });
    assert.equal(queue.hasPending('pc-1'), true);

    deferred.resolve({ id: 'pc-1', pool: 9 });
    assert.equal(await p, true);
    assert.equal(queue.hasPending('pc-1'), false);
  });
});
