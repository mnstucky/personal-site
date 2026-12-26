import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

class FakeBroadcastChannel {
  static channels = new Map<string, Set<FakeBroadcastChannel>>();
  onmessage: ((event: MessageEvent) => void) | null = null;
  readonly name: string;

  constructor(name: string) {
    this.name = name;
    const set = FakeBroadcastChannel.channels.get(name) ?? new Set();
    set.add(this);
    FakeBroadcastChannel.channels.set(name, set);
  }

  postMessage(data: unknown) {
    const peers = FakeBroadcastChannel.channels.get(this.name);
    if (!peers) return;
    for (const peer of peers) {
      if (peer === this) continue;
      peer.onmessage?.({ data } as MessageEvent);
    }
  }

  close() {
    FakeBroadcastChannel.channels.get(this.name)?.delete(this);
  }
}

describe('tabSync', () => {
  it('broadcasts payloads to peer channels and delivers incoming peer messages to subscribers', async () => {
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevBC = (globalThis as Record<string, unknown>).BroadcastChannel;
    (globalThis as Record<string, unknown>).window = {};
    (globalThis as Record<string, unknown>).BroadcastChannel = FakeBroadcastChannel;

    try {
      const { broadcastTabSync, subscribeTabSync } = await import('./tabSync');

      const peerChannel = new FakeBroadcastChannel('cypher-tab-sync');
      const receivedByPeer: unknown[] = [];
      peerChannel.onmessage = (event) => {
        receivedByPeer.push(event.data);
      };

      const receivedBySubscriber: unknown[] = [];
      const unsubscribe = subscribeTabSync((payload) => {
        receivedBySubscriber.push(payload);
      });

      broadcastTabSync({
        type: 'entity:upsert',
        collection: 'npcs',
        item: { id: 'npc-1' },
      });

      assert.equal(receivedByPeer.length, 1);
      assert.deepEqual(
        (receivedByPeer[0] as { payload: unknown }).payload,
        {
          type: 'entity:upsert',
          collection: 'npcs',
          item: { id: 'npc-1' },
        }
      );

      peerChannel.postMessage({
        senderId: 'other-tab',
        payload: {
          type: 'entity:delete',
          collection: 'npcs',
          id: 'npc-1',
        },
      });

      assert.deepEqual(receivedBySubscriber, [
        {
          type: 'entity:delete',
          collection: 'npcs',
          id: 'npc-1',
        },
      ]);

      unsubscribe();
      peerChannel.close();
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
      if (prevBC === undefined) {
        delete (globalThis as Record<string, unknown>).BroadcastChannel;
      } else {
        (globalThis as Record<string, unknown>).BroadcastChannel = prevBC;
      }
    }
  });
});
