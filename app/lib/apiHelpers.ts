import { NextResponse } from 'next/server';

/** Firestore's maximum number of writes allowed in a single WriteBatch. */
export const FIRESTORE_BATCH_LIMIT = 500;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses a JSON request body and returns a 400 response when malformed
 * instead of letting SyntaxError fall through to a 500 error handler.
 */
export async function parseJsonBody<T = unknown>(
  request: Request
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  try {
    const data = (await request.json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 }),
    };
  }
}

/**
 * Awaits, trims, and validates a dynamic `[id]` route segment.
 */
export async function getValidatedIdParam(
  params: Promise<{ id: string }>
): Promise<{ ok: true; id: string } | { ok: false; response: NextResponse }> {
  const { id } = await params;
  const trimmed = typeof id === 'string' ? id.trim() : '';
  if (!trimmed) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid ID.' }, { status: 400 }),
    };
  }
  return { ok: true, id: trimmed };
}

export function mapFirestoreDoc<T extends { id: string }>(
  id: string,
  data: Record<string, unknown>
): T {
  return { ...(data as Omit<T, 'id'>), id } as T;
}

export function chunkArray<T>(items: T[], size = FIRESTORE_BATCH_LIMIT): T[][] {
  if (size <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/** Uses a trimmed client-supplied ID when non-empty, or allocates an auto-ID doc ref. */
export function resolveDocRef(
  collection: FirebaseFirestore.CollectionReference,
  rawId: unknown
): FirebaseFirestore.DocumentReference {
  if (typeof rawId === 'string' && rawId.trim()) {
    return collection.doc(rawId.trim());
  }
  return collection.doc();
}
