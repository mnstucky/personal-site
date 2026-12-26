import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, getAuthConfig, verifySessionToken } from '@/app/lib/auth';
import { createFirebaseCustomToken } from '@/app/lib/firebaseCustomToken';
import { describeFirestoreError, getServiceAccountSigningCredentials } from '@/app/lib/firestore';

const CYPHER_CLIENT_UID = 'cypher-player';

export async function GET() {
  try {
    const config = await getAuthConfig();
    if (!config) {
      return NextResponse.json({ error: 'App password is not configured.' }, { status: 401 });
    }

    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    if (!verifySessionToken(token, config.sessionSecret)) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    if (process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      return NextResponse.json(
        { emulator: true, token: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const useAuthEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
    const creds = useAuthEmulator ? null : getServiceAccountSigningCredentials();

    const customToken = createFirebaseCustomToken({
      uid: CYPHER_CLIENT_UID,
      claims: { cypherAccess: true },
      clientEmail: creds?.clientEmail,
      privateKey: creds?.privateKey,
      emulator: useAuthEmulator,
    });

    return NextResponse.json(
      { emulator: false, token: customToken },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error(describeFirestoreError(error, 'mint Firebase client token'), error);
    return NextResponse.json(
      { error: 'Failed to create realtime access token.' },
      { status: 500 }
    );
  }
}
