import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { parseJsonBody } from '@/app/lib/apiHelpers';
import {
  AUTH_COOKIE_MAX_AGE,
  AUTH_COOKIE_NAME,
  createSessionToken,
  getAuthConfig,
  setInitialPassword,
  verifyPassword,
  verifySessionToken,
} from '@/app/lib/auth';
import { describeFirestoreError } from '@/app/lib/firestore';

function setUnlockCookie(response: NextResponse, sessionSecret: string) {
  response.cookies.set(AUTH_COOKIE_NAME, createSessionToken(sessionSecret), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: AUTH_COOKIE_MAX_AGE,
  });
}

export async function GET() {
  try {
    const config = await getAuthConfig();
    if (!config) {
      return NextResponse.json({ configured: false, unlocked: false });
    }

    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    const unlocked = verifySessionToken(token, config.sessionSecret);

    return NextResponse.json({ configured: true, unlocked });
  } catch (error) {
    console.error(describeFirestoreError(error, 'check auth status'), error);
    return NextResponse.json({ error: 'Failed to check lock status.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const parsed = await parseJsonBody<{ action?: string; password?: string }>(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!password) {
      return NextResponse.json({ error: 'Password is required.' }, { status: 400 });
    }

    if (body.action === 'setup') {
      const created = await setInitialPassword(password);
      if (!created) {
        return NextResponse.json(
          { error: 'A password is already set. Reload to unlock.' },
          { status: 409 }
        );
      }

      const response = NextResponse.json({ ok: true });
      setUnlockCookie(response, created.sessionSecret);
      return response;
    }

    if (body.action === 'unlock') {
      const config = await getAuthConfig();
      if (!config) {
        return NextResponse.json(
          { error: 'No password is set yet. Reload to run setup.' },
          { status: 400 }
        );
      }

      if (!verifyPassword(password, config.passwordHash)) {
        return NextResponse.json({ error: 'Incorrect password.' }, { status: 401 });
      }

      const response = NextResponse.json({ ok: true });
      setUnlockCookie(response, config.sessionSecret);
      return response;
    }

    return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'process auth request'), error);
    return NextResponse.json({ error: 'Authentication request failed.' }, { status: 500 });
  }
}
