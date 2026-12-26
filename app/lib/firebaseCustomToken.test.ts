import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createFirebaseCustomToken } from './firebaseCustomToken';

function decodePart(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as Record<string, unknown>;
}

describe('createFirebaseCustomToken', () => {
  it('signs a valid RS256 Firebase custom token with claims', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const escapedPrivateKey = privateKey.replace(/\n/g, '\\n');
    const now = 1_700_000_000;
    const token = createFirebaseCustomToken({
      uid: 'cypher-player',
      claims: { cypherAccess: true },
      clientEmail: 'firebase-adminsdk@example.iam.gserviceaccount.com',
      privateKey: escapedPrivateKey,
      nowSeconds: now,
    });

    const parts = token.split('.');
    assert.equal(parts.length, 3);

    const [headerSeg, payloadSeg, sigSeg] = parts;
    assert.deepEqual(decodePart(headerSeg), { alg: 'RS256', typ: 'JWT' });
    assert.deepEqual(decodePart(payloadSeg), {
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: now,
      exp: now + 3600,
      iss: 'firebase-adminsdk@example.iam.gserviceaccount.com',
      sub: 'firebase-adminsdk@example.iam.gserviceaccount.com',
      uid: 'cypher-player',
      claims: { cypherAccess: true },
    });

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerSeg}.${payloadSeg}`);
    verifier.end();
    assert.equal(verifier.verify(publicKey, Buffer.from(sigSeg, 'base64url')), true);
  });

  it('creates an unsigned token for the Auth emulator', () => {
    const token = createFirebaseCustomToken({
      uid: 'cypher-player',
      claims: { cypherAccess: true },
      emulator: true,
      nowSeconds: 1_700_000_000,
    });

    const [headerSeg, payloadSeg, sigSeg] = token.split('.');
    assert.deepEqual(decodePart(headerSeg), { alg: 'none', typ: 'JWT' });
    assert.equal(decodePart(payloadSeg).iss, 'firebase-auth-emulator@example.com');
    assert.equal(sigSeg, '');
  });

  it('rejects reserved claims and invalid uid', () => {
    assert.throws(() =>
      createFirebaseCustomToken({
        uid: 'cypher-player',
        claims: { aud: 'bad' },
        emulator: true,
      })
    );
    assert.throws(() =>
      createFirebaseCustomToken({
        uid: '',
        emulator: true,
      })
    );
  });
});
