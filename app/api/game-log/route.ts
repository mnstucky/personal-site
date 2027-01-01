import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import {
  chunkArray,
  isPlainObject,
  mapFirestoreDoc,
  parseJsonBody,
  resolveDocRef,
} from '@/app/lib/apiHelpers';
import { GAME_LOG_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { DiceRollLogEntry } from '@/app/types/cypher';

const ALLOWED_OPTIONAL_LOG_FIELDS = [
  'entryType',
  'isPrivate',
  'taskId',
  'description',
  'taskType',
  'stat',
  'd20',
  'rawD20',
  'minRollFloor',
  'minRollSource',
  'dieLabel',
  'dieValue',
  'baseDifficulty',
  'finalDifficulty',
  'targetNumber',
  'revealTarget',
  'netSteps',
  'succeeded',
  'special',
  'bonusDamage',
  'totalDamage',
  'poolSpent',
  'poolRefunded',
  'xpReroll',
  'isAreaAttack',
  'initiativeTotal',
  'coopKind',
  'intrusionXpAwarded',
  'intrusionTargetName',
  'intrusionAllyName',
  'targetId',
  'targetName',
] as const;

function sanitizeEntry(raw: unknown): Omit<DiceRollLogEntry, 'id'> | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.summary !== 'string' || typeof raw.label !== 'string') return null;

  const entry: Record<string, unknown> = {
    timestamp:
      typeof raw.timestamp === 'string' && raw.timestamp
        ? raw.timestamp
        : new Date().toISOString(),
    characterId: typeof raw.characterId === 'string' ? raw.characterId : '',
    characterName: typeof raw.characterName === 'string' ? raw.characterName : '',
    kind: typeof raw.kind === 'string' ? raw.kind : 'custom',
    label: raw.label,
    summary: raw.summary,
  };

  for (const field of ALLOWED_OPTIONAL_LOG_FIELDS) {
    if (raw[field] !== undefined) {
      entry[field] = raw[field];
    }
  }

  return entry as Omit<DiceRollLogEntry, 'id'>;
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
    const entries = snapshot.docs.map((doc) =>
      mapFirestoreDoc<DiceRollLogEntry>(doc.id, doc.data())
    );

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

    const parsed = await parseJsonBody<unknown>(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const db = getDb();
    const collection = db.collection(GAME_LOG_COLLECTION);

    if (isPlainObject(body) && Array.isArray(body.entries)) {
      const prepared: Array<{ ref: FirebaseFirestore.DocumentReference; data: Omit<DiceRollLogEntry, 'id'> }> = [];
      const saved: DiceRollLogEntry[] = [];

      for (const raw of body.entries) {
        const docData = sanitizeEntry(raw);
        if (!docData) {
          return NextResponse.json({ error: 'Invalid game log entry.' }, { status: 400 });
        }
        const ref = resolveDocRef(collection, isPlainObject(raw) ? raw.id : undefined);
        prepared.push({ ref, data: docData });
        saved.push({ ...docData, id: ref.id });
      }

      for (const chunk of chunkArray(prepared)) {
        const batch = db.batch();
        for (const { ref, data } of chunk) {
          batch.set(ref, data);
        }
        await batch.commit();
      }
      return NextResponse.json(saved, { status: 201 });
    }

    const docData = sanitizeEntry(body);
    if (!docData) {
      return NextResponse.json({ error: 'Invalid game log entry.' }, { status: 400 });
    }

    const ref = resolveDocRef(collection, isPlainObject(body) ? body.id : undefined);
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

    for (const chunk of chunkArray(snapshot.docs)) {
      const batch = db.batch();
      for (const doc of chunk) {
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
