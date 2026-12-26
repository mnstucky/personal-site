'use client';

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  signInWithCustomToken,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

export type RealtimeStatus = 'disabled' | 'connecting' | 'live' | 'fallback';

const DEFAULT_EMULATOR_PROJECT_ID = 'demo-personal-site';

let realtimeStatus: RealtimeStatus = 'connecting';
const statusListeners = new Set<() => void>();

let dbPromise: Promise<Firestore | null> | null = null;
let clientDb: Firestore | null = null;
let firestoreEmulatorConnected = false;
let authEmulatorConnected = false;

function setRealtimeStatus(next: RealtimeStatus) {
  if (realtimeStatus === next) return;
  realtimeStatus = next;
  for (const listener of statusListeners) {
    listener();
  }
}

export function subscribeRealtimeStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function getRealtimeStatusSnapshot(): RealtimeStatus {
  return realtimeStatus;
}

export function getServerRealtimeStatusSnapshot(): RealtimeStatus {
  return 'disabled';
}

function getClientConfig() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    (process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST
      ? DEFAULT_EMULATOR_PROJECT_ID
      : undefined);
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;
  const firestoreEmulatorHost = process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST;
  const authEmulatorHost = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;

  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    firestoreEmulatorHost,
    authEmulatorHost,
  };
}

function parseHostPort(rawHost: string, defaultPort: number): { host: string; port: number } {
  const stripped = rawHost.replace(/^https?:\/\//, '');
  const parts = stripped.split(':');
  const host = parts[0] || '127.0.0.1';
  const parsedPort = parts[1] ? Number.parseInt(parts[1], 10) : defaultPort;
  return {
    host,
    port: Number.isFinite(parsedPort) ? parsedPort : defaultPort,
  };
}

export function isFirebaseClientConfigured(): boolean {
  const { apiKey, projectId, firestoreEmulatorHost } = getClientConfig();
  return Boolean(firestoreEmulatorHost) || Boolean(apiKey && projectId);
}

function getClientApp(): FirebaseApp {
  if (getApps().length > 0) {
    return getApp();
  }

  const { apiKey, authDomain, projectId, appId, firestoreEmulatorHost } = getClientConfig();
  if (firestoreEmulatorHost && !apiKey) {
    return initializeApp({
      apiKey: 'demo-emulator-key',
      projectId: projectId || DEFAULT_EMULATOR_PROJECT_ID,
    });
  }

  return initializeApp({
    apiKey,
    ...(authDomain ? { authDomain } : {}),
    projectId,
    ...(appId ? { appId } : {}),
  });
}

function getClientFirestore(app: FirebaseApp): Firestore {
  if (!clientDb) {
    try {
      clientDb = initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true,
      });
    } catch {
      clientDb = getFirestore(app);
    }
  }
  const { firestoreEmulatorHost } = getClientConfig();
  if (firestoreEmulatorHost && !firestoreEmulatorConnected) {
    const { host, port } = parseHostPort(firestoreEmulatorHost, 8080);
    connectFirestoreEmulator(clientDb, host, port);
    firestoreEmulatorConnected = true;
  }
  return clientDb;
}

function getClientAuth(app: FirebaseApp): Auth {
  const auth = getAuth(app);
  const { authEmulatorHost } = getClientConfig();
  if (authEmulatorHost && !authEmulatorConnected) {
    const url = authEmulatorHost.startsWith('http')
      ? authEmulatorHost
      : `http://${authEmulatorHost}`;
    connectAuthEmulator(auth, url, { disableWarnings: true });
    authEmulatorConnected = true;
  }
  return auth;
}

export function markRealtimeSnapshotLive() {
  setRealtimeStatus('live');
}

export function markRealtimeSnapshotFallback() {
  setRealtimeStatus('fallback');
}

export function getRealtimeFirestore(): Promise<Firestore | null> {
  if (typeof window === 'undefined') {
    return Promise.resolve(null);
  }

  if (!isFirebaseClientConfigured()) {
    setRealtimeStatus('disabled');
    return Promise.resolve(null);
  }

  if (!dbPromise) {
    setRealtimeStatus('connecting');
    dbPromise = (async () => {
      try {
        const app = getClientApp();
        const db = getClientFirestore(app);
        const { firestoreEmulatorHost, authEmulatorHost } = getClientConfig();

        if (firestoreEmulatorHost && !authEmulatorHost) {
          return db;
        }

        const res = await fetch('/api/firebase-token', { cache: 'no-store' });
        const data = (await res.json().catch(() => null)) as {
          emulator?: boolean;
          token?: string | null;
          error?: string;
        } | null;

        if (!res.ok) {
          throw new Error(data?.error || 'Failed to fetch realtime access token.');
        }

        if (data?.emulator) {
          return db;
        }

        if (!data?.token) {
          throw new Error('Missing Firebase custom token.');
        }

        const auth = getClientAuth(app);
        await signInWithCustomToken(auth, data.token);
        return db;
      } catch (err) {
        console.warn('Realtime Firestore sync unavailable, falling back to HTTP:', err);
        setRealtimeStatus('fallback');
        dbPromise = null;
        return null;
      }
    })();
  }

  return dbPromise;
}
