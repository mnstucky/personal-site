import crypto from 'node:crypto';
import { getDb } from '@/app/lib/firestore';

export const SETTINGS_COLLECTION = 'settings';
export const AUTH_DOC_ID = 'auth';
export const AUTH_COOKIE_NAME = 'site_unlocked';
export const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

interface AuthConfig {
  passwordHash: string;
  sessionSecret: string;
  updatedAt: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;

  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function createSessionToken(sessionSecret: string): string {
  const payload = 'unlocked';
  const sig = crypto
    .createHmac('sha256', sessionSecret)
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined, sessionSecret: string): boolean {
  if (!token) return false;
  const expected = createSessionToken(sessionSecret);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function getAuthConfig(): Promise<AuthConfig | null> {
  const db = getDb();
  const snap = await db.collection(SETTINGS_COLLECTION).doc(AUTH_DOC_ID).get();
  if (!snap.exists) return null;

  const data = snap.data() as Partial<AuthConfig> | undefined;
  if (!data?.passwordHash || !data?.sessionSecret) {
    return null;
  }

  return {
    passwordHash: data.passwordHash,
    sessionSecret: data.sessionSecret,
    updatedAt: data.updatedAt ?? new Date().toISOString(),
  };
}

export async function setInitialPassword(password: string): Promise<AuthConfig | null> {
  const db = getDb();
  const ref = db.collection(SETTINGS_COLLECTION).doc(AUTH_DOC_ID);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const existing = snap.data() as Partial<AuthConfig> | undefined;
    if (snap.exists && existing?.passwordHash) {
      return null;
    }

    const config: AuthConfig = {
      passwordHash: hashPassword(password),
      sessionSecret: crypto.randomBytes(32).toString('hex'),
      updatedAt: new Date().toISOString(),
    };
    tx.set(ref, config);
    return config;
  });
}
