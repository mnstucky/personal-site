import crypto from 'node:crypto';

const FIREBASE_CUSTOM_TOKEN_AUDIENCE =
  'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';
const EMULATOR_SERVICE_ACCOUNT = 'firebase-auth-emulator@example.com';
const ONE_HOUR_IN_SECONDS = 60 * 60;

const RESERVED_CLAIMS = new Set([
  'acr',
  'amr',
  'at_hash',
  'aud',
  'auth_time',
  'azp',
  'cnf',
  'c_hash',
  'exp',
  'iat',
  'iss',
  'jti',
  'nbf',
  'nonce',
]);

export interface CreateFirebaseCustomTokenOptions {
  uid: string;
  claims?: Record<string, unknown>;
  clientEmail?: string;
  privateKey?: string;
  emulator?: boolean;
  nowSeconds?: number;
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64url');
}

/**
 * Signs a Firebase Auth custom token JWT directly with node:crypto instead of
 * importing firebase-admin/auth (whose jwks-rsa -> jose dependency triggers
 * ERR_REQUIRE_ESM in some serverless Node runtimes).
 */
export function createFirebaseCustomToken({
  uid,
  claims,
  clientEmail,
  privateKey,
  emulator = false,
  nowSeconds = Math.floor(Date.now() / 1000),
}: CreateFirebaseCustomTokenOptions): string {
  if (!uid || uid.length > 128) {
    throw new Error('Firebase custom token uid must be between 1 and 128 characters.');
  }

  const sanitizedClaims: Record<string, unknown> = {};
  if (claims) {
    for (const [key, value] of Object.entries(claims)) {
      if (RESERVED_CLAIMS.has(key)) {
        throw new Error(`Developer claim "${key}" is reserved and cannot be specified.`);
      }
      sanitizedClaims[key] = value;
    }
  }

  if (!emulator && (!clientEmail || !privateKey)) {
    throw new Error(
      'Missing Firebase service account credentials required to sign a custom token. Check FIREBASE_SERVICE_ACCOUNT_KEY (or FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY).'
    );
  }

  const account = emulator ? EMULATOR_SERVICE_ACCOUNT : clientEmail!;
  const header = {
    alg: emulator ? 'none' : 'RS256',
    typ: 'JWT',
  };
  const body: Record<string, unknown> = {
    aud: FIREBASE_CUSTOM_TOKEN_AUDIENCE,
    iat: nowSeconds,
    exp: nowSeconds + ONE_HOUR_IN_SECONDS,
    iss: account,
    sub: account,
    uid,
  };

  if (Object.keys(sanitizedClaims).length > 0) {
    body.claims = sanitizedClaims;
  }

  const unsignedToken = `${toBase64Url(JSON.stringify(header))}.${toBase64Url(JSON.stringify(body))}`;

  if (emulator) {
    return `${unsignedToken}.`;
  }

  const normalizedKey = privateKey!.replace(/\\n/g, '\n');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedToken);
  signer.end();
  const signature = signer.sign(normalizedKey);

  return `${unsignedToken}.${toBase64Url(signature)}`;
}
