'use client';

import type { DiceRollLogEntry, GmTask } from '../types/cypher';

export type TabSyncPayload =
  | { type: 'game_log:upsert'; entries: DiceRollLogEntry[] }
  | { type: 'gm_tasks:upsert'; tasks: GmTask[] }
  | { type: 'entity:upsert'; collection: string; item: { id: string } }
  | { type: 'entity:delete'; collection: string; id: string };

interface TabSyncEnvelope {
  senderId: string;
  payload: TabSyncPayload;
}

const CHANNEL_NAME = 'cypher-tab-sync';

const TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`;

type Listener = (payload: TabSyncPayload) => void;

const listeners = new Set<Listener>();
let sharedChannel: BroadcastChannel | null = null;

function ensureChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(CHANNEL_NAME);
      sharedChannel.onmessage = (event: MessageEvent<TabSyncEnvelope>) => {
        const data = event.data;
        if (!data || data.senderId === TAB_ID || !data.payload) return;
        for (const listener of listeners) {
          listener(data.payload);
        }
      };
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

/**
 * Broadcasts a server-confirmed mutation to other open tabs on the same origin
 * so cross-tab updates apply immediately without waiting on Firestore or polling.
 */
export function broadcastTabSync(payload: TabSyncPayload): void {
  const channel = ensureChannel();
  if (!channel) return;
  try {
    const envelope: TabSyncEnvelope = { senderId: TAB_ID, payload };
    channel.postMessage(envelope);
  } catch {
    // Ignore serialization or closed-channel errors; Firestore/polling remains the source of truth.
  }
}

export function subscribeTabSync(listener: Listener): () => void {
  ensureChannel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
