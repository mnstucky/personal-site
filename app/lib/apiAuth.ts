import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  AUTH_COOKIE_NAME,
  getAuthConfig,
  verifySessionToken,
} from '@/app/lib/auth';

/**
 * Verifies the shared Cypher password session cookie on API routes.
 * Returns a 401 NextResponse to short-circuit the handler when unauthorized,
 * or null when the request is allowed to proceed.
 */
export async function requireCypherAuth(): Promise<NextResponse | null> {
  const config = await getAuthConfig();
  if (!config) {
    return NextResponse.json(
      { error: 'App password is not configured.' },
      { status: 401 }
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!verifySessionToken(token, config.sessionSecret)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  return null;
}
