import { applicationDefault, cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
export {
  CHARACTERS_COLLECTION,
  GAME_LOG_COLLECTION,
  GM_TASKS_COLLECTION,
  NPCS_COLLECTION,
} from '@/app/lib/cypherCollections';

declare global {
  var __firestoreDb: Firestore | undefined;
}

export function getFirebaseApp() {
  if (getApps().length > 0) {
    return getApp();
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
    return initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id ?? projectId,
    });
  }

  if (projectId && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    return initializeApp({
      credential: cert({
        projectId,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
      projectId,
    });
  }

  // Local emulator or Google Cloud / Firebase App Hosting (Application Default Credentials).
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return initializeApp({
      projectId: projectId || 'demo-personal-site',
    });
  }

  return initializeApp({
    credential: applicationDefault(),
    ...(projectId ? { projectId } : {}),
  });
}

export function getDb(): Firestore {
  if (!globalThis.__firestoreDb) {
    const app = getFirebaseApp();
    const db = getFirestore(app);
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Firestore settings may already be applied if another module instance initialized it.
    }
    globalThis.__firestoreDb = db;
  }
  return globalThis.__firestoreDb;
}

export function getServiceAccountSigningCredentials(): {
  clientEmail: string;
  privateKey: string;
} {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY) as {
      client_email?: string;
      private_key?: string;
    };
    if (serviceAccount.client_email && serviceAccount.private_key) {
      return {
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key,
      };
    }
  }

  if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    return {
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY,
    };
  }

  throw new Error(
    'Firebase credentials are missing. Check FIREBASE_SERVICE_ACCOUNT_KEY (or FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY).'
  );
}

export function describeFirestoreError(error: unknown, action: string): string {
  const err = error as { code?: number | string; message?: string; name?: string } | null;
  const rawMessage = typeof err?.message === 'string' ? err.message : String(error);
  const code = err?.code;

  if (err?.name === 'SyntaxError' || /JSON\.parse|Unexpected token|Expected property name/i.test(rawMessage)) {
    return `Failed to ${action}: FIREBASE_SERVICE_ACCOUNT_KEY is not valid JSON. Paste the raw service account JSON without extra quotes.`;
  }

  if (/Could not load the default credentials|Unable to detect a Project Id|credential/i.test(rawMessage)) {
    return `Failed to ${action}: Firebase credentials are missing or not available in this environment. Check FIREBASE_SERVICE_ACCOUNT_KEY (or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY) in Vercel for this environment (Preview/Production).`;
  }

  if (/DECODER routines|Invalid PEM|private.?key|error:1E08010C|error:0909006C/i.test(rawMessage)) {
    return `Failed to ${action}: FIREBASE_PRIVATE_KEY could not be parsed. Verify the key includes the BEGIN/END lines and preserves \\n newlines.`;
  }

  if (code === 5 || code === 'not-found' || /\b5 NOT_FOUND\b|database \(default\) does not exist/i.test(rawMessage)) {
    return `Failed to ${action}: Firestore database was not found. Make sure Cloud Firestore (Native mode) is created in the Firebase Console for this project ID.`;
  }

  if (code === 7 || code === 'permission-denied' || /\b7 PERMISSION_DENIED\b|Cloud Firestore API has not been used/i.test(rawMessage)) {
    return `Failed to ${action}: Permission denied by Firestore. Confirm the Cloud Firestore API is enabled and the service account has Firestore access.`;
  }

  if (code === 16 || code === 'unauthenticated' || /\b16 UNAUTHENTICATED\b/i.test(rawMessage)) {
    return `Failed to ${action}: Firebase authentication failed. Check that the service account key is active and matches this project.`;
  }

  if (code === 14 || code === 'unavailable' || /ECONNREFUSED|ENOTFOUND/i.test(rawMessage)) {
    return `Failed to ${action}: Could not reach Firestore (${rawMessage.slice(0, 160)}).`;
  }

  const sanitized = rawMessage.replace(/-----BEGIN[\s\S]*?-----END[^-]*-----/g, '[redacted-key]').slice(0, 240);
  return `Failed to ${action}: ${sanitized || 'Unknown Firestore error'}`;
}
