import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import { GAME_LOG_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { DiceRollLogEntry } from '@/app/types/cypher';

function sanitizeEntry(raw: Partial<DiceRollLogEntry>): Omit<DiceRollLogEntry, 'id'> | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.summary !== 'string' || typeof raw.label !== 'string') return null;

  const { id: _ignoredId, ...rest } = raw;
  void _ignoredId;

  return {
    ...rest,
    timestamp: raw.timestamp || new Date().toISOString(),
    characterId: raw.characterId ?? '',
    characterName: raw.characterName ?? '',
    kind: raw.kind ?? 'custom',
    label: raw.label,
    summary: raw.summary,
  };
}

export async function GET(request: Request) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const db = getDb();
    let query: FirebaseFirestore.Query = db
      .collection(GAME_LOG_COLLECTION)
      .orderBy('timestamp', 'desc');

    if (from) {
      query = query.where('timestamp', '>=', from);
    }
    if (to) {
      query = query.where('timestamp', '<=', to);
    }

    const snapshot = await query.get();
    const entries: DiceRollLogEntry[] = snapshot.docs.map((doc) => ({
      ...(doc.data() as Omit<DiceRollLogEntry, 'id'>),
      id: doc.id,
    }));

    return NextResponse.json(entries);
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch game log'), error);
    return NextResponse.json({ error: 'Failed to load game log.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const body = await request.json();
    const db = getDb();
    const collection = db.collection(GAME_LOG_COLLECTION);

    if (body && Array.isArray(body.entries)) {
      const rawEntries = body.entries as Partial<DiceRollLogEntry>[];
      const batch = db.batch();
      const saved: DiceRollLogEntry[] = [];

      for (const raw of rawEntries) {
        const docData = sanitizeEntry(raw);
        if (!docData) {
          return NextResponse.json({ error: 'Invalid game log entry.' }, { status: 400 });
        }
        const ref =
          typeof raw.id === 'string' && raw.id.trim()
            ? collection.doc(raw.id.trim())
            : collection.doc();
        batch.set(ref, docData);
        saved.push({ ...docData, id: ref.id });
      }

      if (saved.length > 0) {
        await batch.commit();
      }
      return NextResponse.json(saved, { status: 201 });
    }

    const raw = body as Partial<DiceRollLogEntry>;
    const docData = sanitizeEntry(raw);
    if (!docData) {
      return NextResponse.json({ error: 'Invalid game log entry.' }, { status: 400 });
    }

    const ref =
      typeof raw.id === 'string' && raw.id.trim()
        ? collection.doc(raw.id.trim())
        : collection.doc();
    await ref.set(docData);

    return NextResponse.json({ ...docData, id: ref.id }, { status: 201 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'save game log entry'), error);
    return NextResponse.json({ error: 'Failed to save game log entry.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const db = getDb();
    const collection = db.collection(GAME_LOG_COLLECTION);
    const snapshot = await collection.get();

    const docs = snapshot.docs;
    for (let i = 0; i < docs.length; i += 500) {
      const batch = db.batch();
      for (const doc of docs.slice(i, i + 500)) {
        batch.delete(doc.ref);
      }
      await batch.commit();
    }

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'clear game log'), error);
    return NextResponse.json({ error: 'Failed to clear game log.' }, { status: 500 });
  }
}
